import { createHash, randomBytes } from "node:crypto";
import { toDate, type Sql } from "@loi-claire/db";
import { AccessDenied, type Ctx } from "./account";
import { keyedHash } from "./crypto";
import { sendTemplated } from "./email/send";
import { asLocale, type Locale } from "./email/templates";
import { can, type Principal } from "./rbac";

/**
 * Bêta privée : seules entrent les personnes invitées une à une et l'équipe. L'accès est relu en base à chaque page :
 * une révocation prend effet à la demande suivante. L'invitation est nominative (adresse + code secret à usage unique).
 */
const INVITATION_DAYS = 14;
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const emailHash = (secret: string, email: string) => keyedHash(secret, "beta-email", email);

export interface BetaConfig { secret: string; siteUrl: string; maxTesters: number; accessDays: number }
/** Qui agit : une personne de l'administration, ou la ligne de commande du serveur (null). */
export type BetaActor = Principal | null;

function assertManager(actor: BetaActor) {
  if (actor && !can(actor, "operations.manage")) throw new AccessDenied("missing_permission");
}

export class BetaError extends Error {
  constructor(public readonly code: "invalid_email" | "already_invited" | "full" | "not_found" | "reason_required", message: string) { super(message); }
}

export interface InviteResult { id: string; bound: boolean; link: string | null; emailed: boolean }

export async function inviteTester(c: Ctx, actor: BetaActor, cfg: BetaConfig, input: { email: string; language?: string; sendEmail?: boolean }): Promise<InviteResult> {
  assertManager(actor);
  const email = input.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email)) throw new BetaError("invalid_email", "Adresse e-mail invalide.");
  const language: Locale = asLocale(input.language);
  const token = randomBytes(24).toString("base64url");
  const hash = emailHash(cfg.secret, email);
  const r = await c.sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('loi-claire:beta'))`;
    // Un accès terminé (invitation périmée ou durée dépassée) ne bloque ni une nouvelle invitation ni une place.
    await tx`update private.beta_access set revoked_at = now(), revoke_reason = 'Remplacé par une nouvelle invitation', email = null, token_hash = null
      where email_hash = ${hash} and revoked_at is null and (access_expires_at <= now() or (accepted_at is null and invitation_expires_at <= now()))`;
    const [dup] = await tx`select 1 from private.beta_access where email_hash = ${hash} and revoked_at is null`;
    if (dup) throw new BetaError("already_invited", "Cette adresse a déjà un accès ou une invitation en cours.");
    const [n] = await tx<{ n: number }[]>`select count(*)::int as n from private.beta_access
      where revoked_at is null and access_expires_at > now() and (accepted_at is not null or invitation_expires_at > now())`;
    if (n!.n >= cfg.maxTesters) throw new BetaError("full", `Le nombre maximal d'accès est atteint (${cfg.maxTesters}).`);
    const [u] = await tx<{ id: string }[]>`select id from private.users where email = ${email} and email_verified`;
    const [row] = await tx<{ id: string }[]>`
      insert into private.beta_access (email, email_hash, token_hash, language, user_id, accepted_at, created_by, invitation_expires_at, access_expires_at)
      values (${u ? null : email}, ${hash}, ${u ? null : tokenHash(token)}, ${language}, ${u?.id ?? null}, ${u ? tx`now()` : null}, ${actor?.userId ?? null},
              now() + make_interval(days => ${INVITATION_DAYS}), now() + make_interval(days => ${cfg.accessDays})) returning id`;
    return { id: row!.id, userId: u?.id ?? null };
  });
  await c.audit.log({ action: "beta.invited", actorUserId: actor?.userId ?? null, targetType: "beta_access", targetId: r.id, subject: email, metadata: { outcome: r.userId ? "existing_account" : "invitation" } });
  // Le code voyage après « # » : il n'est jamais envoyé au serveur web, donc jamais écrit dans ses journaux.
  const link = r.userId ? null : `${cfg.siteUrl.replace(/\/$/, "")}/${language}/inscription#invitation=${token}`;
  const emailed = input.sendEmail && link
    ? await sendTemplated(c.sql, c.sender, { userId: null, to: email, template: "beta_invitation", locale: language, url: link }, { direct: true }) : false;
  return { id: r.id, bound: !!r.userId, link, emailed };
}

export async function revokeTester(c: Ctx, actor: BetaActor, id: string, reason: string): Promise<void> {
  assertManager(actor);
  if (reason.trim().length < 5) throw new BetaError("reason_required", "Indiquer un motif (au moins 5 caractères).");
  const [r] = await c.sql<{ user_id: string | null }[]>`
    update private.beta_access set revoked_at = now(), revoked_by = ${actor?.userId ?? null}, revoke_reason = ${reason.trim().slice(0, 300)}, email = null, token_hash = null
     where id = ${id} and revoked_at is null returning user_id`;
  if (!r) throw new BetaError("not_found", "Accès introuvable ou déjà révoqué.");
  await c.audit.log({ action: "beta.revoked", actorUserId: actor?.userId ?? null, targetType: "beta_access", targetId: id });
}

export interface BetaRow { id: string; email: string | null; state: "invited" | "active" | "expired" | "revoked"; createdAt: Date; invitationExpiresAt: Date; accessExpiresAt: Date; revokeReason: string | null }
export async function listTesters(sql: Sql, actor: BetaActor): Promise<BetaRow[]> {
  assertManager(actor);
  const rows = await sql<{ id: string; email: string | null; state: BetaRow["state"]; created_at: Date; invitation_expires_at: Date; access_expires_at: Date; revoke_reason: string | null }[]>`
    select b.id, coalesce(u.email, b.email)::text as email, b.created_at, b.invitation_expires_at, b.access_expires_at, b.revoke_reason,
           case when b.revoked_at is not null then 'revoked' when b.access_expires_at <= now() then 'expired'
                when b.accepted_at is not null then 'active' when b.invitation_expires_at <= now() then 'expired' else 'invited' end as state
      from private.beta_access b left join private.users u on u.id = b.user_id
     order by b.revoked_at is not null, b.created_at desc limit 500`;
  return rows.map((r) => ({ id: r.id, email: r.email, state: r.state, createdAt: toDate(r.created_at), invitationExpiresAt: toDate(r.invitation_expires_at), accessExpiresAt: toDate(r.access_expires_at), revokeReason: r.revoke_reason }));
}

/** Invitation utilisable pour CETTE adresse avec CE code ? Une seule réponse possible en cas de refus : rien n'est révélé. */
export async function findInvitation(sql: Sql, secret: string, email: string, token: unknown): Promise<string | null> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const [r] = await sql<{ id: string }[]>`select id from private.beta_access
    where token_hash = ${tokenHash(token)} and email_hash = ${emailHash(secret, email)} and revoked_at is null and accepted_at is null
      and invitation_expires_at > now() and access_expires_at > now()`;
  return r?.id ?? null;
}

/** Rattache l'invitation au compte créé. L'adresse en clair et le code disparaissent. */
export async function acceptInvitation(sql: Sql, id: string, userId: string): Promise<boolean> {
  const r = await sql`update private.beta_access set user_id = ${userId}, accepted_at = now(), email = null, token_hash = null
    where id = ${id} and accepted_at is null and revoked_at is null returning id`;
  return r.length > 0;
}

/**
 * Cette personne peut-elle entrer ? Équipe (rôle interne, compte actif) : oui, sauf si son dernier accès a été
 * révoqué (une révocation l'emporte toujours). Testeur : accès accepté, non révoqué,
 * non expiré, et bêta non suspendue. `suspended` vient de la coupure d'urgence « beta ».
 */
export async function betaAllowed(sql: Sql, userId: string, suspended: boolean): Promise<boolean> {
  const [r] = await sql<{ staff: boolean; tester: boolean }[]>`
    select exists (select 1 from private.user_roles ur join private.roles ro on ro.key = ur.role_key
                    where ur.user_id = u.id and ro.internal and (ur.expires_at is null or ur.expires_at > now()))
             and not coalesce((select b.revoked_at is not null from private.beta_access b where b.user_id = u.id order by b.created_at desc limit 1), false) as staff,
           exists (select 1 from private.beta_access b where b.user_id = u.id and b.revoked_at is null and b.access_expires_at > now()) as tester
      from private.users u where u.id = ${userId} and u.status = 'active' and u.email_verified`;
  return !!r && (r.staff || (r.tester && !suspended));
}
