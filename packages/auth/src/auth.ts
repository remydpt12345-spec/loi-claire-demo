import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/postgres-js";
import type { Sql } from "@loi-claire/db";
import * as schema from "@loi-claire/db/schema";
import { createAuditor, type Auditor } from "./audit";
import type { EmailSender } from "./email/sender";
import { sendTemplated } from "./email/send";
import { asLocale, type TemplateKey } from "./email/templates";
import { acceptInvitation, findInvitation } from "./beta";
import { INTERNAL_SESSION_MAX_AGE_MS } from "./rbac";

export const AUTH_BASE_PATH = "/api/auth";
export const CONSENT_VERSION = "2026-12-24";
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
/** Verrouillage par compte : 5 échecs en 15 minutes bloquent ce compte 15 minutes (quelle que soit l'IP). */
export const LOCKOUT = { maxFailures: 5, windowMinutes: 15 };

export interface AuthConfig {
  sql: Sql;
  sender: EmailSender;
  appEnv: "development" | "test" | "demonstration" | "public_demo" | "interactive_demo" | "preproduction" | "production";
  secret: string;
  siteUrl: string;
  /** En-tête portant l'adresse du visiteur, écrit par le serveur web (voir CLIENT_IP_HEADER). */
  clientIpHeader?: string;
  /** Bêta privée : l'inscription exige une invitation valable. */
  privateBeta?: boolean;
  /** Coupure d'urgence des inscriptions, relue à chaque demande. */
  signUpSuspended?: () => Promise<boolean>;
  /** Démonstration interactive : seules les adresses fictives de ce domaine (« @demo.invalid ») peuvent s'inscrire. */
  onlyEmailDomain?: string;
}

/**
 * Routes de Better Auth volontairement coupées : connexions sociales (pas avant une étude RGPD dédiée),
 * changement d'e-mail (lot ultérieur), et toutes les routes qui renvoient des jetons de session au navigateur
 * (la liste des sessions passe par notre propre API, sans jeton).
 */
export const DISABLED_PATHS = [
  "/sign-in/social", "/link-social", "/unlink-account", "/list-accounts", "/account-info", "/get-access-token",
  "/refresh-token", "/change-email", "/update-session", "/list-sessions", "/revoke-session", "/delete-user/callback",
  "/two-factor/send-otp", "/two-factor/verify-otp",
  // La session se lit côté serveur (auth.api.getSession) ; la route HTTP renverrait le jeton au navigateur.
  "/get-session",
];

async function isInternalUser(sql: Sql, userId: string): Promise<boolean> {
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from private.user_roles ur join private.roles r on r.key = ur.role_key
     where ur.user_id = ${userId} and r.internal and (ur.expires_at is null or ur.expires_at > now())`;
  return (r?.n ?? 0) > 0;
}

/**
 * Un compte qui a contribué au contenu juridique (ou porte un rôle interne) ne se supprime pas : il se désactive.
 * La liste des tables est lue dans la base elle-même (toute clé étrangère « on delete restrict » vers les comptes) :
 * une table ajoutée plus tard est prise en compte d'office. Sinon la suppression échouait sans explication.
 */
export async function hasLegalHistory(sql: Sql, userId: string): Promise<boolean> {
  if (await isInternalUser(sql, userId)) return true;
  const refs = await sql<{ tbl: string; col: string }[]>`
    select format('%I.%I', n.nspname, r.relname) as tbl, quote_ident(a.attname) as col
      from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'private.users'::regclass and c.confdeltype in ('r', 'a')`;
  if (!refs.length) return false;
  // Noms issus du catalogue et mis entre guillemets par PostgreSQL ; l'identifiant reste un paramètre.
  const [r] = await sql.unsafe<{ found: boolean }[]>(`select ${refs.map((x) => `exists (select 1 from ${x.tbl} where ${x.col} = $1::uuid)`).join(" or ")} as found`, [userId]);
  return r?.found === true;
}

export function createAuth(cfg: AuthConfig) {
  const { sql, sender, appEnv } = cfg;
  const audit: Auditor = createAuditor(sql, cfg.secret);
  const ipHeader = cfg.clientIpHeader ?? "x-forwarded-for";
  const ip = (headers: Headers | undefined) => headers?.get(ipHeader)?.split(",")[0]?.trim() ?? null;
  const strict = appEnv === "production" || appEnv === "preproduction" || appEnv === "public_demo" || (appEnv === "interactive_demo" && cfg.siteUrl.startsWith("https://"));

  const mail = async (userId: string | null, to: string, template: TemplateKey, locale: unknown, url?: string) =>
    sendTemplated(sql, sender, { userId, to, template, locale: asLocale(locale), url });

  const userOf = async (userId: string) => {
    const [u] = await sql<{ email: string; preferred_language: string }[]>`
      select email, preferred_language from private.users where id = ${userId}`;
    return u;
  };

  const failuresFor = async (email: string) => {
    const [r] = await sql<{ n: number }[]>`
      select count(*)::int as n from private.audit_logs
       where action = 'auth.sign_in_failed' and subject_hash = ${audit.subjectHash(email)}
         and at > now() - make_interval(mins => ${LOCKOUT.windowMinutes})`;
    return r?.n ?? 0;
  };

  const auth = betterAuth({
    appName: "Loi Claire",
    baseURL: cfg.siteUrl,
    basePath: AUTH_BASE_PATH,
    secret: cfg.secret,
    trustedOrigins: [cfg.siteUrl],
    telemetry: { enabled: false },
    disabledPaths: DISABLED_PATHS,
    // Journal technique minimal : jamais les arguments (qui peuvent contenir adresse ou erreur détaillée).
    logger: {
      level: strict ? "error" : "warn",
      log: (level, message) => {
        const line = `[auth] ${level}: ${String(message).slice(0, 300)}`;
        if (level === "error") console.error(line); else console.warn(line);
      },
    },
    database: drizzleAdapter(drizzle(sql, { schema }), {
      provider: "pg",
      schema: {
        user: schema.users, session: schema.sessions, account: schema.accounts, verification: schema.verifications,
        twoFactor: schema.twoFactors, rateLimit: schema.rateLimits,
      },
    }),
    advanced: {
      database: { generateId: "uuid" },
      cookiePrefix: "lc",
      // Explicite : la bibliothèque coupe ces contrôles par défaut quand NODE_ENV=test ; on les veut partout.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      useSecureCookies: strict,
      defaultCookieAttributes: { sameSite: "lax", httpOnly: true },
      ipAddress: { ipAddressHeaders: [ipHeader] },
    },
    user: {
      additionalFields: {
        preferredLanguage: { type: "string", required: false, defaultValue: "fr", input: true },
        status: { type: "string", required: false, defaultValue: "active", input: false },
      },
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          if (await hasLegalHistory(sql, user.id)) {
            await audit.log({ action: "account.delete_refused", actorUserId: user.id, targetType: "user", targetId: user.id, metadata: { reason: "legal_history" } });
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_HAS_LEGAL_HISTORY", message: "Ce compte a un historique juridique : il doit être désactivé par un administrateur." });
          }
        },
        afterDelete: async (user) => {
          await audit.log({ action: "account.deleted", actorUserId: user.id, targetType: "user", targetId: user.id });
          await mail(null, user.email, "account_deleted", (user as { preferredLanguage?: string }).preferredLanguage);
        },
      },
    },
    session: {
      expiresIn: 7 * 24 * 3600,
      updateAge: 24 * 3600,
      freshAge: 15 * 60,
      cookieCache: { enabled: false },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await audit.log({ action: "auth.password_reset_requested", actorUserId: user.id, targetType: "user", targetId: user.id });
        await mail(user.id, user.email, "reset_password", (user as { preferredLanguage?: string }).preferredLanguage, url);
      },
      onPasswordReset: async ({ user }) => {
        await audit.log({ action: "auth.password_reset", actorUserId: user.id, targetType: "user", targetId: user.id });
        await mail(user.id, user.email, "password_changed", (user as { preferredLanguage?: string }).preferredLanguage);
      },
      onExistingUserSignUp: async ({ user }) => {
        await mail(user.id, user.email, "existing_account_sign_up", (user as { preferredLanguage?: string }).preferredLanguage, `${cfg.siteUrl}/${asLocale((user as { preferredLanguage?: string }).preferredLanguage)}/mot-de-passe-oublie`);
      },
      customSyntheticUser: ({ coreFields, additionalFields, id }) => ({ ...coreFields, preferredLanguage: "fr", status: "active", twoFactorEnabled: false, ...additionalFields, id }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user, url }) => {
        await mail(user.id, user.email, "verify_email", (user as { preferredLanguage?: string }).preferredLanguage, url);
      },
      afterEmailVerification: async (user) => {
        await audit.log({ action: "auth.email_verified", actorUserId: user.id, targetType: "user", targetId: user.id });
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 3600, max: 10 },
        "/request-password-reset": { window: 3600, max: 5 },
        "/send-verification-email": { window: 3600, max: 5 },
        "/reset-password": { window: 3600, max: 10 },
        "/change-password": { window: 3600, max: 10 },
        "/delete-user": { window: 3600, max: 5 },
        "/two-factor/verify-totp": { window: 60, max: 10 },
        "/two-factor/verify-backup-code": { window: 60, max: 5 },
        "/two-factor/enable": { window: 3600, max: 10 },
        "/two-factor/disable": { window: 3600, max: 10 },
        "/two-factor/generate-backup-codes": { window: 3600, max: 5 },
      },
    },
    plugins: [
      twoFactor({
        issuer: "Loi Claire",
        skipVerificationOnEnable: false,
        backupCodeOptions: { amount: 10, length: 10, storeBackupCodes: "encrypted" },
        accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 15 * 60 },
      }),
    ],
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [u] = await sql<{ status: string }[]>`select status from private.users where id = ${session.userId}`;
            if (!u || u.status !== "active") {
              await audit.log({ action: "auth.sign_in_blocked_status", actorUserId: session.userId, targetType: "user", targetId: session.userId, metadata: { status: u?.status ?? "missing" } });
              return false;
            }
            if (await isInternalUser(sql, session.userId)) {
              const cap = new Date(Date.now() + INTERNAL_SESSION_MAX_AGE_MS);
              return { data: { ...session, expiresAt: session.expiresAt < cap ? session.expiresAt : cap } };
            }
            return { data: session };
          },
          after: async (session) => {
            await sql`update private.users set last_sign_in_at = now() where id = ${session.userId}`;
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        switch (ctx.path) {
          case "/sign-up/email": {
            if (body.acceptTerms !== true || body.acceptPrivacy !== true) {
              throw new APIError("BAD_REQUEST", { code: "CONSENT_REQUIRED", message: "Consentement requis" });
            }
            if (body.preferredLanguage !== undefined && !["fr", "nl", "en"].includes(String(body.preferredLanguage))) {
              throw new APIError("BAD_REQUEST", { code: "INVALID_LANGUAGE", message: "Langue invalide" });
            }
            const name = typeof body.name === "string" ? body.name.trim() : "";
            if (name.length < 1 || name.length > 100) throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Nom invalide" });
            if (cfg.onlyEmailDomain && !String(body.email ?? "").trim().toLowerCase().endsWith(cfg.onlyEmailDomain)) {
              throw new APIError("BAD_REQUEST", { code: "DEMO_EMAIL_ONLY", message: "Adresse fictive attendue" });
            }
            if (await cfg.signUpSuspended?.()) throw new APIError("FORBIDDEN", { code: "SIGN_UP_SUSPENDED", message: "Inscriptions suspendues" });
            if (cfg.privateBeta && !(await findInvitation(sql, cfg.secret, String(body.email ?? ""), body.invitation))) {
              await audit.log({ action: "beta.sign_up_refused", ip: ip(ctx.headers) });
              throw new APIError("FORBIDDEN", { code: "INVITATION_REQUIRED", message: "Invitation requise ou non valable" });
            }
            return;
          }
          case "/sign-in/email": {
            const email = typeof body.email === "string" ? body.email : "";
            if (email && (await failuresFor(email)) >= LOCKOUT.maxFailures) {
              await audit.log({ action: "auth.sign_in_locked", subject: email, ip: ip(ctx.headers) });
              // Même réponse que l'adresse existe ou non : pas d'énumération.
              throw new APIError("TOO_MANY_REQUESTS", { code: "ACCOUNT_TEMPORARILY_LOCKED", message: "Trop de tentatives. Réessayez dans 15 minutes." });
            }
            return;
          }
          case "/two-factor/verify-totp":
          case "/two-factor/verify-backup-code":
            // Jamais d'« appareil de confiance » : le second facteur est demandé à chaque connexion.
            return { context: { body: { ...body, trustDevice: false } } };
          case "/change-password":
            // Changer de mot de passe déconnecte toujours les autres sessions.
            return { context: { body: { ...body, revokeOtherSessions: true } } };
          case "/update-user": {
            const keys = Object.keys(body);
            if (keys.some((k) => k !== "name" && k !== "preferredLanguage")) {
              throw new APIError("BAD_REQUEST", { code: "FIELD_NOT_EDITABLE", message: "Champ non modifiable" });
            }
            if (body.preferredLanguage !== undefined && !["fr", "nl", "en"].includes(String(body.preferredLanguage))) {
              throw new APIError("BAD_REQUEST", { code: "INVALID_LANGUAGE", message: "Langue invalide" });
            }
            if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim() || body.name.length > 100)) {
              throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Nom invalide" });
            }
            return;
          }
          case "/delete-user":
            if (typeof body.password !== "string" || !body.password) {
              throw new APIError("BAD_REQUEST", { code: "PASSWORD_REQUIRED", message: "Mot de passe requis" });
            }
            return;
          case "/two-factor/disable": {
            const s = await getSessionFromCtx(ctx);
            if (s && (await isInternalUser(sql, s.user.id))) {
              await audit.log({ action: "auth.mfa_disable_refused", actorUserId: s.user.id, targetType: "user", targetId: s.user.id, ip: ip(ctx.headers) });
              throw new APIError("FORBIDDEN", { code: "MFA_REQUIRED_FOR_INTERNAL", message: "La double authentification est obligatoire pour les comptes internes." });
            }
            return;
          }
          case "/sign-out": {
            const s = await getSessionFromCtx(ctx);
            if (s) await audit.log({ action: "auth.sign_out", actorUserId: s.user.id, targetType: "user", targetId: s.user.id });
            return;
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const returned = ctx.context.returned as unknown;
        const failed = returned instanceof APIError || returned instanceof Error;
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        const clientIp = ip(ctx.headers);
        const sessionUser = ctx.context.session?.user as { id: string; email: string; preferredLanguage?: string; twoFactorEnabled?: boolean } | undefined;
        const newUser = ctx.context.newSession?.user as { id: string } | undefined;
        switch (ctx.path) {
          case "/sign-up/email": {
            if (failed) return;
            const id = (returned as { user?: { id?: string } } | null)?.user?.id;
            if (!id) return;
            // En cas d'adresse déjà utilisée, l'identifiant est fictif : rien n'est écrit (la requête ne trouve personne).
            const productEmails = body.productEmails === true;
            const rows = await sql<{ id: string }[]>`
              insert into private.consents (user_id, purpose, version, granted, source)
              select u.id, p.purpose, ${CONSENT_VERSION}, p.granted, 'sign_up'
                from private.users u
                cross join (values ('terms', true), ('privacy', true), ('product_emails', ${productEmails})) as p(purpose, granted)
               where u.id = ${id} and u.created_at > now() - interval '5 minutes'
                 and not exists (select 1 from private.consents c where c.user_id = u.id)
              returning id`;
            if (cfg.privateBeta && rows.length) {
              const inv = await findInvitation(sql, cfg.secret, String(body.email ?? ""), body.invitation);
              if (inv && (await acceptInvitation(sql, inv, id))) await audit.log({ action: "beta.accepted", actorUserId: id, targetType: "beta_access", targetId: inv });
            }
            await audit.log({ action: "auth.sign_up", actorUserId: rows.length ? id : null, subject: String(body.email ?? ""), ip: clientIp, metadata: { outcome: rows.length ? "created" : "duplicate" } });
            return;
          }
          case "/sign-in/email": {
            const email = String(body.email ?? "");
            if (failed) {
              const status = (returned as APIError).statusCode;
              if (status === 401) {
                await audit.log({ action: "auth.sign_in_failed", subject: email, ip: clientIp });
                if ((await failuresFor(email)) === LOCKOUT.maxFailures) {
                  const [u] = await sql<{ id: string; email: string; preferred_language: string }[]>`
                    select id, email, preferred_language from private.users where email = ${email}`;
                  if (u) await mail(u.id, u.email, "sign_in_locked", u.preferred_language);
                }
              }
              return;
            }
            if ((returned as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
              await audit.log({ action: "auth.sign_in_mfa_pending", subject: email, ip: clientIp });
            } else if (newUser) {
              await audit.log({ action: "auth.sign_in", actorUserId: newUser.id, targetType: "user", targetId: newUser.id, ip: clientIp, metadata: { method: "password" } });
            }
            return;
          }
          case "/two-factor/verify-totp":
          case "/two-factor/verify-backup-code": {
            const method = ctx.path.endsWith("totp") ? "totp" : "backup_code";
            if (failed) {
              await audit.log({ action: "auth.mfa_verify_failed", actorUserId: sessionUser?.id ?? null, ip: clientIp, metadata: { method } });
              return;
            }
            if (sessionUser && !sessionUser.twoFactorEnabled && method === "totp") {
              await audit.log({ action: "auth.mfa_enabled", actorUserId: sessionUser.id, targetType: "user", targetId: sessionUser.id, ip: clientIp });
              await mail(sessionUser.id, sessionUser.email, "mfa_enabled", sessionUser.preferredLanguage);
              return;
            }
            if (newUser) {
              if (method === "backup_code") await audit.log({ action: "auth.mfa_backup_code_used", actorUserId: newUser.id, targetType: "user", targetId: newUser.id });
              await audit.log({ action: "auth.sign_in", actorUserId: newUser.id, targetType: "user", targetId: newUser.id, ip: clientIp, metadata: { method } });
            }
            return;
          }
          default:
            break;
        }
        if (failed || !sessionUser) return;
        const self = { actorUserId: sessionUser.id, targetType: "user", targetId: sessionUser.id, ip: clientIp } as const;
        switch (ctx.path) {
          case "/change-password":
            await audit.log({ action: "auth.password_changed", ...self });
            await mail(sessionUser.id, sessionUser.email, "password_changed", sessionUser.preferredLanguage);
            return;
          case "/two-factor/disable":
            await audit.log({ action: "auth.mfa_disabled", ...self });
            await mail(sessionUser.id, sessionUser.email, "mfa_disabled", sessionUser.preferredLanguage);
            return;
          case "/two-factor/generate-backup-codes":
            await audit.log({ action: "auth.mfa_backup_codes_regenerated", ...self });
            return;
          case "/revoke-sessions":
            await audit.log({ action: "auth.sessions_revoked", ...self, metadata: { outcome: "all" } });
            await mail(sessionUser.id, sessionUser.email, "sessions_revoked", sessionUser.preferredLanguage);
            return;
          case "/revoke-other-sessions":
            await audit.log({ action: "auth.sessions_revoked", ...self, metadata: { outcome: "others" } });
            return;
          case "/update-user":
            await audit.log({ action: "account.profile_updated", ...self, metadata: { field: Object.keys(body).sort().join(",") } });
            return;
          case "/send-verification-email":
            await audit.log({ action: "auth.verification_email_requested", ...self });
            return;
        }
      }),
    },
  });

  return { auth, audit, userOf };
}

export type LoiClaireAuth = ReturnType<typeof createAuth>;
