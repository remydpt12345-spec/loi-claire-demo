import type { Sql } from "@loi-claire/db";
import type { Auditor } from "./audit";
import type { EmailSender } from "./email/sender";
import { sendTemplated } from "./email/send";
import { asLocale } from "./email/templates";
import { CONSENT_VERSION } from "./auth";
import {
  ANONYMOUS, can, canAssignRole, canManageUser, countriesWith, internalSessionExpired, loadPrincipal, rankFor, type Principal,
} from "./rbac";
import type { RoleKey } from "@loi-claire/db/rbac";

export class AccessDenied extends Error {
  constructor(public readonly reason: string) {
    super(`Accès refusé : ${reason}`);
  }
}

export interface Ctx {
  sql: Sql;
  audit: Auditor;
  sender: EmailSender;
}

// ---------------------------------------------------------------- Sessions (sans jamais exposer de jeton)
export interface SessionView {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  userAgent: string | null;
  current: boolean;
}

export async function listSessions(sql: Sql, userId: string, currentSessionId: string): Promise<SessionView[]> {
  const rows = await sql<{ id: string; created_at: Date; updated_at: Date; expires_at: Date; user_agent: string | null }[]>`
    select id, created_at, updated_at, expires_at, user_agent from private.sessions
     where user_id = ${userId} and expires_at > now() order by updated_at desc`;
  return rows.map((r) => ({
    id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, expiresAt: r.expires_at,
    userAgent: r.user_agent ? r.user_agent.slice(0, 160) : null, current: r.id === currentSessionId,
  }));
}

/** Révoque UNE session — uniquement si elle appartient à la personne connectée. */
export async function revokeOwnSession(c: Ctx, userId: string, sessionId: string): Promise<boolean> {
  const rows = await c.sql`delete from private.sessions where id = ${sessionId} and user_id = ${userId} returning id`;
  if (rows.length) await c.audit.log({ action: "auth.session_revoked", actorUserId: userId, targetType: "session", targetId: sessionId });
  return rows.length > 0;
}

/**
 * Résolution de l'identité d'une requête à partir de la session (déjà validée par Better Auth).
 * Une session interne de plus de 12 h est supprimée : reconnexion obligatoire.
 */
export async function principalForSession(
  sql: Sql, session: { id: string; userId: string; createdAt: Date } | null,
): Promise<Principal> {
  if (!session) return ANONYMOUS;
  const p = await loadPrincipal(sql, session.userId, new Date(session.createdAt));
  if (internalSessionExpired(p)) {
    await sql`delete from private.sessions where id = ${session.id}`;
    return ANONYMOUS;
  }
  if (p.status !== "active") return ANONYMOUS;
  return p;
}

// ---------------------------------------------------------------- Consentements (historique en ajout seul)
export type ConsentPurpose = "terms" | "privacy" | "product_emails";

export async function currentConsents(sql: Sql, userId: string): Promise<Record<ConsentPurpose, { granted: boolean; version: string; at: Date } | null>> {
  const rows = await sql<{ purpose: ConsentPurpose; granted: boolean; version: string; recorded_at: Date }[]>`
    select distinct on (purpose) purpose, granted, version, recorded_at from private.consents
     where user_id = ${userId} order by purpose, recorded_at desc, id`;
  const out = { terms: null, privacy: null, product_emails: null } as Record<ConsentPurpose, { granted: boolean; version: string; at: Date } | null>;
  for (const r of rows) out[r.purpose] = { granted: r.granted, version: r.version, at: r.recorded_at };
  return out;
}

/** Seul le consentement facultatif (e-mails produit) se modifie depuis les réglages ; chaque changement est tracé. */
export async function setProductEmailsConsent(c: Ctx, userId: string, granted: boolean): Promise<void> {
  await c.sql`insert into private.consents (user_id, purpose, version, granted, source)
              values (${userId}, 'product_emails', ${CONSENT_VERSION}, ${granted}, 'settings')`;
  await c.audit.log({ action: "privacy.consent_changed", actorUserId: userId, targetType: "user", targetId: userId, metadata: { purpose: "product_emails", granted, version: CONSENT_VERSION } });
}

// ---------------------------------------------------------------- Export RGPD (article 20)
export async function exportUserData(c: Ctx, userId: string) {
  const [user] = await c.sql`
    select id, name, email, email_verified, two_factor_enabled, preferred_language, status, created_at, updated_at, last_sign_in_at
      from private.users where id = ${userId}`;
  if (!user) throw new AccessDenied("unknown_user");
  const sessions = await c.sql`select id, created_at, updated_at, expires_at, user_agent, ip_address from private.sessions where user_id = ${userId}`;
  const consents = await c.sql`select purpose, version, granted, source, recorded_at from private.consents where user_id = ${userId} order by recorded_at`;
  const roles = await c.sql`select role_key, country_id, jurisdiction_id, granted_at, expires_at from private.user_roles where user_id = ${userId}`;
  const emails = await c.sql`select template, locale, status, created_at from private.email_deliveries where user_id = ${userId} order by created_at`;
  const security = await c.sql`select at, action, metadata from private.audit_logs where actor_user_id = ${userId} or (target_type = 'user' and target_id = ${userId}) order by at`;
  const beta = await c.sql`select language, created_at, accepted_at, access_expires_at, revoked_at, revoke_reason from private.beta_access where user_id = ${userId} order by created_at`;
  const profiles = await c.sql`
    select co.iso2 as country, p.first_name, p.last_name, p.function, p.profession, p.declared_qualifications, p.register_reference, p.organisation, p.specialties, p.work_languages,
           p.professional_email, p.professional_phone, p.verification_status, p.verified_at, p.verification_expires_on, p.account_status, p.created_at
      from private.professional_profiles p join content.countries co on co.id = p.country_id where p.user_id = ${userId} order by p.created_at`;
  await c.audit.log({ action: "account.exported", actorUserId: userId, targetType: "user", targetId: userId });
  return {
    format: "loi-claire-export-v1",
    generatedAt: new Date().toISOString(),
    note: "Le mot de passe, le secret du second facteur et les codes de secours ne sont jamais exportés (stockés chiffrés ou hachés).",
    user, sessions, consents, roles, emailDeliveries: emails, securityEvents: security, betaAccess: beta, professionalProfiles: profiles,
  };
}

// ---------------------------------------------------------------- Rôles
export async function assignRole(
  c: Ctx, actor: Principal, targetUserId: string, role: RoleKey, countryId: string | null, jurisdictionId: string | null = null,
): Promise<void> {
  const d = canAssignRole(actor, targetUserId, role, countryId);
  if (!d.ok) {
    await c.audit.log({ action: "rbac.denied", actorUserId: actor.userId, targetType: "user", targetId: targetUserId, metadata: { role, countryId, reason: d.reason } });
    throw new AccessDenied(d.reason);
  }
  await c.sql`insert into private.user_roles (user_id, role_key, country_id, jurisdiction_id, granted_by)
              values (${targetUserId}, ${role}, ${countryId}, ${jurisdictionId}, ${actor.userId})`;
  await c.audit.log({ action: "rbac.role_granted", actorUserId: actor.userId, targetType: "user", targetId: targetUserId, metadata: { role, countryId, jurisdictionId } });
}

export async function revokeRole(c: Ctx, actor: Principal, userRoleId: string): Promise<void> {
  const [r] = await c.sql<{ user_id: string; role_key: RoleKey; country_id: string | null }[]>`
    select user_id, role_key, country_id from private.user_roles where id = ${userRoleId}`;
  if (!r) throw new AccessDenied("not_found");
  const d = canAssignRole(actor, r.user_id, r.role_key, r.country_id);
  if (!d.ok) {
    await c.audit.log({ action: "rbac.denied", actorUserId: actor.userId, targetType: "user", targetId: r.user_id, metadata: { role: r.role_key, reason: d.reason } });
    throw new AccessDenied(d.reason);
  }
  await c.sql`delete from private.user_roles where id = ${userRoleId}`;
  // Perdre un rôle interne ferme les sessions en cours (elles avaient une durée de compte interne).
  await c.sql`delete from private.sessions where user_id = ${r.user_id}`;
  await c.audit.log({ action: "rbac.role_revoked", actorUserId: actor.userId, targetType: "user", targetId: r.user_id, metadata: { role: r.role_key, countryId: r.country_id } });
}

// ---------------------------------------------------------------- Statut du compte (suspension, désactivation)
export async function setUserStatus(
  c: Ctx, actor: Principal, targetUserId: string, status: "active" | "suspended" | "disabled", reason: string,
): Promise<void> {
  if (!reason.trim()) throw new AccessDenied("reason_required");
  const target = await loadPrincipal(c.sql, targetUserId, null);
  if (!target.userId) throw new AccessDenied("not_found");
  const d = canManageUser(actor, target);
  if (!d.ok) {
    await c.audit.log({ action: "rbac.denied", actorUserId: actor.userId, targetType: "user", targetId: targetUserId, metadata: { permission: "users.manage", reason: d.reason } });
    throw new AccessDenied(d.reason);
  }
  await c.sql`update private.users set status = ${status}, status_reason = ${reason.slice(0, 500)}, status_changed_at = now() where id = ${targetUserId}`;
  if (status !== "active") await c.sql`delete from private.sessions where user_id = ${targetUserId}`;
  const action = status === "active" ? "account.reactivated" : status === "suspended" ? "account.suspended" : "account.disabled";
  await c.audit.log({ action, actorUserId: actor.userId, targetType: "user", targetId: targetUserId, metadata: { status } });
  const [u] = await c.sql<{ email: string; preferred_language: string }[]>`select email, preferred_language from private.users where id = ${targetUserId}`;
  if (u && status !== "disabled") {
    await sendTemplated(c.sql, c.sender, { userId: targetUserId, to: u.email, template: status === "active" ? "account_reactivated" : "account_suspended", locale: asLocale(u.preferred_language) });
  }
}

/**
 * Procédure « facteur perdu » (comptes internes) — protégée contre la désactivation frauduleuse :
 * - seul un administrateur global (permission users.reset_mfa, lui-même sous second facteur) ;
 * - jamais sur son propre compte ;
 * - motif obligatoire + référence de la vérification d'identité hors ligne (ex. appel vidéo, pièce vérifiée) ;
 * - toutes les sessions de la personne sont fermées et elle est prévenue par e-mail ;
 * - à la connexion suivante, son compte interne n'a AUCUN droit tant qu'elle n'a pas reconfiguré le second facteur.
 */
export async function resetMfa(c: Ctx, actor: Principal, targetUserId: string, reason: string, identityCheckRef: string): Promise<void> {
  if (!actor.userId || actor.userId === targetUserId) throw new AccessDenied("self_management");
  if (!can(actor, "users.reset_mfa")) {
    await c.audit.log({ action: "rbac.denied", actorUserId: actor.userId, targetType: "user", targetId: targetUserId, metadata: { permission: "users.reset_mfa" } });
    throw new AccessDenied("missing_permission");
  }
  if (reason.trim().length < 10 || identityCheckRef.trim().length < 3) throw new AccessDenied("reason_required");
  const target = await loadPrincipal(c.sql, targetUserId, null);
  if (!target.userId) throw new AccessDenied("not_found");
  // On ne réinitialise que le facteur d'un compte de rang inférieur (un administrateur global ne touche pas à un autre).
  const targetMax = target.grants.reduce((m, g) => Math.max(m, g.rank), 10);
  if (rankFor(actor, null) <= targetMax) throw new AccessDenied("rank_too_low");
  await c.sql.begin(async (tx) => {
    await tx`delete from private.two_factors where user_id = ${targetUserId}`;
    await tx`update private.users set two_factor_enabled = false where id = ${targetUserId}`;
    await tx`delete from private.sessions where user_id = ${targetUserId}`;
  });
  await c.audit.log({ action: "auth.mfa_reset_by_admin", actorUserId: actor.userId, targetType: "user", targetId: targetUserId, metadata: { reason: `${reason.slice(0, 150)} [ref ${identityCheckRef.slice(0, 40)}]` } });
  const [u] = await c.sql<{ email: string; preferred_language: string }[]>`select email, preferred_language from private.users where id = ${targetUserId}`;
  if (u) await sendTemplated(c.sql, c.sender, { userId: targetUserId, to: u.email, template: "mfa_reset", locale: asLocale(u.preferred_language) });
}

// ---------------------------------------------------------------- Conservation (purge des données techniques expirées)
export const RETENTION = {
  expiredSessionsDays: 0,
  verificationsDays: 0,
  rateLimitsDays: 1,
  devOutboxDays: 7,
  emailDeliveriesDays: 365,
  /** Comptes jamais vérifiés : supprimés après 30 jours. */
  unverifiedAccountsDays: 30,
} as const;

/** Supprime uniquement des données techniques expirées ou abandonnées (jamais de contenu juridique ni d'audit). */
export async function purgeExpired(sql: Sql): Promise<Record<string, number>> {
  const n = async (q: PromiseLike<{ length: number }>) => (await q).length;
  return {
    sessions: await n(sql`delete from private.sessions where expires_at < now() returning id`),
    verifications: await n(sql`delete from private.verifications where expires_at < now() returning id`),
    rateLimits: await n(sql`delete from private.rate_limits where last_request < (extract(epoch from now() - interval '1 day') * 1000)::bigint returning id`),
    devOutbox: await n(sql`delete from private.dev_email_outbox where created_at < now() - interval '7 days' returning id`),
    emailDeliveries: await n(sql`delete from private.email_deliveries where created_at < now() - interval '365 days' returning id`),
    // Conversations Lawgan expirées (24 h sans compte, 24 mois d'inactivité avec compte) : messages et
    // signalements liés partent avec elles (clés étrangères en cascade).
    lawganConversations: await n(sql`delete from private.lawgan_conversations where expires_at <= now() returning id`),
    // Adresse d'un invité qui n'a pas répondu : effacée 30 jours après la fin de l'invitation. Accès terminés : 12 mois.
    betaInvitations: await n(sql`delete from private.beta_access where accepted_at is null and invitation_expires_at < now() - interval '30 days' returning id`),
    betaEnded: await n(sql`delete from private.beta_access where coalesce(revoked_at, access_expires_at) < now() - interval '365 days' returning id`),
    errorCounters: await n(sql`delete from ops.error_counters where hour < now() - interval '90 days' returning hour`),
    unverifiedUsers: await n(sql`
      delete from private.users u where not u.email_verified and u.created_at < now() - interval '30 days'
         and not exists (select 1 from private.user_roles r where r.user_id = u.id) returning id`),
  };
}

// ---------------------------------------------------------------- Liste des comptes pour l'administration
export interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  status: string;
  twoFactorEnabled: boolean;
  createdAt: Date;
  roles: { id: string; role: RoleKey; countryId: string | null; jurisdictionId: string | null }[];
}

/**
 * Comptes visibles par la personne : tous (permission globale `users.read`) ou seulement les comptes internes
 * ayant un rôle dans SES pays (administrateur pays). Les particuliers ne sont jamais visibles d'un admin pays.
 */
export async function listUsersForAdmin(sql: Sql, actor: Principal, limit = 200): Promise<AdminUserRow[]> {
  const scope = countriesWith(actor, "users.read");
  if (scope !== "all" && scope.length === 0) throw new AccessDenied("missing_permission");
  const users = scope === "all"
    ? await sql<{ id: string; email: string; name: string; status: string; two_factor_enabled: boolean; created_at: Date }[]>`
        select id, email, name, status, two_factor_enabled, created_at from private.users order by created_at desc limit ${limit}`
    : await sql<{ id: string; email: string; name: string; status: string; two_factor_enabled: boolean; created_at: Date }[]>`
        select u.id, u.email, u.name, u.status, u.two_factor_enabled, u.created_at from private.users u
         where exists (select 1 from private.user_roles r where r.user_id = u.id and r.country_id in ${sql(scope)})
         order by u.created_at desc limit ${limit}`;
  const roles = users.length
    ? await sql<{ id: string; user_id: string; role_key: RoleKey; country_id: string | null; jurisdiction_id: string | null }[]>`
        select id, user_id, role_key, country_id, jurisdiction_id from private.user_roles where user_id in ${sql(users.map((u) => u.id))}`
    : [];
  return users.map((u) => ({
    id: u.id, email: u.email, name: u.name, status: u.status, twoFactorEnabled: u.two_factor_enabled, createdAt: u.created_at,
    // Un admin pays ne voit que les attributions de ses pays.
    roles: roles.filter((r) => r.user_id === u.id && (scope === "all" || (r.country_id !== null && scope.includes(r.country_id))))
      .map((r) => ({ id: r.id, role: r.role_key, countryId: r.country_id, jurisdictionId: r.jurisdiction_id })),
  }));
}
