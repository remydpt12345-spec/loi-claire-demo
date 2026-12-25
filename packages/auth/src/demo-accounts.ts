import { createHmac, randomBytes } from "node:crypto";
import { hashPassword, symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import type { Sql } from "@loi-claire/db";
import type { RoleKey } from "@loi-claire/db/rbac";
import { AUTH_BASE_PATH } from "./auth";

/**
 * Comptes FICTIFS de la démonstration interactive (APP_ENV=interactive_demo). Ils n'existent que dans une base `*_demo`.
 * Le mot de passe est public par nature : il n'ouvre que la copie jetable du visiteur. La connexion en un clic passe par le
 * VRAI parcours (mot de passe, puis code à 6 chiffres) : aucune protection n'est contournée, la démonstration tape à sa place.
 */
export const DEMO_EMAIL_DOMAIN = "@demo.invalid";
export const DEMO_PASSWORD = "demonstration-loi-claire";
export type DemoAccountKey = "particulier" | "redaction" | "relecture" | "validation" | "publication" | "coordination" | "pays" | "audit" | "administration";
export interface DemoAccount { key: DemoAccountKey; id: string; email: string; name: string; role: RoleKey | null; global?: boolean }

const id = (n: number) => `00000000-0000-4000-8000-0000000de0${n.toString(16).padStart(2, "0")}`;
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { key: "particulier", id: id(16), email: `particulier${DEMO_EMAIL_DOMAIN}`, name: "Camille Exemple (fictif)", role: null },
  { key: "redaction", id: id(17), email: `redaction${DEMO_EMAIL_DOMAIN}`, name: "Noa Rédaction (fictif)", role: "legal_writer" },
  { key: "relecture", id: id(18), email: `relecture${DEMO_EMAIL_DOMAIN}`, name: "Sacha Relecture (fictif)", role: "legal_reviewer" },
  { key: "validation", id: id(19), email: `validation${DEMO_EMAIL_DOMAIN}`, name: "Alix Validation (fictif)", role: "legal_validator" },
  { key: "publication", id: id(20), email: `publication${DEMO_EMAIL_DOMAIN}`, name: "Charlie Publication (fictif)", role: "publication_manager" },
  { key: "coordination", id: id(21), email: `coordination${DEMO_EMAIL_DOMAIN}`, name: "Lou Coordination (fictif)", role: "editorial_lead" },
  { key: "pays", id: id(22), email: `pays${DEMO_EMAIL_DOMAIN}`, name: "Eden Belgique (fictif)", role: "country_admin" },
  { key: "audit", id: id(23), email: `audit${DEMO_EMAIL_DOMAIN}`, name: "Maé Audit (fictif)", role: "auditor", global: true },
  { key: "administration", id: id(24), email: `administration${DEMO_EMAIL_DOMAIN}`, name: "Andrea Administration (fictif)", role: "global_admin", global: true },
];

async function assertDemoDatabase(sql: Sql) {
  const [r] = await sql<{ db: string }[]>`select current_database() as db`;
  if (!/_demo$/.test(r!.db)) throw new Error(`Comptes de démonstration refusés sur la base « ${r!.db} » (réservés à *_demo)`);
}

/** Crée les comptes, leurs rôles et leur mot de passe. Le second facteur est posé au démarrage (`armDemoAccounts`). */
export async function createDemoAccounts(sql: Sql, countryId: string): Promise<void> {
  await assertDemoDatabase(sql);
  const password = await hashPassword(DEMO_PASSWORD);
  for (const a of DEMO_ACCOUNTS) {
    await sql`insert into private.users (id, email, email_verified, name, two_factor_enabled) values (${a.id}, ${a.email}, true, ${a.name}, ${a.role !== null})`;
    await sql`insert into private.accounts (user_id, account_id, provider_id, password) values (${a.id}, ${a.id}, 'credential', ${password})`;
    if (a.role) await sql`insert into private.user_roles (user_id, role_key, country_id) values (${a.id}, ${a.role}, ${a.global ? null : countryId})`;
  }
}

/** Second facteur des comptes d'équipe, chiffré avec la clé de CE démarrage : rien de secret n'est rangé dans l'image livrée. */
export async function armDemoAccounts(sql: Sql, secret: string): Promise<void> {
  await assertDemoDatabase(sql);
  for (const a of DEMO_ACCOUNTS.filter((x) => x.role)) {
    const sealed = await symmetricEncrypt({ key: secret, data: randomBytes(24).toString("base64url") });
    const none = await symmetricEncrypt({ key: secret, data: "[]" });
    await sql`insert into private.two_factors (user_id, secret, backup_codes, verified) values (${a.id}, ${sealed}, ${none}, true)
              on conflict (user_id) do update set secret = excluded.secret, backup_codes = excluded.backup_codes, verified = true`;
  }
}

/** Code à 6 chiffres (RFC 6238, 30 s), comme l'afficherait une application d'authentification. */
export function totpCode(secret: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", Buffer.from(secret, "utf8")).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}

/** Code actuel d'un compte de démonstration (jamais d'un autre compte) ; null s'il n'a pas ou plus de second facteur. */
export async function demoCode(sql: Sql, secret: string, account: DemoAccount): Promise<string | null> {
  await assertDemoDatabase(sql);
  const [r] = await sql<{ secret: string }[]>`
    select t.secret from private.two_factors t join private.users u on u.id = t.user_id
     where u.id = ${account.id} and u.email = ${account.email} and u.two_factor_enabled and t.verified`;
  return r ? totpCode(await symmetricDecrypt({ key: secret, data: r.secret })) : null;
}

const cookiePairs = (list: string[]) => list.map((c) => c.split(";")[0]!).join("; ");

/** Connexion en un clic : rejoue le vrai parcours et rend les cookies à poser. `null` si le visiteur a bloqué ce compte. */
export async function demoSignIn(o: { sql: Sql; secret: string; siteUrl: string; handler: (r: Request) => Promise<Response>; headers: Headers }, key: string): Promise<string[] | null> {
  const account = DEMO_ACCOUNTS.find((a) => a.key === key);
  if (!account) return null;
  await assertDemoDatabase(o.sql);
  const call = (path: string, body: unknown, cookie?: string) => {
    const headers = new Headers({ "content-type": "application/json", origin: new URL(o.siteUrl).origin });
    for (const h of ["x-real-ip", "user-agent"]) { const v = o.headers.get(h); if (v) headers.set(h, v); }
    if (cookie) headers.set("cookie", cookie);
    return o.handler(new Request(new URL(AUTH_BASE_PATH + path, o.siteUrl), { method: "POST", headers, body: JSON.stringify(body) }));
  };
  const first = await call("/sign-in/email", { email: account.email, password: DEMO_PASSWORD });
  if (!first.ok) return null;
  const cookies = first.headers.getSetCookie();
  const body = (await first.json()) as { twoFactorRedirect?: boolean };
  if (!body.twoFactorRedirect) return cookies;
  const code = await demoCode(o.sql, o.secret, account);
  if (!code) return null;
  const second = await call("/two-factor/verify-totp", { code }, cookiePairs(cookies));
  return second.ok ? second.headers.getSetCookie() : null;
}
