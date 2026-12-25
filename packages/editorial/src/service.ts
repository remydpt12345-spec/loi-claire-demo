import type { Auditor, AuditAction, Principal } from "@loi-claire/auth";
import { asActor, type Sql, type Tx } from "@loi-claire/db";
import type { Permission } from "@loi-claire/db/rbac";
import {
  CITATION_SECTIONS, CITATIONS_EDITABLE, EDITABLE, MANUAL_ALERTS, SOURCE_KINDS, allowedTransitions, canOnContent,
  TRANSITIONS, countriesTouched, permissionFor, type ContentScope, type Status, STATUSES,
} from "./rules.ts";
import { compareTranslation, type CoherenceIssue, type Lang } from "./coherence.ts";

/**
 * Service de l'atelier éditorial. Chaque fonction :
 *   1. vérifie côté serveur, à partir des rôles relus en base (jamais du navigateur), que la personne a le droit
 *      d'agir sur CE pays et CES juridictions ;
 *   2. écrit dans une transaction faite au nom de cette personne (la base revérifie tout et trace l'historique) ;
 *   3. inscrit l'action au journal d'audit, sans aucun texte juridique ni donnée personnelle.
 */
export interface Ctx {
  sql: Sql;
  principal: Principal;
  audit?: Auditor;
}

export type EditorialErrorCode = "forbidden" | "not_found" | "invalid";
export class EditorialError extends Error {
  override name = "EditorialError";
  constructor(public code: EditorialErrorCode, message: string) { super(message); }
}

/**
 * Contraintes de cohérence de la base, traduites en phrases compréhensibles pour l'équipe (le message brut de PostgreSQL,
 * en anglais et technique, n'est jamais montré).
 */
export const CONSTRAINT_MESSAGES: Record<string, string> = {
  knowledge_statements_scope_ck: "Un régime particulier doit préciser à qui il s'applique (au moins 5 caractères).",
  knowledge_statements_abrogation_ck: "La date d'abrogation doit être postérieure à la date d'entrée en vigueur.",
  knowledge_statements_transitional_ck: "Une disposition transitoire doit être expliquée (au moins 5 caractères).",
  knowledge_statements_parent_ck: "Une condition, une exception ou une dérogation doit être rattachée à une règle.",
  knowledge_statements_root_ck: "Une règle ou une définition ne se rattache à aucune autre affirmation.",
  knowledge_flags_resolution_ck: "La résolution d'un signalement doit être expliquée.",
  content_relations_end_ck: "Clore une relation exige une date, la personne qui agit et un motif.",
  orientation_resources_published_ck: "Publication refusée : l'organisme doit d'abord être vérifié par une seconde personne.",
  orientation_resources_suspended_ck: "Une suspension exige un motif.",
  orientation_resources_submitted_ck: "Étape refusée : l'organisme doit d'abord être soumis à vérification.",
  orientation_resources_verified_submitted_ck: "Vérification refusée : l'organisme doit d'abord être soumis.",
};
const RAW_PG = /violates|violation|constraint|relation "|column "|invalid input syntax|null value/i;

/** Messages des règles de la base (en français, sans donnée personnelle) transformés en erreurs métier. */
export function translateDbError(e: unknown): never {
  const err = e as { code?: string; message?: string; constraint_name?: string };
  const known = err?.constraint_name ? CONSTRAINT_MESSAGES[err.constraint_name] : undefined;
  if (known) throw new EditorialError("invalid", known);
  if (err?.code === "23502") throw new EditorialError("invalid", "Un champ obligatoire est vide.");
  if (err?.code === "42501") throw new EditorialError("forbidden", err.message ?? "Action refusée");
  if (err?.code === "23514" || err?.code === "23505" || err?.code === "23P01" || err?.code === "22P02" || err?.code === "23503") {
    const msg = err.code === "23505" && /one_published/.test(err.constraint_name ?? err.message ?? "")
      ? "Une autre version est déjà publiée dans cette langue"
      : err.code === "23505" ? "Cet élément existe déjà"
      : err.code === "22P02" ? "Une valeur saisie n'a pas le bon format (date, nombre ou identifiant)."
      : err.code === "23503" && RAW_PG.test(err.message ?? "") ? "Élément lié introuvable : il a peut-être été retiré entre-temps."
      : !err.message || RAW_PG.test(err.message) ? "Données refusées par un contrôle de cohérence." : err.message;
    throw new EditorialError("invalid", msg);
  }
  throw e;
}

function userId(ctx: Ctx): string {
  if (!ctx.principal.userId) throw new EditorialError("forbidden", "Connexion requise");
  return ctx.principal.userId;
}

async function write<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>, note?: string): Promise<T> {
  try {
    return await asActor(ctx.sql, userId(ctx), fn, note);
  } catch (e) {
    if (e instanceof EditorialError) throw e;
    translateDbError(e);
  }
}

async function audit(ctx: Ctx, action: AuditAction, targetType: string, targetId: string, metadata: Record<string, string | number | boolean | null> = {}) {
  await ctx.audit?.log({ action, actorUserId: ctx.principal.userId, targetType, targetId, metadata });
}

async function deny(ctx: Ctx, permission: Permission, targetType: string, targetId: string): Promise<never> {
  await audit(ctx, "editorial.denied", targetType, targetId, { permission });
  throw new EditorialError("forbidden", `Permission ${permission} requise pour ce pays et ces juridictions`);
}

// ------------------------------------------------------------------ Lecture des périmètres
export async function contentScope(sql: Sql | Tx, contentId: string): Promise<ContentScope & { archived: boolean }> {
  const [c] = await sql<{ country_id: string; jurisdiction_ids: string[]; archived: boolean }[]>`
    select c.country_id, content.content_jurisdiction_ids(c.id) as jurisdiction_ids, c.archived_at is not null as archived
    from content.legal_contents c where c.id = ${contentId}`;
  if (!c) throw new EditorialError("not_found", "Fiche introuvable");
  return { countryId: c.country_id, jurisdictionIds: c.jurisdiction_ids, archived: c.archived };
}

interface VersionRow {
  id: string; content_id: string; status: Status; author_id: string | null; origin: string; language_code: string;
  translation_of_id: string | null; version_no: number; contributor_ids: string[];
}
async function versionFacts(sql: Sql | Tx, versionId: string) {
  const [v] = await sql<VersionRow[]>`
    select id, content_id, status::text as status, author_id, origin, language_code, translation_of_id, version_no,
           private.version_contributors(id) as contributor_ids
    from content.legal_content_versions where id = ${versionId}`;
  if (!v) throw new EditorialError("not_found", "Version introuvable");
  return { v, scope: await contentScope(sql, v.content_id) };
}

/** Lire l'atelier d'une fiche : il faut content.read_unpublished sur son périmètre. */
async function requireRead(ctx: Ctx, contentId: string) {
  const scope = await contentScope(ctx.sql, contentId);
  if (!canOnContent(ctx.principal, "content.read_unpublished", scope)) await deny(ctx, "content.read_unpublished", "content", contentId);
  return scope;
}

async function requireOn(ctx: Ctx, permission: Permission, scope: ContentScope, targetType: string, targetId: string) {
  if (!canOnContent(ctx.principal, permission, scope)) await deny(ctx, permission, targetType, targetId);
}

// ------------------------------------------------------------------ Fiches et versions
export interface NewContentInput {
  countryId: string;
  categoryId: string;
  slug: string;
  subcategory?: string | null;
  priority?: number;
  reviewFrequencyMonths?: number;
  jurisdictionIds: string[];
  territoryIds?: string[];
  language: string;
  title: string;
}

export async function createContent(ctx: Ctx, input: NewContentInput): Promise<{ contentId: string; versionId: string }> {
  if (!/^[a-z0-9][a-z0-9-]{2,100}$/.test(input.slug)) throw new EditorialError("invalid", "Identifiant d'adresse invalide (minuscules, chiffres et tirets)");
  const scope = { countryId: input.countryId, jurisdictionIds: [...input.jurisdictionIds].sort() };
  await requireOn(ctx, "content.create", scope, "country", input.countryId);
  const out = await write(ctx, async (tx) => {
    const [c] = await tx<{ id: string }[]>`
      insert into content.legal_contents (country_id, category_id, slug, subcategory, priority, review_frequency_months, created_by)
      values (${input.countryId}, ${input.categoryId}, ${input.slug}, ${input.subcategory || null}, ${input.priority ?? 3},
              ${input.reviewFrequencyMonths ?? 12}, ${userId(ctx)}) returning id`;
    for (const j of input.jurisdictionIds) {
      await tx`insert into content.legal_content_jurisdictions (content_id, jurisdiction_id) values (${c!.id}, ${j})`;
    }
    for (const t of input.territoryIds ?? []) {
      await tx`insert into content.legal_content_territories (content_id, territory_id) values (${c!.id}, ${t})`;
    }
    const [v] = await tx<{ id: string }[]>`
      insert into content.legal_content_versions (content_id, language_code, version_no, title)
      values (${c!.id}, ${input.language}, 1, ${input.title}) returning id`;
    return { contentId: c!.id, versionId: v!.id };
  });
  await audit(ctx, "editorial.content_created", "content", out.contentId, { language: input.language });
  return out;
}

/**
 * Nouvelle version d'une fiche : pour modifier une version figée (publiée, validée, à réviser, importée), ou pour
 * créer une traduction. Le texte, les citations et les règles structurées de la version de départ sont recopiés ; tout est
 * contrôlé à nouveau dans la nouvelle version.
 */
export async function createVersion(ctx: Ctx, input: { contentId: string; language: string; basedOnId?: string | null; translationOfId?: string | null; changeSummary?: string }): Promise<string> {
  const scope = await contentScope(ctx.sql, input.contentId);
  await requireOn(ctx, "content.create", scope, "content", input.contentId);
  const id = await write(ctx, async (tx) => {
    const from = input.translationOfId ?? input.basedOnId ?? null;
    const [base] = from ? await tx<{ title: string; summary: string; legal_issue: string; sections: unknown; rights_obligations: string; keywords: string[]; valid_from: string | null; valid_to: string | null; content_id: string; translation_of_id: string | null; language_code: string }[]>`
      select title, summary, legal_issue, sections, rights_obligations, keywords, valid_from::text, valid_to::text, content_id, translation_of_id, language_code
      from content.legal_content_versions where id = ${from}` : [];
    if (from && (!base || base.content_id !== input.contentId)) throw new EditorialError("invalid", "Version de départ d'une autre fiche");
    const [{ no }] = await tx<{ no: number }[]>`
      select coalesce(max(version_no), 0) + 1 as no from content.legal_content_versions
      where content_id = ${input.contentId} and language_code = ${input.language}` as unknown as [{ no: number }];
    // Nouvelle version d'une traduction : elle reste liée au même original (sinon le contrôle de cohérence serait contourné).
    const translationOf = input.translationOfId ?? (base && base.language_code === input.language ? base.translation_of_id : null);
    const isTranslation = !!translationOf;
    const [v] = await tx<{ id: string }[]>`
      insert into content.legal_content_versions (content_id, language_code, version_no, title, summary, legal_issue, sections,
        rights_obligations, keywords, valid_from, valid_to, translation_of_id, origin, based_on_id, change_summary)
      values (${input.contentId}, ${input.language}, ${no}, ${base?.title ?? "Nouvelle version à rédiger"}, ${base?.summary ?? ""},
        ${base?.legal_issue ?? ""}, ${JSON.stringify(base?.sections ?? {})}::text::jsonb, ${base?.rights_obligations ?? ""},
        ${base?.keywords ?? []}, ${base?.valid_from ?? null}, ${base?.valid_to ?? null}, ${translationOf},
        ${isTranslation ? "translation" : "editorial"}, ${input.translationOfId ? null : input.basedOnId ?? null}, ${input.changeSummary ?? ""})
      returning id`;
    if (from) {
      // Citations et règles structurées recopiées, y compris pour une traduction : même droit, mêmes sources, mêmes délais.
      // Elles sont toutes contrôlées à nouveau par le relecteur et le validateur de cette version.
      await tx`insert into content.legal_content_version_sources (version_id, source_version_id, section, pinpoint, supporting_excerpt, section_detail)
        select ${v!.id}, source_version_id, section, pinpoint, supporting_excerpt, section_detail
        from content.legal_content_version_sources where version_id = ${from}`;
      if (canOnContent(ctx.principal, "content.edit", scope)) await copyKnowledge(tx, from, v!.id, userId(ctx), input.translationOfId ? "original" : "copy");
    }
    return v!.id;
  });
  await audit(ctx, "editorial.version_created", "version", id, { language: input.language, kind: input.translationOfId ? "translation" : "version" });
  return id;
}

/**
 * Recopie les règles structurées (0013/0015) d'une version vers la nouvelle : affirmations (rattachements compris), leurs
 * sources et leurs délais. La version de départ reste intacte (versions précédentes conservées) ; la nouvelle repart en
 * brouillon et toutes ses règles seront relues et revalidées. L'heure de création suit l'ordre de copie
 * (`clock_timestamp()`, et non l'heure de la transaction, identique pour toutes les lignes) : à position égale,
 * l'ordre d'affichage de la nouvelle version reste celui de l'ancienne.
 */
async function copyKnowledge(tx: Tx, fromVersion: string, toVersion: string, actor: string, mode: "copy" | "original") {
  const rows = await tx<{ id: string; parent_id: string | null; kind: string; section: string; position: number; statement: string; scope_note: string;
    jurisdiction_id: string | null; valid_from: string | null; valid_to: string | null; abrogated_on: string | null; is_transitional: boolean; transitional_note: string; translated_from_id: string | null }[]>`
    select id, parent_id, kind, section, position, statement, scope_note, jurisdiction_id, valid_from::text, valid_to::text, abrogated_on::text,
           is_transitional, transitional_note, translated_from_id
    from content.knowledge_statements where version_id = ${fromVersion} order by (parent_id is not null), position, created_at, id`;
  const map = new Map<string, string>();
  for (const r of rows) {
    const [n] = await tx<{ id: string }[]>`
      insert into content.knowledge_statements (version_id, parent_id, kind, section, position, statement, scope_note, jurisdiction_id, valid_from, valid_to,
                                                abrogated_on, is_transitional, transitional_note, translated_from_id, created_by, created_at)
      values (${toVersion}, ${r.parent_id ? map.get(r.parent_id) ?? null : null}, ${r.kind}, ${r.section}, ${r.position}, ${r.statement}, ${r.scope_note},
              ${r.jurisdiction_id}, ${r.valid_from}, ${r.valid_to}, ${r.abrogated_on}, ${r.is_transitional}, ${r.transitional_note},
              ${mode === "original" ? r.id : r.translated_from_id}, ${actor},
              clock_timestamp())
      returning id`;
    map.set(r.id, n!.id);
  }
  for (const [oldId, newId] of map) {
    await tx`insert into content.knowledge_statement_sources (statement_id, source_version_id, pinpoint, supporting_excerpt)
      select ${newId}, source_version_id, pinpoint, supporting_excerpt from content.knowledge_statement_sources where statement_id = ${oldId}`;
    await tx`insert into content.knowledge_deadlines (statement_id, amount, unit, start_event, consequence, extendable)
      select ${newId}, amount, unit, start_event, consequence, extendable from content.knowledge_deadlines where statement_id = ${oldId}`;
  }
}

export interface VersionPatch {
  title?: string;
  summary?: string;
  legalIssue?: string;
  sections?: Partial<Record<"situation" | "rule" | "conditions" | "exceptions" | "procedure" | "deadlines" | "documents_needed" | "competent_bodies" | "regional_variants", string>>;
  rightsObligations?: string;
  keywords?: string[];
  validFrom?: string | null;
  validTo?: string | null;
  changeSummary?: string;
}

export async function updateVersion(ctx: Ctx, versionId: string, patch: VersionPatch): Promise<void> {
  const { v, scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.edit", scope, "version", versionId);
  if (!EDITABLE.includes(v.status)) throw new EditorialError("invalid", "Version figée : créez une nouvelle version pour modifier le texte");
  const clean = (s: string | undefined) => (s === undefined ? undefined : s.replace(/\r\n/g, "\n").trim());
  const sections = patch.sections
    ? Object.fromEntries(Object.entries(patch.sections).map(([k, s]) => [k, clean(s) ?? ""]).filter(([, s]) => s))
    : undefined;
  await write(ctx, (tx) => tx`
    update content.legal_content_versions set
      title = coalesce(${clean(patch.title) ?? null}, title),
      summary = coalesce(${clean(patch.summary) ?? null}, summary),
      legal_issue = coalesce(${clean(patch.legalIssue) ?? null}, legal_issue),
      sections = coalesce(${sections ? JSON.stringify(sections) : null}::text::jsonb, sections),
      rights_obligations = coalesce(${clean(patch.rightsObligations) ?? null}, rights_obligations),
      keywords = coalesce(${patch.keywords ?? null}::text[], keywords),
      valid_from = ${patch.validFrom === undefined ? tx`valid_from` : patch.validFrom || null},
      valid_to = ${patch.validTo === undefined ? tx`valid_to` : patch.validTo || null},
      change_summary = coalesce(${clean(patch.changeSummary) ?? null}, change_summary)
    where id = ${versionId}`);
  await audit(ctx, "editorial.version_edited", "version", versionId);
}

export interface CitationInput {
  sourceVersionId: string;
  section: (typeof CITATION_SECTIONS)[number];
  pinpoint: string;
  supportingExcerpt: string;
}

export async function addCitation(ctx: Ctx, versionId: string, c: CitationInput): Promise<void> {
  const { v, scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.edit", scope, "version", versionId);
  if (!CITATIONS_EDITABLE.includes(v.status)) throw new EditorialError("invalid", "Sources figées à ce stade : créez une nouvelle version");
  if (!CITATION_SECTIONS.includes(c.section)) throw new EditorialError("invalid", "Section inconnue");
  const excerpt = c.supportingExcerpt.trim();
  if (excerpt.length < 10) throw new EditorialError("invalid", "Recopiez l'extrait exact de la source (10 caractères au moins)");
  // E et « problème juridique » n'ont pas de clé propre dans la table de 0002 : rattachées à « règle » + précision.
  const section = c.section === "rights_obligations" ? "rule" : c.section;
  const detail = c.section === "rights_obligations" ? "rights_obligations" : null;
  await write(ctx, (tx) => tx`
    insert into content.legal_content_version_sources (version_id, source_version_id, section, pinpoint, supporting_excerpt, section_detail)
    values (${versionId}, ${c.sourceVersionId}, ${section}, ${c.pinpoint.trim()}, ${excerpt}, ${detail})`);
}

export async function removeCitation(ctx: Ctx, versionId: string, key: { sourceVersionId: string; section: string; pinpoint: string }): Promise<void> {
  const { v, scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.edit", scope, "version", versionId);
  if (!CITATIONS_EDITABLE.includes(v.status)) throw new EditorialError("invalid", "Sources figées à ce stade");
  await write(ctx, (tx) => tx`
    delete from content.legal_content_version_sources
    where version_id = ${versionId} and source_version_id = ${key.sourceVersionId} and section = ${key.section} and pinpoint = ${key.pinpoint}`);
}

/**
 * Changer le statut. Publier une nouvelle version archive, dans la même transaction, la version publiée
 * précédente de la même langue (l'historique la conserve).
 */
export async function transition(ctx: Ctx, versionId: string, to: Status, note?: string): Promise<void> {
  if (!STATUSES.includes(to)) throw new EditorialError("invalid", "Statut inconnu");
  const { v, scope } = await versionFacts(ctx.sql, versionId);
  const allowed = allowedTransitions(ctx.principal, { ...scope, status: v.status, authorId: v.author_id, origin: v.origin, contributorIds: v.contributor_ids });
  if (!allowed.includes(to)) {
    const permission = permissionFor(v.status, to);
    if (!canOnContent(ctx.principal, permission, scope)) await deny(ctx, permission, "version", versionId);
    const mine = v.author_id === ctx.principal.userId || v.contributor_ids.includes(ctx.principal.userId ?? "");
    throw new EditorialError("invalid", mine && TRANSITIONS[v.status].includes(to)
      ? "Quatre yeux : l'auteur (ou toute personne qui a contribué au texte) ne vérifie, ne valide ni ne publie sa propre version"
      : `Transition impossible : ${v.status} → ${to}`);
  }
  if (to === "validated" && v.translation_of_id) await requireCoherentTranslation(ctx, versionId, v.translation_of_id);
  await write(ctx, async (tx) => {
    if (to === "published") {
      await tx`update content.legal_content_versions set status = 'archived'
               where content_id = ${v.content_id} and language_code = ${v.language_code} and status = 'published' and id <> ${versionId}`;
    }
    await tx`update content.legal_content_versions set status = ${to} where id = ${versionId}`;
  }, note?.slice(0, 2000));
  await audit(ctx, "editorial.status_changed", "version", versionId, { from: v.status, to });
}

/**
 * Traduction : les écarts de sens détectés automatiquement (délai, exception, montant…) empêchent la validation, sauf si
 * le validateur les a justifiés par écrit dans les réserves de sa validation en cours. (La structure, elle, est contrôlée
 * par la base et ne se justifie pas.)
 */
async function requireCoherentTranslation(ctx: Ctx, versionId: string, originalId: string) {
  const blocking = (await translationIssues(ctx.sql, versionId, originalId)).filter((i) => i.severity === "blocking");
  if (!blocking.length) return;
  const [r] = await ctx.sql<{ n: number }[]>`
    select count(*)::int as n from private.editorial_reviews r where r.version_id = ${versionId} and r.kind = 'legal_validation' and r.decision = 'approve'
      and r.reviewer_id = ${userId(ctx)} and length(btrim(r.reservations)) >= 10 and r.fingerprint = content.version_fingerprint(${versionId})`;
  if (r!.n > 0) return;
  const what = [...new Set(blocking.map((i) => `${i.section} (${i.code})`))].slice(0, 6).join(", ");
  throw new EditorialError("invalid", `Traduction : écart de sens possible avec l'original — ${what}. Corriger le texte, ou justifier par écrit dans les réserves de la validation.`);
}

/** Texte d'une version, section par section, prêt à comparer. */
export async function versionTexts(sql: Sql | Tx, versionId: string): Promise<{ language: Lang; texts: Record<string, string> }> {
  const [v] = await sql<{ language_code: Lang; title: string; summary: string; legal_issue: string; sections: Record<string, string>; rights_obligations: string }[]>`
    select language_code, title, summary, legal_issue, sections, rights_obligations from content.legal_content_versions where id = ${versionId}`;
  if (!v) throw new EditorialError("not_found", "Version introuvable");
  return { language: v.language_code, texts: { title: v.title, summary: v.summary, legal_issue: v.legal_issue, ...v.sections, rights_obligations: v.rights_obligations } };
}
export async function translationIssues(sql: Sql | Tx, versionId: string, originalId: string): Promise<CoherenceIssue[]> {
  const [o, t] = [await versionTexts(sql, originalId), await versionTexts(sql, versionId)];
  const supported = (l: string) => l === "fr" || l === "nl" || l === "en";
  if (!supported(o.language) || !supported(t.language)) return [];
  const statements = await sql<{ original: string; translated: string }[]>`
    select o.statement || ' ' || o.scope_note as original, t.statement || ' ' || t.scope_note as translated
    from content.knowledge_statements t join content.knowledge_statements o on o.id = t.translated_from_id
    where t.version_id = ${versionId} and o.version_id = ${originalId} order by o.position, o.created_at`;
  statements.forEach((s, i) => { o.texts[`statement:${i + 1}`] = s.original; t.texts[`statement:${i + 1}`] = s.translated; });
  return compareTranslation(o.texts, o.language, t.texts, t.language);
}

export type ReviewKind = "source_check" | "legal_review" | "legal_validation";
export async function recordReview(ctx: Ctx, versionId: string, r: { kind: ReviewKind; decision: "approve" | "request_changes" | "reject"; checklist?: Record<string, string>; comment?: string; reservations?: string }): Promise<void> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, r.kind === "legal_validation" ? "content.validate" : "content.review", scope, "version", versionId);
  await write(ctx, (tx) => tx`
    insert into private.editorial_reviews (version_id, reviewer_id, kind, decision, checklist, comment, reservations)
    values (${versionId}, ${userId(ctx)}, ${r.kind}, ${r.decision}, ${JSON.stringify(r.checklist ?? {})}::text::jsonb, ${(r.comment ?? "").trim()}, ${(r.reservations ?? "").trim()})`);
  await audit(ctx, "editorial.review_recorded", "version", versionId, { kind: r.kind, decision: r.decision });
}

export async function checkCitation(ctx: Ctx, versionId: string, c: { sourceVersionId: string; section: string; pinpoint: string; verdict: "confirmed" | "not_supported" | "outdated" | "contradiction"; comment?: string }): Promise<void> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  if (!canOnContent(ctx.principal, "content.validate", scope) && !canOnContent(ctx.principal, "content.review", scope)) {
    await deny(ctx, "content.validate", "version", versionId);
  }
  await write(ctx, (tx) => tx`
    insert into private.citation_checks (version_id, source_version_id, section, pinpoint, checked_by, verdict, comment)
    values (${versionId}, ${c.sourceVersionId}, ${c.section}, ${c.pinpoint}, ${userId(ctx)}, ${c.verdict}, ${(c.comment ?? "").trim()})`);
  await audit(ctx, "editorial.citation_checked", "version", versionId, { verdict: c.verdict });
}

export async function addNote(ctx: Ctx, contentId: string, body: string, versionId?: string | null): Promise<void> {
  await requireRead(ctx, contentId);
  const text = body.trim();
  if (text.length < 2) throw new EditorialError("invalid", "Note vide");
  await write(ctx, (tx) => tx`
    insert into private.editorial_notes (content_id, version_id, author_id, body) values (${contentId}, ${versionId ?? null}, ${userId(ctx)}, ${text})`);
  await audit(ctx, "editorial.note_added", "content", contentId);
}

export async function raiseAlert(ctx: Ctx, contentId: string, a: { kind: (typeof MANUAL_ALERTS)[number]; blocking: boolean; details: string; versionId?: string | null; sourceId?: string | null }): Promise<void> {
  const scope = await contentScope(ctx.sql, contentId);
  await requireOn(ctx, "content.flag", scope, "content", contentId);
  if (!MANUAL_ALERTS.includes(a.kind)) throw new EditorialError("invalid", "Type d'alerte non disponible");
  if (a.details.trim().length < 5) throw new EditorialError("invalid", "Décrivez le problème signalé");
  await write(ctx, (tx) => tx`
    insert into private.editorial_alerts (content_id, version_id, source_id, kind, blocking, details, raised_by)
    values (${contentId}, ${a.versionId ?? null}, ${a.sourceId ?? null}, ${a.kind}, ${a.blocking}, ${a.details.trim()}, ${userId(ctx)})`);
  await audit(ctx, "editorial.alert_raised", "content", contentId, { kind: a.kind });
}

export async function resolveAlert(ctx: Ctx, alertId: string, resolution: string): Promise<void> {
  const [a] = await ctx.sql<{ content_id: string }[]>`select content_id from private.editorial_alerts where id = ${alertId}`;
  if (!a) throw new EditorialError("not_found", "Alerte introuvable");
  const scope = await contentScope(ctx.sql, a.content_id);
  if (!canOnContent(ctx.principal, "content.review", scope) && !canOnContent(ctx.principal, "content.validate", scope)) {
    await deny(ctx, "content.review", "alert", alertId);
  }
  await write(ctx, (tx) => tx`
    update private.editorial_alerts set resolved_at = now(), resolved_by = ${userId(ctx)}, resolution = ${resolution.trim()}
    where id = ${alertId}`);
  await audit(ctx, "editorial.alert_resolved", "alert", alertId);
}

/** Contrôle automatique : SIGNALE (alertes), ne déclasse jamais une fiche. */
export async function refreshAlerts(sql: Sql): Promise<number> {
  const [r] = await sql<{ n: number }[]>`select private.refresh_editorial_alerts() + private.refresh_amendment_alerts() as n`;
  return r!.n;
}

// ------------------------------------------------------------------ Registre des sources
export interface NewSourceInput {
  countryId: string;
  jurisdictionId?: string | null;
  kind: (typeof SOURCE_KINDS)[number];
  title: string;
  reference?: string;
  publisher: string;
  url: string;
  languageCode: string;
  accessNote?: string;
}

function sourceScope(countryId: string, jurisdictionId: string | null | undefined): ContentScope {
  return { countryId, jurisdictionIds: jurisdictionId ? [jurisdictionId] : [] };
}

export async function createSource(ctx: Ctx, s: NewSourceInput): Promise<string> {
  await requireOn(ctx, "sources.manage", sourceScope(s.countryId, s.jurisdictionId), "country", s.countryId);
  if (!SOURCE_KINDS.includes(s.kind)) throw new EditorialError("invalid", "Type de source inconnu");
  if (!/^https:\/\/[^\s]+$/.test(s.url)) throw new EditorialError("invalid", "Adresse officielle en https:// requise");
  const id = await write(ctx, async (tx) => (await tx<{ id: string }[]>`
    insert into content.legal_sources (country_id, jurisdiction_id, kind, title, reference, publisher, url, language_code, access_note, created_by)
    values (${s.countryId}, ${s.jurisdictionId ?? null}, ${s.kind}, ${s.title.trim()}, ${s.reference?.trim() || null}, ${s.publisher.trim()},
            ${s.url.trim()}, ${s.languageCode}, ${(s.accessNote ?? "").trim()}, ${userId(ctx)}) returning id`)[0]!.id);
  await audit(ctx, "editorial.source_created", "source", id, { kind: s.kind });
  return id;
}

async function sourceFacts(sql: Sql, sourceId: string) {
  const [s] = await sql<{ country_id: string; jurisdiction_id: string | null }[]>`select country_id, jurisdiction_id from content.legal_sources where id = ${sourceId}`;
  if (!s) throw new EditorialError("not_found", "Source introuvable");
  return sourceScope(s.country_id, s.jurisdiction_id);
}

/**
 * Nouvelle version d'une source (texte modifié, nouvelle consolidation). L'ancienne n'est jamais écrasée : on
 * ferme seulement sa période de vigueur si elle était ouverte. Saisie manuelle depuis la source officielle :
 * aucune récupération automatique (pas de contournement des sites officiels).
 */
export async function addSourceVersion(ctx: Ctx, sourceId: string, v: { versionLabel: string; inForceFrom: string; inForceTo?: string | null; publishedOn?: string | null; excerpt: string; closePrevious?: boolean }): Promise<string> {
  await requireOn(ctx, "sources.manage", await sourceFacts(ctx.sql, sourceId), "source", sourceId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.inForceFrom)) throw new EditorialError("invalid", "Date d'entrée en vigueur requise (telle qu'indiquée par la source officielle)");
  const id = await write(ctx, async (tx) => {
    if (v.closePrevious) {
      await tx`update content.legal_source_versions set in_force_to = ${v.inForceFrom}
               where source_id = ${sourceId} and in_force_to is null and in_force_from < ${v.inForceFrom}`;
    }
    const excerpt = v.excerpt.trim();
    const [r] = await tx<{ id: string }[]>`
      insert into content.legal_source_versions (source_id, version_label, in_force_from, in_force_to, published_on, excerpt, content_sha256, retrieved_at)
      values (${sourceId}, ${v.versionLabel.trim()}, ${v.inForceFrom}, ${v.inForceTo || null}, ${v.publishedOn || null}, ${excerpt || null},
              ${excerpt ? tx`encode(sha256(convert_to(${excerpt}, 'UTF8')), 'hex')` : null}, now()) returning id`;
    return r!.id;
  });
  await audit(ctx, "editorial.source_version_created", "source", sourceId);
  return id;
}

export async function verifySourceVersion(ctx: Ctx, sourceVersionId: string, status: "verified" | "disputed", note: string): Promise<void> {
  const [sv] = await ctx.sql<{ source_id: string }[]>`select source_id from content.legal_source_versions where id = ${sourceVersionId}`;
  if (!sv) throw new EditorialError("not_found", "Version de source introuvable");
  const scope = await sourceFacts(ctx.sql, sv.source_id);
  if (!canOnContent(ctx.principal, "content.review", scope) && !canOnContent(ctx.principal, "content.validate", scope)) {
    await deny(ctx, "content.review", "source_version", sourceVersionId);
  }
  await write(ctx, async (tx) => {
    await tx`update content.legal_source_versions set verification_status = ${status}, verification_note = ${note.trim()} where id = ${sourceVersionId}`;
    await tx`update content.legal_sources set last_checked_at = now(), last_checked_by = ${userId(ctx)},
             verification_status = case when ${status} = 'verified' then 'verified' else 'to_recheck' end where id = ${sv.source_id}`;
  });
  await audit(ctx, "editorial.source_verified", "source_version", sourceVersionId, { status });
}

export async function setSourceStatus(ctx: Ctx, sourceId: string, status: "active" | "broken_link" | "repealed" | "superseded"): Promise<void> {
  await requireOn(ctx, "sources.manage", await sourceFacts(ctx.sql, sourceId), "source", sourceId);
  await write(ctx, (tx) => tx`update content.legal_sources set status = ${status},
    verification_status = case when ${status} = 'broken_link' then 'unreachable' else verification_status end where id = ${sourceId}`);
  await audit(ctx, "editorial.source_status_changed", "source", sourceId, { status });
}

export { countriesTouched };

/** Outils partagés avec les autres modules du paquet (réseau, affectations) : pas une API publique. */
export const _internal = { write, audit, userId, deny, versionFacts, requireOn };
