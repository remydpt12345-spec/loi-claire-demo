import "server-only";
import { cookies } from "next/headers";
import { env, isHosted } from "@loi-claire/config/env";
import { isSuspended } from "@loi-claire/db";
import { anonKeyHash, CircuitBreaker, keyring, newAnonKey, providersFromEnv, RETENTION, type EngineDeps, type Keyring, type Owner } from "@loi-claire/lawgan";
import { OPENING_POLICY, openingReport } from "@loi-claire/editorial";
import { current, type Current } from "./auth";
import { db } from "./db";
import { searchIndex } from "./search";
import { scope } from "./scope";

/**
 * Lawgan côté site. Le moteur, ses fournisseurs et son disjoncteur sont uniques pour le processus.
 * Propriétaire d'une conversation : le compte (session relue en base) ou, sans compte, un jeton aléatoire
 * conservé dans un cookie httpOnly de 24 h dont seule l'empreinte HMAC est en base.
 */
export const ANON_COOKIE = "lc_lawgan";

export function lawgan() {
  const g = scope<{ __lcLawgan?: { deps: EngineDeps; key: Keyring } }>();
  if (!g.__lcLawgan) {
    const e = env();
    const key = keyring(e.DATA_ENCRYPTION_KEY);
    const sql = db();
    g.__lcLawgan = {
      key,
      deps: {
        sql, readerSql: sql, getIndex: searchIndex, keyring: key, providers: providersFromEnv(e), prices: e.LAWGAN_PRICES, breaker: new CircuitBreaker(),
        // Fiches fictives admises seulement en mode démonstration (interdit en préproduction et production par la config).
        allowDemo: e.LAWGAN_DEMO,
        // Ouverture domaine par domaine : hors démonstration, seuls les domaines de la politique peuvent recevoir une réponse.
        openDomains: e.LAWGAN_DEMO ? undefined : OPENING_POLICY.domains.map((d) => d.category),
        limits: { monthlyBudgetUsd: e.AI_MONTHLY_BUDGET_USD, minuteLimit: e.LAWGAN_MINUTE_LIMIT, userDailyLimit: e.LAWGAN_USER_DAILY_LIMIT, anonDailyLimit: e.LAWGAN_ANON_DAILY_LIMIT },
        activeCountries: async () => (await sql<{ iso2: string }[]>`select iso2 from content.countries where status = 'active'`).map((r) => r.iso2),
      },
    };
  }
  return g.__lcLawgan;
}

export const lawganEnabled = () => env().LAWGAN_ENABLED;

/** Nombre de fiches utilisables par Lawgan aujourd'hui (publiées, validées, fiables, pays actif). Relu au plus toutes les 60 s. */
export async function lawganCorpusSize(now = Date.now()): Promise<number> {
  const corpusCache = scope<{ __lcCorpus?: { at: number; n: number } }>();
  const c = corpusCache.__lcCorpus;
  if (c && now - c.at < 60_000) return c.n;
  let n = 0;
  try {
    const [r] = await db()<{ n: number }[]>`
      select count(distinct v.content_id)::int as n from content.v_lawgan_corpus v
      join content.countries co on co.iso2 = v.country where co.status = 'active'`;
    n = r?.n ?? 0;
  } catch { n = 0; } // base indisponible : Lawgan fermé, le reste du site continue
  corpusCache.__lcCorpus = { at: now, n };
  return n;
}
/** Politique d'ouverture : tous les critères tiennent-ils aujourd'hui, sur l'état réel de la base ? Erreur ou doute = non. */
export async function openingReady(now = Date.now()): Promise<boolean> {
  const policyCache = scope<{ __lcOpening?: { at: number; ready: boolean } }>();
  const c = policyCache.__lcOpening;
  if (c && now - c.at < 60_000) return c.ready;
  let ready = false;
  try { ready = (await openingReport(db())).ready; } catch { ready = false; }
  policyCache.__lcOpening = { at: now, ready };
  return ready;
}
/**
 * Lawgan est ouvert seulement si les TROIS conditions tiennent : la coupure générale l'autorise (et, hors développement,
 * la décision d'ouverture — vérifiée au démarrage par la configuration), le corpus fiable atteint le seuil, ET la
 * politique d'ouverture approuvée est entièrement remplie (packages/editorial/data/politique-ouverture-lawgan.json).
 * Un critère qui tombe referme Lawgan en une minute au plus. Seul le mode démonstration (corpus fictif, interdit en
 * préproduction et en production) échappe à la politique.
 */
export async function lawganOpen(): Promise<boolean> {
  if (!lawganEnabled()) return false;
  if (await isSuspended(db(), "lawgan")) return false; // coupure d'urgence : relue à chaque demande, effet immédiat
  if ((await lawganCorpusSize()) < (env().LAWGAN_MIN_FICHES ?? 1)) return false;
  return env().LAWGAN_DEMO || await openingReady();
}
export const lawganDemo = () => env().LAWGAN_DEMO;
export const anonymousAllowed = () => env().LAWGAN_ALLOW_ANONYMOUS;

export interface Who { owner: Owner; me: Current | null; anonKey?: string; newAnon?: boolean }

/** Propriétaire de la requête. `create` : fabrique un jeton anonyme si besoin (à poser en cookie par l'appelant). */
export async function who(h: Headers, create = false): Promise<Who | null> {
  const me = await current(h);
  if (me) return { owner: { userId: me.user.id }, me };
  if (!anonymousAllowed()) return null;
  const existing = (await cookies()).get(ANON_COOKIE)?.value;
  if (existing && /^[A-Za-z0-9_-]{32}$/.test(existing)) return { owner: { anonKeyHash: anonKeyHash(lawgan().key, existing) }, me: null, anonKey: existing };
  if (!create) return null;
  const k = newAnonKey();
  return { owner: { anonKeyHash: anonKeyHash(lawgan().key, k) }, me: null, anonKey: k, newAnon: true };
}

export async function setAnonCookie(key: string) {
  (await cookies()).set(ANON_COOKIE, key, {
    httpOnly: true, sameSite: "lax", secure: isHosted(env().APP_ENV), path: "/", maxAge: RETENTION.anonymousHours * 3600,
  });
}
