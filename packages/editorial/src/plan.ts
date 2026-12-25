import planBe from "../data/plan/corpus-be.json" with { type: "json" };
import planDemo from "../data/demo/plan-demo.json" with { type: "json" };
import { canOnContent } from "./rules.ts";
import { EditorialError, _internal, type Ctx } from "./service.ts";

/**
 * Tableau de pilotage du corpus d'un pays (lot 5) : le plan versionné dans le dépôt (data/plan/corpus-<pays>.json,
 * relu en revue de code) est croisé avec l'état RÉEL de l'atelier. Rien n'est déduit ni « deviné » : un statut affiché
 * vient de la base, une source « disponible » est une source réellement inscrite au registre.
 * Outil interne : jamais public, jamais transmis à Lawgan.
 */
export interface PlanSubject {
  slug: string; title: string; category: string; origin: "v1" | "proposal"; priority: 1 | 2 | 3; priorityStatus: string;
  jurisdictions: string[]; levels: string[]; languages: string[]; documentedReferences: string[]; sourcesToFind: string[];
  dossier: { legalProblem: string; questions: string[]; jurisdictionNote: string; searchIn: string[]; expertise: string[]; uncertainties: string[] };
}
export interface CorpusPlan { country: string; updatedOn: string; notice: string; subjects: PlanSubject[] }

const PLANS: Record<string, CorpusPlan> = { be: planBe as CorpusPlan };
export function corpusPlan(iso2: string): CorpusPlan | null {
  // Démonstration publique : jamais le vrai plan de travail interne, seulement un plan inventé.
  if (process.env.APP_ENV === "interactive_demo") return iso2.toLowerCase() === "be" ? (planDemo as CorpusPlan) : null;
  return PLANS[iso2.toLowerCase()] ?? null;
}

export type WritingState = "not_started" | "legacy_only" | "in_progress" | "submitted" | "validated" | "published";
export interface PilotRow extends PlanSubject {
  contentId: string | null;
  /** Par langue : statut réel de la version la plus récente (hors archivées), ou null si aucune. */
  languageStatus: Record<string, string | null>;
  writing: WritingState;
  validation: "none" | "in_review" | "validated" | "published";
  legacySources: number;       // liens de l'ancien site (jamais considérés comme vérifiés)
  verifiedSources: number;     // versions de sources vérifiées à quatre yeux, citées par une version de la fiche
  citations: number;           // extraits cités dans la version la plus récente
  openAssignments: number;
  overdueAssignments: number;
  remaining: string[];         // travail restant (codes, traduits par l'interface)
}

const ACTIVE = ["draft", "writing", "source_check", "in_review", "changes_requested", "validated", "published", "to_revalidate"];

export async function pilotTable(ctx: Ctx, iso2: string): Promise<{ plan: CorpusPlan; rows: PilotRow[] }> {
  _internal.userId(ctx);
  const plan = corpusPlan(iso2);
  if (!plan) throw new EditorialError("not_found", "Aucun plan de corpus pour ce pays");
  const [country] = await ctx.sql<{ id: string }[]>`select id from content.countries where iso2 = ${plan.country}`;
  if (!country || !canOnContent(ctx.principal, "content.read_unpublished", { countryId: country.id, jurisdictionIds: [] })) {
    return _internal.deny(ctx, "content.read_unpublished", "country", plan.country);
  }
  const slugs = plan.subjects.map((s) => s.slug);
  const facts = await ctx.sql<{
    slug: string; content_id: string; langs: Record<string, { status: string; origin: string; citations: number }> | null;
    legacy: number; verified: number; open: number; overdue: number;
  }[]>`
    select c.slug, c.id as content_id,
      (select jsonb_object_agg(x.language_code, jsonb_build_object('status', x.status, 'origin', x.origin, 'citations', x.citations))
         from (select distinct on (v.language_code) v.language_code, v.status::text as status, v.origin,
                      (select count(*) from content.legal_content_version_sources s where s.version_id = v.id)::int as citations
                 from content.legal_content_versions v
                where v.content_id = c.id and v.status::text = any(${ACTIVE})
                order by v.language_code, (v.status::text = 'published') desc, v.version_no desc) x) as langs,
      (select count(*) from content.legacy_source_citations l join content.legal_content_versions v on v.id = l.version_id where v.content_id = c.id)::int as legacy,
      (select count(distinct s.source_version_id) from content.legal_content_version_sources s
         join content.legal_content_versions v on v.id = s.version_id
         join content.legal_source_versions sv on sv.id = s.source_version_id
        where v.content_id = c.id and sv.verification_status = 'verified')::int as verified,
      (select count(*) from private.editorial_assignments a where a.content_id = c.id and a.status in ('open', 'in_progress'))::int as open,
      (select count(*) from private.editorial_assignments a where a.content_id = c.id and a.status in ('open', 'in_progress') and a.due_on < current_date)::int as overdue
    from content.legal_contents c
    where c.country_id = ${country.id} and c.slug in ${ctx.sql(slugs)} and c.archived_at is null`;
  const by = new Map(facts.map((f) => [f.slug, f]));

  const rows = plan.subjects.map((s): PilotRow => {
    const f = by.get(s.slug);
    const langs = f?.langs ?? {};
    const languageStatus = Object.fromEntries(s.languages.map((l) => [l, langs[l]?.status ?? null]));
    const statuses = Object.values(langs).map((x) => x.status);
    const fr = langs.fr;
    const writing: WritingState = !f || !statuses.length ? "not_started"
      : statuses.every((x) => x === "to_revalidate") ? "legacy_only"
      : fr?.status === "published" ? "published"
      : fr?.status === "validated" ? "validated"
      : fr && ["source_check", "in_review"].includes(fr.status) ? "submitted" : "in_progress";
    const validation = fr?.status === "published" ? "published" : fr?.status === "validated" ? "validated"
      : fr && ["source_check", "in_review"].includes(fr.status) ? "in_review" : "none";
    const remaining: string[] = [];
    if (!f) remaining.push("create_content");
    if (!f || !(f.verified > 0)) remaining.push("register_official_sources");
    if (writing === "not_started" || writing === "legacy_only" || writing === "in_progress") remaining.push("write_fr");
    if (validation !== "published") remaining.push("validate_fr");
    for (const l of s.languages.filter((l) => l !== "fr")) if (langs[l]?.status !== "published") remaining.push(`translate_${l}`);
    if (writing === "legacy_only") remaining.push("archive_legacy_after_publication");
    return {
      ...s, contentId: f?.content_id ?? null, languageStatus, writing, validation, legacySources: f?.legacy ?? 0, verifiedSources: f?.verified ?? 0,
      citations: fr?.citations ?? 0, openAssignments: f?.open ?? 0, overdueAssignments: f?.overdue ?? 0, remaining,
    };
  });
  rows.sort((a, b) => a.priority - b.priority || Number(a.origin === "proposal") - Number(b.origin === "proposal") || a.title.localeCompare(b.title, "fr"));
  return { plan, rows };
}
