import cardsFile from "../data/candidates/fiches-be-lot2.json" with { type: "json" };
import { createAuditor, loadPrincipal } from "@loi-claire/auth";
import type { Sql } from "@loi-claire/db";
import { compareTranslation, personalAdvice, type CoherenceIssue, type Lang } from "./coherence.ts";
import { EditorialError, addNote, createContent, createVersion, updateVersion, type Ctx, type VersionPatch } from "./service.ts";

/**
 * Fiches CANDIDATES (lot 2) : textes de travail en trois langues, sources avec leur statut d'accès réel, informations
 * manquantes et questions au juriste. Rien n'y est validé : l'import crée des BROUILLONS, sans source « vérifiée »,
 * sans date de vigueur ni citation inventée. Un rédacteur doit ajouter les sources officielles avant toute relecture.
 */
export type SourceAccess = "read" | "seen_in_search" | "blocked" | "not_consulted";
export interface CandidateText {
  title: string; summary: string; legal_issue: string; rights_obligations: string;
  situation: string; rule: string; conditions: string; exceptions: string; procedure: string; deadlines: string; documents_needed: string; competent_bodies: string;
  regional_variants?: string;
}
export interface CandidateSource {
  title: string; authority: string; official: boolean; nature: "official_text" | "official_information" | "secondary"; articles: string[]; url: string | null;
  access: SourceAccess; checkedOn: string; supports: string[]; note: string;
}
export interface CandidateRule {
  kind: "rule" | "condition" | "exception" | "deadline" | "transitional" | "procedure_step"; statement: string;
  confidence: "official_information_read" | "official_information_seen" | "secondary_only" | "unknown"; sources: string[]; deadline?: { amount: number; unit: string; start: string };
}
export interface CandidateCard {
  slug: string; status: "a_verifier"; category: string; country: string; level: "federal" | "regional"; jurisdictions: string[]; territoryNote: string;
  preparation: "avancee" | "partielle" | "faible"; validity: { from: string | null; to: string | null; note: string };
  sources: CandidateSource[]; rules: CandidateRule[]; temporalCheck: string[]; missing: string[]; juristQuestions: string[]; texts: Record<Lang, CandidateText>;
}
export interface CandidateCardsFile { researchedOn: string; notice: string; cards: CandidateCard[] }
export const CANDIDATE_CARDS = cardsFile as unknown as CandidateCardsFile;

const LANGS: Lang[] = ["fr", "nl", "en"];
/** Contrôles de forme d'une fiche candidate : ce qu'elle ne doit jamais prétendre. Liste vide = conforme. */
export function candidateProblems(c: CandidateCard): string[] {
  const out: string[] = [];
  if (c.status !== "a_verifier") out.push("statut différent de « à vérifier »");
  if (!c.juristQuestions.length) out.push("aucune question au juriste");
  if (!c.missing.length) out.push("aucune information manquante déclarée");
  if (c.level === "regional" && !c.territoryNote) out.push("fiche régionale sans précision de territoire");
  for (const s of c.sources) {
    if (s.url && !/^https:\/\//.test(s.url)) out.push(`adresse non sécurisée : ${s.title}`);
    if (s.nature === "secondary" && s.official) out.push(`source secondaire présentée comme officielle : ${s.title}`);
    if (s.access !== "read" && !s.note) out.push(`source non lue sans explication : ${s.title}`);
  }
  const known = new Set(c.sources.map((s) => s.title));
  for (const r of c.rules) {
    for (const s of r.sources) if (!known.has(s)) out.push(`règle appuyée sur une source absente : ${s}`);
    const used = c.sources.filter((s) => r.sources.includes(s.title));
    if (r.confidence === "official_information_read" && !used.some((s) => s.official && s.access === "read")) out.push(`règle dite « lue » sans source officielle lue : ${r.statement}`);
    if (r.confidence === "official_information_seen" && !used.some((s) => s.official && (s.access === "read" || s.access === "seen_in_search"))) out.push(`règle dite « vue » sans source officielle : ${r.statement}`);
    if (r.confidence === "secondary_only" && !used.length) out.push(`règle sans aucune source : ${r.statement}`);
    if (r.kind === "deadline" && !r.deadline && r.confidence !== "unknown") out.push(`délai non structuré : ${r.statement}`);
  }
  for (const l of LANGS) for (const [k, t] of Object.entries(c.texts[l])) if (personalAdvice(t, l).length) out.push(`conseil personnel (${l}, ${k})`);
  return out;
}
export function candidateCoherence(c: CandidateCard): Record<"nl" | "en", CoherenceIssue[]> {
  const t = (l: Lang) => c.texts[l] as unknown as Record<string, string>;
  return { nl: compareTranslation(t("fr"), "fr", t("nl"), "nl"), en: compareTranslation(t("fr"), "fr", t("en"), "en") };
}

const patchOf = (t: CandidateText): VersionPatch => ({
  title: t.title, summary: t.summary, legalIssue: t.legal_issue, rightsObligations: t.rights_obligations,
  sections: { situation: t.situation, rule: t.rule, conditions: t.conditions, exceptions: t.exceptions, procedure: t.procedure, deadlines: t.deadlines,
    documents_needed: t.documents_needed, competent_bodies: t.competent_bodies, ...(t.regional_variants ? { regional_variants: t.regional_variants } : {}) },
});

/** Import en brouillon, au nom d'une personne de l'équipe ; idempotent ; refusé en préproduction et en production. */
export async function importCandidateCards(sql: Sql, opts: { asEmail: string; auditSecret: string; appEnv: string; file?: CandidateCardsFile }) {
  if (opts.appEnv === "production" || opts.appEnv === "preproduction") throw new EditorialError("forbidden", "Import des fiches candidates refusé hors développement et test (décision de la direction requise).");
  const file = opts.file ?? CANDIDATE_CARDS;
  const [user] = await sql<{ id: string }[]>`select id from private.users where lower(email) = lower(${opts.asEmail})`;
  if (!user) throw new EditorialError("not_found", "Personne de l'équipe introuvable (adresse e-mail)");
  const ctx: Ctx = { sql, principal: await loadPrincipal(sql, user.id, new Date()), audit: createAuditor(sql, opts.auditSecret) };
  let created = 0; let skipped = 0;
  for (const c of file.cards) {
    const problems = candidateProblems(c);
    if (problems.length) throw new EditorialError("invalid", `Fiche candidate ${c.slug} refusée : ${problems[0]}`);
    const change = `Fiche candidate (lot 2, ${file.researchedOn}) — à vérifier`;
    const [existing] = await sql<{ id: string }[]>`select c.id from content.legal_contents c join content.countries co on co.id = c.country_id where c.slug = ${c.slug} and co.iso2 = ${c.country}`;
    if (existing && (await sql`select 1 from content.legal_content_versions where content_id = ${existing.id} and change_summary = ${change}`).length) { skipped++; continue; }
    let contentId: string; let frId: string;
    if (existing) {
      contentId = existing.id;
      frId = await createVersion(ctx, { contentId, language: "fr", changeSummary: change });
    } else {
      const [k] = await sql<{ country: string; category: string }[]>`select (select id from content.countries where iso2 = ${c.country}) as country, (select id from content.legal_categories where slug = ${c.category}) as category`;
      const j = await sql<{ id: string }[]>`select id from content.jurisdictions where code in ${sql(c.jurisdictions)}`;
      const r = await createContent(ctx, { countryId: k!.country, categoryId: k!.category, slug: c.slug, jurisdictionIds: j.map((x) => x.id), language: "fr", title: c.texts.fr.title });
      contentId = r.contentId; frId = r.versionId;
    }
    await updateVersion(ctx, frId, { ...patchOf(c.texts.fr), changeSummary: change });
    for (const l of ["nl", "en"] as const) {
      const id = await createVersion(ctx, { contentId, language: l, translationOfId: frId, changeSummary: change });
      await updateVersion(ctx, id, patchOf(c.texts[l]));
    }
    await addNote(ctx, contentId, [
      `Fiche CANDIDATE, à vérifier (préparation : ${c.preparation}). Aucune source officielle n'est encore enregistrée ni vérifiée dans l'atelier.`,
      `Manque : ${c.missing.join(" ; ")}`, `Questions au juriste : ${c.juristQuestions.map((q, i) => `${i + 1}. ${q}`).join(" ")}`,
    ].join("\n\n").slice(0, 4900), frId);
    created++;
  }
  return { created, skipped };
}
