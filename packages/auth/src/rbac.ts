import type { Sql } from "@loi-claire/db";
import { ROLES, type Permission, type RoleKey } from "@loi-claire/db/rbac";

/**
 * Contrôle d'accès côté serveur. Le navigateur n'envoie JAMAIS de rôle : tout est relu en base à chaque requête
 * (rôles attribués, statut du compte, second facteur, âge de la session).
 */

/** Durée maximale d'une session pour un compte interne (en millisecondes). */
export const INTERNAL_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export interface Grant {
  role: RoleKey;
  scope: "global" | "country";
  countryId: string | null;
  jurisdictionId: string | null;
  rank: number;
  requiresMfa: boolean;
  internal: boolean;
  permissions: ReadonlySet<Permission>;
}

export interface Principal {
  userId: string | null;
  status: "active" | "suspended" | "disabled" | "anonymous";
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  /** Date de création de la session en cours (pour la limite des comptes internes). */
  sessionCreatedAt: Date | null;
  grants: Grant[];
  /**
   * Rôles attribués mais inactifs faute de profil professionnel vérifié (relecture, validation) : affichés à la personne
   * pour qu'elle sache pourquoi, jamais utilisables. Même règle que la vue private.effective_grants.
   */
  awaitingVerification: { role: RoleKey; countryId: string | null }[];
}

export interface Scope {
  countryId?: string | null;
  jurisdictionId?: string | null;
}

const ROLE_BY_KEY = new Map(ROLES.map((r) => [r.key, r]));
const VISITOR = new Set<Permission>(ROLE_BY_KEY.get("visitor")!.permissions);
const USER = new Set<Permission>(ROLE_BY_KEY.get("user")!.permissions);

export const ANONYMOUS: Principal = {
  userId: null, status: "anonymous", emailVerified: false, twoFactorEnabled: false, sessionCreatedAt: null, grants: [], awaitingVerification: [],
};

/** Charge l'identité effective d'un utilisateur à partir de la base (jamais du client). */
export async function loadPrincipal(sql: Sql, userId: string, sessionCreatedAt: Date | null): Promise<Principal> {
  const [u] = await sql<{ status: Principal["status"]; email_verified: boolean; two_factor_enabled: boolean }[]>`
    select status, email_verified, two_factor_enabled from private.users where id = ${userId}`;
  if (!u) return ANONYMOUS;
  const rows = await sql<{ role_key: RoleKey; country_id: string | null; jurisdiction_id: string | null }[]>`
    select ur.role_key, ur.country_id, ur.jurisdiction_id
      from private.user_roles ur
     where ur.user_id = ${userId} and (ur.expires_at is null or ur.expires_at > now())`;
  // Les permissions viennent du catalogue relu en base (synchronisé depuis le code).
  const perms = await sql<{ role_key: RoleKey; permission_key: Permission }[]>`
    select role_key, permission_key from private.role_permissions
     where role_key in ${sql(rows.length ? [...new Set(rows.map((r) => r.role_key))] : ["__none__"])}`;
  const verified = await sql<{ country_id: string }[]>`
    select country_id from private.professional_profiles
     where user_id = ${userId} and verification_status = 'verified' and account_status = 'active' and verification_expires_on >= current_date`;
  const verifiedCountries = new Set(verified.map((v) => v.country_id));
  const awaitingVerification: Principal["awaitingVerification"] = [];
  const grants: Grant[] = rows.flatMap((r) => {
    const def = ROLE_BY_KEY.get(r.role_key);
    if (!def || def.scope === "implicit") return [];
    if (def.requiresVerifiedProfile && !(r.country_id && verifiedCountries.has(r.country_id))) {
      awaitingVerification.push({ role: r.role_key, countryId: r.country_id });
      return [];
    }
    return [{
      role: r.role_key,
      scope: def.scope,
      countryId: r.country_id,
      jurisdictionId: r.jurisdiction_id,
      rank: def.rank,
      requiresMfa: def.requiresMfa,
      internal: def.internal,
      permissions: new Set(perms.filter((p) => p.role_key === r.role_key).map((p) => p.permission_key)),
    }];
  });
  return {
    userId, status: u.status, emailVerified: u.email_verified, twoFactorEnabled: u.two_factor_enabled, sessionCreatedAt, grants, awaitingVerification,
  };
}

export function isInternal(p: Principal): boolean {
  return p.grants.some((g) => g.internal);
}

/** Un compte interne sans second facteur ne peut rien faire d'interne : il doit d'abord l'activer. */
export function mfaSetupRequired(p: Principal): boolean {
  return p.grants.some((g) => g.requiresMfa) && !p.twoFactorEnabled;
}

export function internalSessionExpired(p: Principal, now = new Date()): boolean {
  return isInternal(p) && (!p.sessionCreatedAt || now.getTime() - p.sessionCreatedAt.getTime() > INTERNAL_SESSION_MAX_AGE_MS);
}

/** Attributions réellement utilisables maintenant (compte actif, e-mail vérifié, second facteur, session récente). */
export function activeGrants(p: Principal, now = new Date()): Grant[] {
  if (p.status !== "active" || !p.emailVerified) return [];
  const fresh = !internalSessionExpired(p, now);
  return p.grants.filter((g) => (!g.requiresMfa || p.twoFactorEnabled) && (!g.internal || fresh));
}

function grantCovers(g: Grant, scope: Scope | undefined): boolean {
  if (g.scope === "global") return true;
  // Une attribution par pays exige que l'action désigne CE pays.
  if (!scope?.countryId || scope.countryId !== g.countryId) return false;
  // Une attribution limitée à une juridiction ne vaut que pour cette juridiction.
  if (g.jurisdictionId) return scope.jurisdictionId === g.jurisdictionId;
  return true;
}

/** La question centrale : cette personne a-t-elle cette permission, pour ce pays / cette juridiction ? */
export function can(p: Principal, permission: Permission, scope?: Scope, now = new Date()): boolean {
  if (VISITOR.has(permission)) return true;
  if (p.userId && p.status === "active" && p.emailVerified && USER.has(permission)) return true;
  return activeGrants(p, now).some((g) => g.permissions.has(permission) && grantCovers(g, scope));
}

/** Pays dans lesquels la personne détient la permission : "all" (attribution globale) ou la liste. */
export function countriesWith(p: Principal, permission: Permission, now = new Date()): "all" | string[] {
  const gs = activeGrants(p, now).filter((g) => g.permissions.has(permission));
  if (gs.some((g) => g.scope === "global")) return "all";
  return [...new Set(gs.filter((g) => !g.jurisdictionId).map((g) => g.countryId!))];
}

/** Rang le plus élevé que la personne détient pour un pays donné (les rôles globaux valent partout). */
export function rankFor(p: Principal, countryId: string | null, now = new Date()): number {
  return activeGrants(p, now)
    .filter((g) => g.scope === "global" || (countryId !== null && g.countryId === countryId && !g.jurisdictionId))
    .reduce((m, g) => Math.max(m, g.rank), 0);
}

export type AssignDecision = { ok: true } | { ok: false; reason: string };

/**
 * Règles d'attribution (anti-escalade) :
 * - jamais à soi-même ;
 * - il faut `roles.assign` pour le pays visé (ou globalement pour un rôle global) ;
 * - on ne donne qu'un rôle de rang STRICTEMENT inférieur au sien : personne ne crée son égal ;
 *   le premier administrateur global se crée uniquement par la commande d'amorçage (accès serveur).
 */
export function canAssignRole(
  actor: Principal, targetUserId: string, role: RoleKey, countryId: string | null, now = new Date(),
): AssignDecision {
  const def = ROLE_BY_KEY.get(role);
  if (!def || !def.assignable) return { ok: false, reason: "role_not_assignable" };
  if (!actor.userId || actor.userId === targetUserId) return { ok: false, reason: "self_assignment" };
  if (def.scope === "global" && countryId) return { ok: false, reason: "global_role_has_no_country" };
  if (def.scope === "country" && !countryId) return { ok: false, reason: "country_required" };
  const scope = def.scope === "global" ? undefined : { countryId };
  const allowed = def.scope === "global"
    ? activeGrants(actor, now).some((g) => g.scope === "global" && g.permissions.has("roles.assign"))
    : can(actor, "roles.assign", scope, now);
  if (!allowed) return { ok: false, reason: "missing_permission" };
  if (rankFor(actor, def.scope === "global" ? null : countryId, now) <= def.rank) return { ok: false, reason: "rank_too_low" };
  return { ok: true };
}

/**
 * Peut-on gérer (suspendre, réactiver) le compte cible ?
 * - un administrateur global : tout compte de rang inférieur au sien ;
 * - un administrateur pays : seulement les comptes dont TOUS les rôles sont dans son pays et de rang inférieur
 *   (il n'a aucun droit sur les particuliers ni sur les autres pays).
 */
export function canManageUser(actor: Principal, target: Principal, now = new Date()): AssignDecision {
  if (!actor.userId || !target.userId || actor.userId === target.userId) return { ok: false, reason: "self_management" };
  const targetMax = target.grants.reduce((m, g) => Math.max(m, g.rank), 10);
  const actorGlobal = activeGrants(actor, now).filter((g) => g.scope === "global" && g.permissions.has("users.manage"));
  if (actorGlobal.length) {
    return actorGlobal.some((g) => g.rank > targetMax) ? { ok: true } : { ok: false, reason: "rank_too_low" };
  }
  if (!target.grants.length) return { ok: false, reason: "out_of_scope" };
  const countries = new Set(target.grants.map((g) => g.countryId));
  if (countries.size !== 1 || countries.has(null)) return { ok: false, reason: "out_of_scope" };
  const countryId = [...countries][0]!;
  if (!can(actor, "users.manage", { countryId }, now)) return { ok: false, reason: "out_of_scope" };
  return rankFor(actor, countryId, now) > targetMax ? { ok: true } : { ok: false, reason: "rank_too_low" };
}
