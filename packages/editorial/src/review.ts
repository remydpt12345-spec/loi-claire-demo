import { canOnContent, countriesTouched, type Status } from "./rules.ts";
import { EditorialError, _internal, contentScope, translationIssues, versionTexts, type Ctx } from "./service.ts";
import { diffText, type CoherenceIssue, type DiffPart } from "./coherence.ts";

/**
 * Poste de travail du juriste (migration 0018) : observations suivies, dossier de validation, comparaison de versions,
 * suspension d'une fiche, fiches à revoir, exigences décidées par la direction.
 */
const { write, audit, deny, userId, versionFacts, requireOn } = _internal;
const iso = (v: Date | string | null): string | null => (v == null ? null : new Date(v).toISOString());
const text = (v: string | undefined, min: number, max: number, what: string) => {
  const t = (v ?? "").replace(/\r\n/g, "\n").trim();
  if (t.length < min || t.length > max) throw new EditorialError("invalid", `${what} : ${min} à ${max} caractères`);
  return t;
};
const MEMBER = "Membre de l'équipe";

// ------------------------------------------------------------------ Observations
export const OBSERVATION_SECTIONS = ["title", "summary", "legal_issue", "situation", "rule", "conditions", "exceptions", "rights_obligations", "procedure",
  "deadlines", "documents_needed", "competent_bodies", "regional_variants", "sources", "translation"] as const;
export const SEVERITIES = ["blocking", "major", "minor"] as const;
export interface Observation {
  id: string; section: (typeof OBSERVATION_SECTIONS)[number]; severity: (typeof SEVERITIES)[number]; body: string; suggestion: string; statement: string | null;
  raisedBy: string; raisedAt: string; responseKind: "corrected" | "declined" | null; response: string | null; respondedBy: string | null; respondedAt: string | null;
  resolvedBy: string | null; resolvedAt: string | null; resolution: string | null;
}
const isJurist = (ctx: Ctx, scope: Parameters<typeof canOnContent>[2]) => canOnContent(ctx.principal, "content.review", scope) || canOnContent(ctx.principal, "content.validate", scope);

export async function addObservation(ctx: Ctx, versionId: string, o: { section: string; severity: string; body: string; suggestion?: string; statementId?: string | null }): Promise<string> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  if (!isJurist(ctx, scope)) await deny(ctx, "content.review", "version", versionId);
  if (!(OBSERVATION_SECTIONS as readonly string[]).includes(o.section)) throw new EditorialError("invalid", "Section inconnue");
  if (!(SEVERITIES as readonly string[]).includes(o.severity)) throw new EditorialError("invalid", "Gravité inconnue");
  const id = await write(ctx, async (tx) => (await tx<{ id: string }[]>`
    insert into private.editorial_observations (version_id, statement_id, section, severity, body, suggestion, raised_by)
    values (${versionId}, ${o.statementId || null}, ${o.section}, ${o.severity}, ${text(o.body, 5, 5000, "Observation")}, ${text(o.suggestion, 0, 5000, "Correction proposée")}, ${userId(ctx)}) returning id`)[0]!.id);
  await audit(ctx, "editorial.observation_raised", "version", versionId, { kind: o.severity });
  return id;
}

async function observationVersion(ctx: Ctx, id: string) {
  const [o] = await ctx.sql<{ version_id: string }[]>`select version_id from private.editorial_observations where id = ${id}`;
  if (!o) throw new EditorialError("not_found", "Observation introuvable");
  return { versionId: o.version_id, ...(await versionFacts(ctx.sql, o.version_id)) };
}

/** Réponse de la rédaction : corrigé, ou refusé avec le motif. Seul un juriste clôt ensuite l'observation. */
export async function answerObservation(ctx: Ctx, id: string, kind: "corrected" | "declined", response: string): Promise<void> {
  const { versionId, scope } = await observationVersion(ctx, id);
  await requireOn(ctx, "content.edit", scope, "version", versionId);
  if (kind !== "corrected" && kind !== "declined") throw new EditorialError("invalid", "Réponse inconnue");
  await write(ctx, (tx) => tx`update private.editorial_observations set response_kind = ${kind}, response = ${text(response, 5, 5000, "Réponse")}, responded_by = ${userId(ctx)}, responded_at = now() where id = ${id}`);
  await audit(ctx, "editorial.observation_answered", "version", versionId, { kind });
}

export async function resolveObservation(ctx: Ctx, id: string, resolution: string): Promise<void> {
  const { versionId, scope } = await observationVersion(ctx, id);
  if (!isJurist(ctx, scope)) await deny(ctx, "content.review", "version", versionId);
  await write(ctx, (tx) => tx`update private.editorial_observations set resolution = ${text(resolution, 5, 5000, "Conclusion")}, resolved_by = ${userId(ctx)}, resolved_at = now() where id = ${id}`);
  await audit(ctx, "editorial.observation_resolved", "version", versionId);
}

export async function versionObservations(ctx: Ctx, versionId: string): Promise<Observation[]> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.read_unpublished", scope, "version", versionId);
  const rows = await ctx.sql<{ id: string; section: Observation["section"]; severity: Observation["severity"]; body: string; suggestion: string; statement: string | null; raised_by: string | null;
    raised_at: Date; response_kind: Observation["responseKind"]; response: string | null; responded_by: string | null; responded_at: Date | null; resolved_by: string | null; resolved_at: Date | null; resolution: string | null }[]>`
    select o.id, o.section, o.severity, o.body, o.suggestion, s.statement, nullif(a.name, '') as raised_by, o.raised_at, o.response_kind, o.response,
           nullif(b.name, '') as responded_by, o.responded_at, nullif(c.name, '') as resolved_by, o.resolved_at, o.resolution
    from private.editorial_observations o left join content.knowledge_statements s on s.id = o.statement_id
    left join private.users a on a.id = o.raised_by left join private.users b on b.id = o.responded_by left join private.users c on c.id = o.resolved_by
    where o.version_id = ${versionId}
    order by o.resolved_at is not null, array_position(array['blocking', 'major', 'minor'], o.severity), o.raised_at`;
  return rows.map((r) => ({
    id: r.id, section: r.section, severity: r.severity, body: r.body, suggestion: r.suggestion, statement: r.statement, raisedBy: r.raised_by ?? MEMBER, raisedAt: iso(r.raised_at)!,
    responseKind: r.response_kind, response: r.response, respondedBy: r.response ? r.responded_by ?? MEMBER : null, respondedAt: iso(r.responded_at),
    resolvedBy: r.resolved_at ? r.resolved_by ?? MEMBER : null, resolvedAt: iso(r.resolved_at), resolution: r.resolution,
  }));
}

// ------------------------------------------------------------------ Dossier de validation
export interface ValidationRecord {
  id: string; kind: string; decision: "approve" | "request_changes" | "reject"; at: string; reservations: string; comment: string; fingerprint: string; current: boolean;
  firstName: string | null; lastName: string | null; profession: string | null; registerReference: string | null; verification: string | null; verifiedUntil: string | null;
  languages: string[]; versionNo: number | null; language: string | null;
  sources: { source: string; official: boolean; url: string; version: string; inForceFrom: string; inForceTo: string | null; pinpoint: string }[];
  observations: { severity: string; section: string; body: string; response: string | null; resolution: string | null }[];
}

/** Qui a relu ou validé quoi, à quel titre, quand, sur quel texte exact : tel que figé au moment de l'acte. */
export async function validationRecords(ctx: Ctx, versionId: string): Promise<ValidationRecord[]> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  await requireOn(ctx, "content.read_unpublished", scope, "version", versionId);
  const rows = await ctx.sql<{ id: string; kind: string; decision: ValidationRecord["decision"]; created_at: Date; reservations: string; comment: string; fingerprint: string; current: boolean; snap: Snapshot | null }[]>`
    select r.id, r.kind, r.decision, r.created_at, r.reservations, r.comment, r.fingerprint, r.fingerprint = content.version_fingerprint(r.version_id) as current, r.reviewer_snapshot as snap
    from private.editorial_reviews r where r.version_id = ${versionId} and r.kind in ('legal_review', 'legal_validation') order by r.created_at desc`;
  return rows.map((r) => ({
    id: r.id, kind: r.kind, decision: r.decision, at: iso(r.created_at)!, reservations: r.reservations, comment: r.comment, fingerprint: r.fingerprint, current: r.current,
    firstName: r.snap?.identity?.first_name ?? null, lastName: r.snap?.identity?.last_name ?? null, profession: r.snap?.profile?.profession ?? null,
    registerReference: r.snap?.identity?.register_reference || null, verification: r.snap?.profile?.verification_status ?? null,
    verifiedUntil: r.snap?.profile?.verification_expires_on ?? null, languages: r.snap?.identity?.work_languages ?? [],
    versionNo: r.snap?.version?.no ?? null, language: r.snap?.version?.language ?? null,
    sources: (r.snap?.citations ?? []).map((c) => ({ source: c.source, official: c.official, url: c.url, version: c.version, inForceFrom: c.in_force_from, inForceTo: c.in_force_to, pinpoint: c.pinpoint })),
    observations: (r.snap?.observations ?? []).map((o) => ({ severity: o.severity, section: o.section, body: o.body, response: o.response, resolution: o.resolution })),
  }));
}
interface Snapshot {
  identity?: { first_name: string; last_name: string; register_reference: string; work_languages: string[] } | null;
  profile?: { profession: string; verification_status: string; verification_expires_on: string | null } | null;
  version?: { no: number; language: string } | null;
  citations?: { source: string; official: boolean; url: string; version: string; in_force_from: string; in_force_to: string | null; pinpoint: string }[];
  observations?: { severity: string; section: string; body: string; response: string | null; resolution: string | null }[];
}

// ------------------------------------------------------------------ Comparaison de versions
export interface VersionComparison {
  mode: "versions" | "translation";
  base: { id: string; versionNo: number; language: string; title: string }; other: { id: string; versionNo: number; language: string; title: string };
  sections: { section: string; before: string; after: string; changed: boolean; parts: DiffPart[] }[];
  statements: { added: string[]; removed: string[] };
  citations: { added: string[]; removed: string[] };
  issues: CoherenceIssue[]; gaps: { code: string; detail: string }[];
}

/** Compare deux versions de la même fiche : mot à mot dans la même langue, côte à côte avec contrôle de sens sinon. */
export async function compareVersions(ctx: Ctx, baseId: string, otherId: string): Promise<VersionComparison> {
  const [a, b] = [await versionFacts(ctx.sql, baseId), await versionFacts(ctx.sql, otherId)];
  if (a.v.content_id !== b.v.content_id) throw new EditorialError("invalid", "Ces versions n'appartiennent pas à la même fiche");
  await requireOn(ctx, "content.read_unpublished", a.scope, "version", baseId);
  const [ta, tb] = [await versionTexts(ctx.sql, baseId), await versionTexts(ctx.sql, otherId)];
  const mode = ta.language === tb.language ? "versions" as const : "translation" as const;
  const keys = [...new Set(["title", "summary", "legal_issue", "situation", "rule", "conditions", "exceptions", "rights_obligations", "procedure", "deadlines", "documents_needed",
    "competent_bodies", "regional_variants", ...Object.keys(ta.texts), ...Object.keys(tb.texts)])].filter((k) => ta.texts[k] || tb.texts[k]);
  const facts = async (id: string) => ({
    st: (await ctx.sql<{ t: string }[]>`
      select s.kind || ' · ' || s.statement || coalesce(' [' || d.amount || ' ' || d.unit || ']', '') || coalesce(' [≥ ' || s.valid_from || ']', '') || coalesce(' [< ' || s.valid_to || ']', '') as t
      from content.knowledge_statements s left join content.knowledge_deadlines d on d.statement_id = s.id where s.version_id = ${id} order by s.position, s.created_at`).map((r) => r.t),
    ci: (await ctx.sql<{ t: string }[]>`
      select distinct s.title || ' · ' || vs.pinpoint || ' · ' || sv.version_label as t from content.legal_content_version_sources vs
      join content.legal_source_versions sv on sv.id = vs.source_version_id join content.legal_sources s on s.id = sv.source_id where vs.version_id = ${id} order by 1`).map((r) => r.t),
  });
  const [fa, fb] = [await facts(baseId), await facts(otherId)];
  const minus = (x: string[], y: string[]) => x.filter((i) => !y.includes(i));
  const linked = b.v.translation_of_id === baseId;
  return {
    mode,
    base: { id: baseId, versionNo: a.v.version_no, language: ta.language, title: ta.texts.title! }, other: { id: otherId, versionNo: b.v.version_no, language: tb.language, title: tb.texts.title! },
    sections: keys.map((section) => {
      const before = ta.texts[section] ?? ""; const after = tb.texts[section] ?? "";
      return { section, before, after, changed: before !== after, parts: mode === "versions" && before !== after ? diffText(before, after) : [] };
    }),
    statements: mode === "versions" ? { added: minus(fb.st, fa.st), removed: minus(fa.st, fb.st) } : { added: [], removed: [] },
    citations: { added: minus(fb.ci, fa.ci), removed: minus(fa.ci, fb.ci) },
    issues: mode === "translation" ? await translationIssues(ctx.sql, otherId, baseId) : [],
    gaps: linked ? [...await ctx.sql<{ code: string; detail: string }[]>`select code, detail from content.translation_gaps(${otherId})`] : [],
  };
}

// ------------------------------------------------------------------ Suspension
export interface SuspensionState { suspended: boolean; history: { action: "suspend" | "lift"; reason: string; at: string; actorName: string }[]; canSuspend: boolean; canLift: boolean }

/** Suspendre : la fiche disparaît immédiatement du site public et de Lawgan. Réversible, motivée, tracée. */
export async function suspendContent(ctx: Ctx, contentId: string, reason: string): Promise<void> {
  await requireOn(ctx, "content.flag", await contentScope(ctx.sql, contentId), "content", contentId);
  await write(ctx, (tx) => tx`insert into content.content_suspensions (content_id, action, reason, actor_id) values (${contentId}, 'suspend', ${text(reason, 5, 2000, "Motif")}, ${userId(ctx)})`);
  await audit(ctx, "editorial.content_suspended", "content", contentId);
}
/** Lever la suspension : réservé à un validateur qui n'a pas rédigé la fiche. */
export async function liftSuspension(ctx: Ctx, contentId: string, reason: string): Promise<void> {
  await requireOn(ctx, "content.validate", await contentScope(ctx.sql, contentId), "content", contentId);
  await write(ctx, (tx) => tx`insert into content.content_suspensions (content_id, action, reason, actor_id) values (${contentId}, 'lift', ${text(reason, 5, 2000, "Motif")}, ${userId(ctx)})`);
  await audit(ctx, "editorial.suspension_lifted", "content", contentId);
}
export async function contentSuspension(ctx: Ctx, contentId: string): Promise<SuspensionState> {
  const scope = await contentScope(ctx.sql, contentId);
  await requireOn(ctx, "content.read_unpublished", scope, "content", contentId);
  const rows = await ctx.sql<{ action: "suspend" | "lift"; reason: string; created_at: Date; name: string | null }[]>`
    select s.action, s.reason, s.created_at, nullif(u.name, '') as name from content.content_suspensions s left join private.users u on u.id = s.actor_id
    where s.content_id = ${contentId} order by s.created_at desc, s.id desc`;
  const suspended = rows[0]?.action === "suspend";
  return {
    suspended, history: rows.map((r) => ({ action: r.action, reason: r.reason, at: iso(r.created_at)!, actorName: r.name ?? MEMBER })),
    canSuspend: !suspended && canOnContent(ctx.principal, "content.flag", scope), canLift: suspended && canOnContent(ctx.principal, "content.validate", scope),
  };
}

// ------------------------------------------------------------------ Fiches à revoir
export const REVISION_REASONS = ["suspended", "blocking_alert", "amendment", "review_overdue", "observation", "original_superseded", "open_alert", "review_due"] as const;
export type RevisionReason = (typeof REVISION_REASONS)[number];
export interface CardToReview { contentId: string; versionId: string; title: string; slug: string; country: string; category: string; language: string; status: Status; reviewDueAt: string | null; reasons: RevisionReason[] }

/** Toutes les versions vivantes qui demandent une décision, avec la raison. Les plus graves d'abord. */
export async function cardsToReview(ctx: Ctx, f: { reason?: string; country?: string; language?: string; category?: string; q?: string } = {}): Promise<CardToReview[]> {
  const touched = countriesTouched(ctx.principal, "content.read_unpublished");
  if (touched !== "all" && !touched.length) return [];
  const rows = await ctx.sql<{ content_id: string; version_id: string; title: string; slug: string; iso2: string; category: string; language_code: string; status: Status; review_due_at: string | null;
    country_id: string; jurisdiction_ids: string[]; reasons: RevisionReason[] }[]>`
    select v.content_id, v.id as version_id, v.title, c.slug, co.iso2, cat.slug as category, v.language_code, v.status::text as status, v.review_due_at::text,
           c.country_id, content.content_jurisdiction_ids(c.id) as jurisdiction_ids,
           -- array_remove : le pilote rend un NULL de tableau comme le texte « NULL », qui passerait pour une raison.
           array_remove(array[
             case when v.status::text = 'published' and content.content_suspended(c.id) then 'suspended' end,
             case when exists (select 1 from private.editorial_alerts a where a.content_id = c.id and a.resolved_at is null and a.blocking and (a.version_id is null or a.version_id = v.id)) then 'blocking_alert' end,
             case when exists (select 1 from private.v_amendment_impacts i where i.version_id = v.id and i.outcome is distinct from 'no_impact') then 'amendment' end,
             case when v.status::text = 'published' and v.review_due_at < current_date then 'review_overdue' end,
             case when exists (select 1 from private.editorial_observations o where o.version_id = v.id and o.resolved_at is null) then 'observation' end,
             case when v.translation_of_id is not null and exists (select 1 from content.legal_content_versions o join content.legal_content_versions n
                    on n.content_id = o.content_id and n.language_code = o.language_code and n.version_no > o.version_no and n.status::text = 'published'
                  where o.id = v.translation_of_id) then 'original_superseded' end,
             case when exists (select 1 from private.editorial_alerts a where a.content_id = c.id and a.resolved_at is null and not a.blocking and (a.version_id is null or a.version_id = v.id)) then 'open_alert' end,
             case when v.status::text = 'published' and v.review_due_at between current_date and current_date + 30 then 'review_due' end
           ], null) as reasons
    from content.legal_content_versions v join content.legal_contents c on c.id = v.content_id join content.countries co on co.id = c.country_id
    join content.legal_categories cat on cat.id = c.category_id
    where c.archived_at is null and v.status::text in ('source_check', 'in_review', 'changes_requested', 'validated', 'published')
      and ${touched === "all" ? ctx.sql`true` : ctx.sql`c.country_id in ${ctx.sql(touched)}`}`;
  const q = (f.q ?? "").trim().toLocaleLowerCase("fr");
  return rows
    .filter((r) => canOnContent(ctx.principal, "content.read_unpublished", { countryId: r.country_id, jurisdictionIds: r.jurisdiction_ids }))
    .map((r) => ({ contentId: r.content_id, versionId: r.version_id, title: r.title, slug: r.slug, country: r.iso2, category: r.category, language: r.language_code, status: r.status,
      reviewDueAt: r.review_due_at, reasons: r.reasons }))
    .filter((r) => r.reasons.length > 0 && (!f.reason || (r.reasons as string[]).includes(f.reason)) && (!f.country || r.country === f.country) && (!f.language || r.language === f.language)
      && (!f.category || r.category === f.category) && (!q || `${r.title} ${r.slug}`.toLocaleLowerCase("fr").includes(q)))
    .sort((a, b) => REVISION_REASONS.indexOf(a.reasons[0]!) - REVISION_REASONS.indexOf(b.reasons[0]!) || a.title.localeCompare(b.title, "fr"));
}

// ------------------------------------------------------------------ Exigences décidées par la direction
export const POLICY_KEYS = ["distinct_reviewer_validator", "distinct_publisher"] as const;
export type PolicyKey = (typeof POLICY_KEYS)[number];
export async function editorialPolicies(ctx: Ctx): Promise<Record<PolicyKey, boolean>> {
  const [r] = await ctx.sql<Record<PolicyKey, boolean>[]>`select private.policy_enabled('distinct_reviewer_validator') as distinct_reviewer_validator, private.policy_enabled('distinct_publisher') as distinct_publisher`;
  return r!;
}
export async function setEditorialPolicy(ctx: Ctx, key: PolicyKey, enabled: boolean, reason: string): Promise<void> {
  if (countriesTouched(ctx.principal, "countries.activate") !== "all") await deny(ctx, "countries.activate", "editorial_policy", key);
  if (!POLICY_KEYS.includes(key)) throw new EditorialError("invalid", "Exigence inconnue");
  await write(ctx, (tx) => tx`insert into private.editorial_policies (key, enabled, reason, decided_by) values (${key}, ${enabled}, ${text(reason, 5, 2000, "Motif")}, ${userId(ctx)})`);
  await audit(ctx, "editorial.policy_changed", "editorial_policy", key, { status: String(enabled) });
}
