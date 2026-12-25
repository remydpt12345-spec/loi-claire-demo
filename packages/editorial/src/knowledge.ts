import { canOnContent } from "./rules.ts";
import { EditorialError, _internal, contentScope, type Ctx } from "./service.ts";

/**
 * Modèle de connaissances (migration 0013) : affirmations typées d'une version de fiche, leurs sources, leurs délais,
 * et les relations entre fiches. Le service vérifie la permission (content.edit) et la forme ; la base revérifie
 * tout (statut de la version, permission, rattachements, pays, source déjà citée) et tient l'historique.
 */
const { write, versionFacts, requireOn, audit } = _internal;

export const STATEMENT_KINDS = ["rule", "condition", "exception", "derogation", "special_regime", "deadline", "procedure_step", "definition"] as const;
export type StatementKind = (typeof STATEMENT_KINDS)[number];
export const STATEMENT_SECTIONS = ["summary", "situation", "rule", "conditions", "exceptions", "procedure", "deadlines",
  "documents_needed", "competent_bodies", "regional_variants"] as const;
export const DEADLINE_UNITS = ["calendar_day", "working_day", "week", "month", "year"] as const;
export const RELATION_KINDS = ["requires", "see_also", "exception_to", "special_regime_of", "replaces", "procedure_for"] as const;

export interface StatementInput {
  kind: StatementKind; section: (typeof STATEMENT_SECTIONS)[number]; statement: string; parentId?: string | null;
  scopeNote?: string; jurisdictionId?: string | null; validFrom?: string | null; validTo?: string | null; position?: number;
  /** 0015 : date d'abrogation, et disposition transitoire (avec son explication). */
  abrogatedOn?: string | null; isTransitional?: boolean; transitionalNote?: string;
}
export interface StatementSource {
  sourceVersionId: string; pinpoint: string; supportingExcerpt: string;
  /** Repères de la source : titre, version, publication, entrée en vigueur et fin de vigueur, adresse officielle. */
  title: string; versionLabel: string; publishedOn: string | null; inForceFrom: string | null; inForceTo: string | null; url: string;
}
export interface KnowledgeStatement {
  id: string; parentId: string | null; kind: StatementKind; section: string; position: number; statement: string; scopeNote: string;
  jurisdictionId: string | null; validFrom: string | null; validTo: string | null;
  abrogatedOn: string | null; isTransitional: boolean; transitionalNote: string;
  deadline: { amount: number; unit: string; startEvent: string; consequence: string; extendable: boolean } | null;
  sources: StatementSource[];
  children: KnowledgeStatement[];
}

const text = (v: string, min: number, max: number, what: string) => {
  const t = v.trim();
  if (t.length < min || t.length > max) throw new EditorialError("invalid", `${what} : ${min} à ${max} caractères`);
  return t;
};
const day = (v: string | null | undefined) => {
  if (v == null || v === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new EditorialError("invalid", "Date attendue au format AAAA-MM-JJ");
  return v;
};
const isoDay = (v: Date | string | null) => (v == null ? null : typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));

async function statementFacts(ctx: Ctx, statementId: string) {
  const [s] = await ctx.sql<{ version_id: string }[]>`select version_id from content.knowledge_statements where id = ${statementId}`;
  if (!s) throw new EditorialError("not_found", "Affirmation introuvable");
  const f = await versionFacts(ctx.sql, s.version_id);
  await requireOn(ctx, "content.edit", f.scope, "knowledge_statement", statementId);
  return f;
}

export async function addStatement(ctx: Ctx, versionId: string, input: StatementInput): Promise<string> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.edit", scope, "version", versionId);
  if (!STATEMENT_KINDS.includes(input.kind)) throw new EditorialError("invalid", "Type d'affirmation inconnu");
  if (!STATEMENT_SECTIONS.includes(input.section)) throw new EditorialError("invalid", "Section inconnue");
  const statement = text(input.statement, 5, 2000, "Affirmation");
  const scopeNote = (input.scopeNote ?? "").trim();
  if (scopeNote.length > 500) throw new EditorialError("invalid", "Champ d'application : 500 caractères au plus");
  const position = input.position ?? 1;
  if (!Number.isInteger(position) || position < 1 || position > 500) throw new EditorialError("invalid", "Position : 1 à 500");
  const dates = legalDates(input);
  const id = await write(ctx, async (tx) => (await tx<{ id: string }[]>`
    insert into content.knowledge_statements (version_id, parent_id, kind, section, position, statement, scope_note, jurisdiction_id, valid_from, valid_to,
                                              abrogated_on, is_transitional, transitional_note, created_by)
    values (${versionId}, ${input.parentId || null}, ${input.kind}, ${input.section}, ${position}, ${statement}, ${scopeNote},
            ${input.jurisdictionId || null}, ${dates.validFrom}, ${dates.validTo}, ${dates.abrogatedOn}, ${dates.isTransitional}, ${dates.transitionalNote},
            ${ctx.principal.userId}) returning id`)[0]!.id);
  await audit(ctx, "editorial.statement_saved", "knowledge_statement", id, { action: "add", kind: input.kind });
  return id;
}

/** Dates juridiques : entrée en vigueur, fin d'application, abrogation, disposition transitoire (cohérence vérifiée ici ET en base). */
function legalDates(i: { validFrom?: string | null; validTo?: string | null; abrogatedOn?: string | null; isTransitional?: boolean; transitionalNote?: string }) {
  const validFrom = day(i.validFrom); const validTo = day(i.validTo); const abrogatedOn = day(i.abrogatedOn);
  if (validFrom && validTo && validTo <= validFrom) throw new EditorialError("invalid", "La fin d'application doit suivre l'entrée en vigueur");
  if (validFrom && abrogatedOn && abrogatedOn <= validFrom) throw new EditorialError("invalid", "L'abrogation doit suivre l'entrée en vigueur");
  const isTransitional = i.isTransitional === true;
  const transitionalNote = (i.transitionalNote ?? "").trim();
  if (isTransitional && transitionalNote.length < 5) throw new EditorialError("invalid", "Disposition transitoire : expliquer à qui et jusqu'à quand elle s'applique");
  if (transitionalNote.length > 1000) throw new EditorialError("invalid", "Disposition transitoire : 1 000 caractères au plus");
  return { validFrom, validTo, abrogatedOn, isTransitional, transitionalNote: isTransitional ? transitionalNote : "" };
}

export interface StatementPatch {
  statement?: string; scopeNote?: string; position?: number; validFrom?: string | null; validTo?: string | null;
  abrogatedOn?: string | null; isTransitional?: boolean; transitionalNote?: string;
}
export async function updateStatement(ctx: Ctx, statementId: string, patch: StatementPatch): Promise<void> {
  await statementFacts(ctx, statementId);
  const [cur] = await ctx.sql<{ statement: string; scope_note: string; position: number; valid_from: string | null; valid_to: string | null;
    abrogated_on: string | null; is_transitional: boolean; transitional_note: string }[]>`
    select statement, scope_note, position, valid_from::text, valid_to::text, abrogated_on::text, is_transitional, transitional_note
    from content.knowledge_statements where id = ${statementId}`;
  const statement = patch.statement === undefined ? cur!.statement : text(patch.statement, 5, 2000, "Affirmation");
  const scopeNote = patch.scopeNote === undefined ? cur!.scope_note : patch.scopeNote.trim();
  if (scopeNote.length > 500) throw new EditorialError("invalid", "Champ d'application : 500 caractères au plus");
  const position = patch.position ?? cur!.position;
  if (!Number.isInteger(position) || position < 1 || position > 500) throw new EditorialError("invalid", "Position : 1 à 500");
  const pick = <K extends keyof StatementPatch>(k: K, v: StatementPatch[K]) => (patch[k] === undefined ? v : patch[k]);
  const d = legalDates({
    validFrom: pick("validFrom", cur!.valid_from), validTo: pick("validTo", cur!.valid_to), abrogatedOn: pick("abrogatedOn", cur!.abrogated_on),
    isTransitional: pick("isTransitional", cur!.is_transitional), transitionalNote: pick("transitionalNote", cur!.transitional_note),
  });
  await write(ctx, (tx) => tx`update content.knowledge_statements set statement = ${statement}, scope_note = ${scopeNote}, position = ${position},
    valid_from = ${d.validFrom}, valid_to = ${d.validTo}, abrogated_on = ${d.abrogatedOn}, is_transitional = ${d.isTransitional},
    transitional_note = ${d.transitionalNote} where id = ${statementId}`);
  await audit(ctx, "editorial.statement_saved", "knowledge_statement", statementId, { action: "edit" });
}

/** Retirer une affirmation d'un BROUILLON (la base refuse dès la relecture juridique) ; ses sources et son délai partent avec. */
export async function removeStatement(ctx: Ctx, statementId: string): Promise<void> {
  await statementFacts(ctx, statementId);
  await write(ctx, async (tx) => {
    await tx`delete from content.knowledge_deadlines where statement_id = ${statementId}`;
    await tx`delete from content.knowledge_statement_sources where statement_id = ${statementId}`;
    await tx`delete from content.knowledge_statements where id = ${statementId}`;
  });
}

export async function citeStatement(ctx: Ctx, statementId: string, c: { sourceVersionId: string; pinpoint: string; supportingExcerpt: string }): Promise<void> {
  await statementFacts(ctx, statementId);
  const excerpt = text(c.supportingExcerpt, 10, 4000, "Extrait exact de la source");
  await write(ctx, (tx) => tx`insert into content.knowledge_statement_sources (statement_id, source_version_id, pinpoint, supporting_excerpt)
    values (${statementId}, ${c.sourceVersionId}, ${c.pinpoint.trim()}, ${excerpt})`);
}

export async function setDeadline(ctx: Ctx, statementId: string, d: { amount: number; unit: (typeof DEADLINE_UNITS)[number]; startEvent: string; consequence?: string; extendable?: boolean }): Promise<void> {
  await statementFacts(ctx, statementId);
  if (!Number.isInteger(d.amount) || d.amount < 1 || d.amount > 3650) throw new EditorialError("invalid", "Durée : nombre entier de 1 à 3 650");
  if (!DEADLINE_UNITS.includes(d.unit)) throw new EditorialError("invalid", "Unité de délai inconnue");
  const start = text(d.startEvent, 5, 300, "Point de départ");
  const consequence = (d.consequence ?? "").trim();
  await write(ctx, (tx) => tx`
    insert into content.knowledge_deadlines (statement_id, amount, unit, start_event, consequence, extendable)
    values (${statementId}, ${d.amount}, ${d.unit}, ${start}, ${consequence}, ${d.extendable ?? false})
    on conflict (statement_id) do update set amount = excluded.amount, unit = excluded.unit, start_event = excluded.start_event,
      consequence = excluded.consequence, extendable = excluded.extendable`);
}

/** Les affirmations d'une version, en arbre (règle → conditions, exceptions…). Lecture : content.read_unpublished. */
export async function versionKnowledge(ctx: Ctx, versionId: string): Promise<KnowledgeStatement[]> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.read_unpublished", scope, "version", versionId);
  const rows = await ctx.sql<{ id: string; parent_id: string | null; kind: StatementKind; section: string; position: number; statement: string;
    scope_note: string; jurisdiction_id: string | null; valid_from: Date | string | null; valid_to: Date | string | null;
    abrogated_on: Date | string | null; is_transitional: boolean; transitional_note: string; amount: number | null; unit: string | null; start_event: string | null; consequence: string | null; extendable: boolean | null }[]>`
    select s.id, s.parent_id, s.kind, s.section, s.position, s.statement, s.scope_note, s.jurisdiction_id, s.valid_from, s.valid_to,
           s.abrogated_on, s.is_transitional, s.transitional_note, d.amount, d.unit, d.start_event, d.consequence, d.extendable
    from content.knowledge_statements s left join content.knowledge_deadlines d on d.statement_id = s.id
    where s.version_id = ${versionId} order by s.position, s.created_at, s.id`;
  const cites = await ctx.sql<{ statement_id: string; source_version_id: string; pinpoint: string; supporting_excerpt: string; title: string;
    version_label: string; published_on: Date | string | null; in_force_from: Date | string | null; in_force_to: Date | string | null; url: string }[]>`
    select ss.statement_id, ss.source_version_id, ss.pinpoint, ss.supporting_excerpt, src.title, sv.version_label, sv.published_on,
           sv.in_force_from, sv.in_force_to, src.url
    from content.knowledge_statement_sources ss join content.knowledge_statements s on s.id = ss.statement_id
    join content.legal_source_versions sv on sv.id = ss.source_version_id join content.legal_sources src on src.id = sv.source_id
    where s.version_id = ${versionId} order by ss.created_at, ss.pinpoint`;
  const byId = new Map<string, KnowledgeStatement>(rows.map((r) => [r.id, {
    id: r.id, parentId: r.parent_id, kind: r.kind, section: r.section, position: r.position, statement: r.statement, scopeNote: r.scope_note,
    jurisdictionId: r.jurisdiction_id, validFrom: isoDay(r.valid_from), validTo: isoDay(r.valid_to),
    abrogatedOn: isoDay(r.abrogated_on), isTransitional: r.is_transitional, transitionalNote: r.transitional_note,
    deadline: r.amount == null ? null : { amount: r.amount, unit: r.unit!, startEvent: r.start_event!, consequence: r.consequence ?? "", extendable: r.extendable === true },
    sources: [], children: [],
  }]));
  for (const c of cites) byId.get(c.statement_id)?.sources.push({ sourceVersionId: c.source_version_id, pinpoint: c.pinpoint, supportingExcerpt: c.supporting_excerpt,
    title: c.title, versionLabel: c.version_label, publishedOn: isoDay(c.published_on), inForceFrom: isoDay(c.in_force_from), inForceTo: isoDay(c.in_force_to), url: c.url });
  const roots: KnowledgeStatement[] = [];
  for (const s of byId.values()) (s.parentId ? byId.get(s.parentId)?.children : roots)?.push(s);
  return roots;
}

// ------------------------------------------------------------------ Signalements (0015) : information manquante, contradiction…
export const FLAG_KINDS = ["missing_information", "contradiction", "source_doubt", "other"] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];
export interface KnowledgeFlag {
  id: string; statementId: string | null; kind: FlagKind; details: string; blocking: boolean; raisedBy: string | null; raisedAt: string;
  resolvedBy: string | null; resolvedAt: string | null; resolution: string | null;
}

/** Signaler une information manquante ou contradictoire. Bloquant par défaut : empêche validation et publication. */
export async function raiseFlag(ctx: Ctx, versionId: string, f: { statementId?: string | null; kind: FlagKind; details: string; blocking?: boolean }): Promise<string> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  if (!(["content.flag", "content.edit", "content.review"] as const).some((p) => canOnContent(ctx.principal, p, scope))) {
    await requireOn(ctx, "content.flag", scope, "version", versionId);
  }
  if (!FLAG_KINDS.includes(f.kind)) throw new EditorialError("invalid", "Type de signalement inconnu");
  const details = text(f.details, 5, 2000, "Description du problème");
  const id = await write(ctx, async (tx) => (await tx<{ id: string }[]>`
    insert into private.knowledge_flags (version_id, statement_id, kind, details, blocking, raised_by)
    values (${versionId}, ${f.statementId || null}, ${f.kind}, ${details}, ${f.blocking !== false}, ${ctx.principal.userId}) returning id`)[0]!.id);
  await audit(ctx, "editorial.flag_raised", "knowledge_flag", id, { kind: f.kind });
  return id;
}

/** Résoudre un signalement (relecture ou validation), une seule fois, avec l'explication. */
export async function resolveFlag(ctx: Ctx, flagId: string, resolution: string): Promise<void> {
  const [r] = await ctx.sql<{ version_id: string }[]>`select version_id from private.knowledge_flags where id = ${flagId}`;
  if (!r) throw new EditorialError("not_found", "Signalement introuvable");
  const { scope } = await versionFacts(ctx.sql, r.version_id);
  if (!canOnContent(ctx.principal, "content.validate", scope)) await requireOn(ctx, "content.review", scope, "knowledge_flag", flagId);
  const why = text(resolution, 5, 2000, "Résolution");
  await write(ctx, (tx) => tx`update private.knowledge_flags set resolved_at = now(), resolved_by = ${ctx.principal.userId}, resolution = ${why} where id = ${flagId}`);
  await audit(ctx, "editorial.flag_resolved", "knowledge_flag", flagId);
}

export async function versionFlags(ctx: Ctx, versionId: string): Promise<KnowledgeFlag[]> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.read_unpublished", scope, "version", versionId);
  const rows = await ctx.sql<{ id: string; statement_id: string | null; kind: FlagKind; details: string; blocking: boolean; raised_by: string | null;
    raised_at: Date | string; resolved_by: string | null; resolved_at: Date | string | null; resolution: string | null }[]>`
    select f.id, f.statement_id, f.kind, f.details, f.blocking, nullif(a.name, '') as raised_by, f.raised_at,
           nullif(b.name, '') as resolved_by, f.resolved_at, f.resolution
    from private.knowledge_flags f left join private.users a on a.id = f.raised_by left join private.users b on b.id = f.resolved_by
    where f.version_id = ${versionId} order by f.resolved_at nulls first, f.raised_at desc`;
  const iso = (v: Date | string | null) => (v == null ? null : new Date(v).toISOString());
  return rows.map((r) => ({ id: r.id, statementId: r.statement_id, kind: r.kind, details: r.details, blocking: r.blocking, raisedBy: r.raised_by,
    raisedAt: iso(r.raised_at)!, resolvedBy: r.resolved_by, resolvedAt: iso(r.resolved_at), resolution: r.resolution }));
}

// ------------------------------------------------------------------ Relations entre fiches
export async function relateContents(ctx: Ctx, fromContentId: string, toContentId: string, kind: (typeof RELATION_KINDS)[number], note = ""): Promise<string> {
  const scope = await contentScope(ctx.sql, fromContentId);
  await requireOn(ctx, "content.edit", scope, "legal_content", fromContentId);
  await contentScope(ctx.sql, toContentId); // fiche cible existante (le pays est revérifié par la base)
  if (!RELATION_KINDS.includes(kind)) throw new EditorialError("invalid", "Type de relation inconnu");
  const n = note.trim();
  if (n.length > 500) throw new EditorialError("invalid", "Note : 500 caractères au plus");
  return write(ctx, async (tx) => (await tx<{ id: string }[]>`
    insert into content.content_relations (from_content_id, to_content_id, kind, note, created_by)
    values (${fromContentId}, ${toContentId}, ${kind}, ${n}, ${ctx.principal.userId}) returning id`)[0]!.id);
}

/** Clore une relation (jamais la supprimer) : motif obligatoire, une seule fois. */
export async function endRelation(ctx: Ctx, relationId: string, reason: string): Promise<void> {
  const [r] = await ctx.sql<{ from_content_id: string }[]>`select from_content_id from content.content_relations where id = ${relationId}`;
  if (!r) throw new EditorialError("not_found", "Relation introuvable");
  await requireOn(ctx, "content.edit", await contentScope(ctx.sql, r.from_content_id), "content_relation", relationId);
  const why = text(reason, 5, 500, "Motif");
  await write(ctx, (tx) => tx`update content.content_relations set ended_at = now(), ended_by = ${ctx.principal.userId}, end_reason = ${why}
    where id = ${relationId}`);
}

/** Relations d'une fiche (actives et closes), dans les deux sens. Lecture : content.read_unpublished. */
export async function contentRelations(ctx: Ctx, contentId: string): Promise<{ id: string; direction: "out" | "in"; kind: string; otherContentId: string; otherSlug: string; note: string; active: boolean; endReason: string | null }[]> {
  await requireOn(ctx, "content.read_unpublished", await contentScope(ctx.sql, contentId), "legal_content", contentId);
  const rows = await ctx.sql<{ id: string; direction: "out" | "in"; kind: string; other: string; slug: string; note: string; ended_at: unknown; end_reason: string | null }[]>`
    select r.id, case when r.from_content_id = ${contentId} then 'out' else 'in' end as direction, r.kind,
           o.id as other, o.slug, r.note, r.ended_at, r.end_reason
    from content.content_relations r
    join content.legal_contents o on o.id = case when r.from_content_id = ${contentId} then r.to_content_id else r.from_content_id end
    where r.from_content_id = ${contentId} or r.to_content_id = ${contentId}
    order by r.created_at, r.id`;
  return rows.map((r) => ({ id: r.id, direction: r.direction, kind: r.kind, otherContentId: r.other, otherSlug: r.slug, note: r.note, active: r.ended_at == null, endReason: r.end_reason }));
}
