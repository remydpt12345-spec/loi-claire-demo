import "server-only";
import { DEMO_ACCOUNTS, demoCode, demoSignIn, type DemoAccountKey } from "@loi-claire/auth";
import { isLocale, type Locale } from "@/i18n";
import { lc } from "./auth";
import { accountHref, href, studioHref } from "./routes";
import { sandbox } from "./scope";

/** Page « Essayer Loi Claire » : tout ce qui est lu ici vient de l'espace du visiteur, jamais d'un autre. */
export interface SimulatedMail { id: string; to: string; subject: string; body: string; link: string | null; at: Date }

export async function simulatedInbox(): Promise<SimulatedMail[]> {
  if (!sandbox()?.personal) return [];
  const { sql, siteUrl } = lc();
  const rows = await sql<{ id: string; to_address: string; subject: string; text_body: string; created_at: Date | string }[]>`
    select id, to_address, subject, text_body, created_at from private.dev_email_outbox order by created_at desc limit 20`;
  return rows.map((r) => {
    const url = r.text_body.match(/https?:\/\/\S+/g)?.find((u) => { try { return new URL(u).origin === new URL(siteUrl).origin; } catch { return false; } });
    // Chemin interne seulement : un texte saisi par le visiteur ne peut pas produire de lien vers un autre site.
    const u = url ? new URL(url) : null;
    return { id: r.id, to: r.to_address, subject: r.subject, body: r.text_body, link: u ? u.pathname + u.search + u.hash : null, at: new Date(r.created_at) };
  });
}

export async function demoCodes(): Promise<Record<string, string | null>> {
  if (!sandbox()?.personal) return {};
  const { sql, secret } = lc();
  return Object.fromEntries(await Promise.all(DEMO_ACCOUNTS.filter((a) => a.role).map(async (a) => [a.key, await demoCode(sql, secret, a)] as const)));
}

/** Première page utile de chaque profil. */
export function landing(locale: Locale, key: DemoAccountKey): string {
  if (key === "particulier") return accountHref(locale);
  if (key === "administration" || key === "pays") return href(locale, "admin");
  if (key === "audit") return studioHref(locale, "journal");
  if (key === "publication") return `${studioHref(locale)}?statut=validated#fiches`;
  if (key === "coordination") return studioHref(locale, "affectations");
  return studioHref(locale, "dossiers"); // « Mes dossiers » : la fiche qui attend cette personne
}

export async function enterAs(key: string, headers: Headers): Promise<string[] | null> {
  const { sql, secret, siteUrl, auth } = lc();
  // La session précédente est vraiment fermée avant d'en ouvrir une autre.
  if (headers.get("cookie")?.includes("session_token")) {
    await auth.api.signOut({ headers }).catch(() => undefined);
  }
  return demoSignIn({ sql, secret, siteUrl, handler: (r) => auth.handler(r), headers }, key);
}

export const formLocale = (v: FormDataEntryValue | null): Locale => (isLocale(v) ? v : "fr");

/** Retour vers une page du site (réponse 303 : le navigateur recharge par une simple lecture). */
export function back(path: string, cookies: string[] = []): Response {
  const h = new Headers({ location: path, "cache-control": "no-store" });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status: 303, headers: h });
}
