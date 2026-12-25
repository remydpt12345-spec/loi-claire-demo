import "server-only";
import { headers } from "next/headers";
import { env, isHosted } from "@loi-claire/config/env";
import { createAuth, DEMO_EMAIL_DOMAIN, senderFromEnv, principalForSession, type Principal } from "@loi-claire/auth";
import { isSuspended } from "@loi-claire/db";
import { db } from "./db";
import { isPublicDemo } from "./public-demo";
import { isInteractiveDemo, scope } from "./scope";

type Instance = ReturnType<typeof build>;

function build() {
  const e = env();
  const sql = db();
  const sender = senderFromEnv(e, sql);
  const a = createAuth({ sql, sender, appEnv: e.APP_ENV, secret: e.BETTER_AUTH_SECRET, siteUrl: e.PUBLIC_SITE_URL,
    clientIpHeader: e.CLIENT_IP_HEADER, privateBeta: e.SITE_ACCESS === "private_beta", signUpSuspended: () => isSuspended(sql, "sign_up"),
    onlyEmailDomain: isInteractiveDemo() ? DEMO_EMAIL_DOMAIN : undefined });
  return { ...a, sql, sender, ctx: { sql, audit: a.audit, sender }, siteUrl: e.PUBLIC_SITE_URL, secret: e.BETTER_AUTH_SECRET, requiredIpHeader: isHosted(e.APP_ENV) ? e.CLIENT_IP_HEADER : undefined, emailsEnabled: e.EMAIL_PROVIDER !== "disabled" };
}

/** Instance unique de l'authentification pour le processus. */
export function lc(): Instance {
  const g = scope<{ __lcAuth?: Instance }>();
  g.__lcAuth ??= build();
  return g.__lcAuth;
}

export interface Current {
  user: { id: string; email: string; name: string; preferredLanguage: string; twoFactorEnabled: boolean };
  session: { id: string; createdAt: Date; expiresAt: Date };
  principal: Principal;
}

/**
 * Identité de la requête en cours, relue côté serveur : session validée par Better Auth, puis rôles, statut,
 * second facteur et âge de session relus en base. Rien ne vient du navigateur à part le cookie de session.
 */
export async function current(h?: Headers): Promise<Current | null> {
  if (isPublicDemo()) return null; // aucune session dans la démonstration publique, même avec un cookie
  const hdrs = h ?? (await headers());
  const s = await lc().auth.api.getSession({ headers: hdrs });
  if (!s) return null;
  const principal = await principalForSession(lc().sql, { id: s.session.id, userId: s.user.id, createdAt: new Date(s.session.createdAt) });
  if (!principal.userId) return null;
  const u = s.user as typeof s.user & { preferredLanguage?: string; twoFactorEnabled?: boolean };
  return {
    user: { id: u.id, email: u.email, name: u.name, preferredLanguage: u.preferredLanguage ?? "fr", twoFactorEnabled: !!u.twoFactorEnabled },
    session: { id: s.session.id, createdAt: new Date(s.session.createdAt), expiresAt: new Date(s.session.expiresAt) },
    principal,
  };
}
