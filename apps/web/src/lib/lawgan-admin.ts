import "server-only";
import { activeGrants, can, countriesWith, mfaSetupRequired, type Principal } from "@loi-claire/auth";
import { store, usageSummary, type ReportView, type UsageSummary } from "@loi-claire/lawgan";
import { env } from "@loi-claire/config/env";
import { lc } from "./auth";
import { lawgan } from "./lawgan";

/**
 * Écran interne de Lawgan (atelier). Chaque lecture et chaque action revérifie, côté serveur, la permission de la
 * personne pour le PAYS concerné. Aucun rôle ne vient du navigateur.
 *  - lawgan.review_flagged : lire et traiter les réponses signalées (seulement la question et la réponse transmises) ;
 *  - lawgan.usage_read : compteurs d'usage et de coût (aucun texte de conversation) ;
 *  - content.flag / content.validate : retirer une fiche de Lawgan / l'y remettre (contrôlé par le service et la base).
 */
export interface LawganAccess { state: "ok" | "mfa" | "forbidden"; review: "all" | string[]; usage: boolean; flag: boolean }

const has = (p: Principal, perm: string) => activeGrants(p).some((g) => g.permissions.has(perm as never));

export function lawganAccess(p: Principal): LawganAccess {
  const wanted = ["lawgan.review_flagged", "lawgan.usage_read"];
  const holds = p.grants.some((g) => wanted.some((w) => g.permissions.has(w as never)));
  const review = countriesWith(p, "lawgan.review_flagged");
  const usage = has(p, "lawgan.usage_read");
  const state = holds && mfaSetupRequired(p) ? "mfa" : (review === "all" || review.length > 0 || usage) ? "ok" : "forbidden";
  return { state, review, usage, flag: has(p, "content.flag") };
}

/** Codes ISO des pays (la table des signalements garde le code, les droits portent sur l'identifiant). */
async function isoOf(ids: "all" | string[]): Promise<"all" | string[]> {
  if (ids === "all") return "all";
  if (!ids.length) return [];
  return (await lc().sql<{ iso2: string }[]>`select iso2 from content.countries where id in ${lc().sql(ids)}`).map((r) => r.iso2);
}

export async function reportsFor(p: Principal, status?: string): Promise<ReportView[]> {
  const a = lawganAccess(p);
  if (a.state !== "ok" || (a.review !== "all" && !a.review.length)) return [];
  return store.listReports(lawgan().deps.sql, lawgan().key, { status, countries: await isoOf(a.review) });
}

/** Traiter un signalement : seulement dans un pays où la personne a le droit (un signalement sans pays : droit global). */
export async function handleReportFor(p: Principal, id: string, status: "in_progress" | "closed", resolution: string | null): Promise<boolean> {
  const [r] = await lc().sql<{ country_id: string | null }[]>`
    select c.id as country_id from private.lawgan_reports r left join content.countries c on c.iso2 = r.country_iso2 where r.id = ${id}`;
  if (!r || !p.userId) return false;
  if (!can(p, "lawgan.review_flagged", r.country_id ? { countryId: r.country_id } : undefined)) return false;
  const ok = await store.handleReport(lawgan().deps.sql, id, p.userId, status, resolution);
  if (ok) await lc().audit.log({ action: "lawgan.report_handled", actorUserId: p.userId, targetType: "lawgan_report", targetId: id, metadata: { status } });
  return ok;
}

export async function usageFor(p: Principal): Promise<UsageSummary | null> {
  if (!lawganAccess(p).usage) return null;
  return usageSummary(lawgan().deps.sql, env().AI_MONTHLY_BUDGET_USD);
}
