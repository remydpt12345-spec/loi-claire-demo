import type { Sql } from "@loi-claire/db";
import { allowedTransitions, canOnContent, countriesTouched, type Status } from "./rules.ts";
import { EditorialError, type Ctx } from "./service.ts";

/**
 * Lectures de l'atelier. Tout est filtré côté serveur par le périmètre de la personne (pays et juridictions où elle
 * détient content.read_unpublished). Les noms affichés sont ceux des membres de l'équipe (jamais leur e-mail).
 */
const iso = (d: Date | string | null): string | null => (d == null ? null : d instanceof Date ? d.toISOString() : new Date(d).toISOString());
const day = (d: Date | string | null): string | null => (d == null ? null : typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

export interface WorkspaceFilters {
  country?: string;        // iso2
  language?: string;
  category?: string;       // slug
  jurisdiction?: string;   // code
  status?: string;         // statut ou groupe
  q?: string;
  priority?: number;
  alerts?: boolean;
  source?: string;         // identifiant d'une source officielle citée par la version
}

export interface WorkItem {
  versionId: string;
  contentId: string;
  slug: string;
  country: string;
  countryId: string;
  language: string;
  versionNo: number;
  status: Status;
  origin: string;
  title: string;
  category: string;
  subcategory: string | null;
  priority: number;
  jurisdictions: string[];
  jurisdictionIds: string[];
  authorId: string | null;
  authorName: string | null;
  statusSince: string;
  reviewDueAt: string | null;
  hasPublished: boolean;
  openAlerts: number;
  blockingAlerts: number;
  isTranslation: boolean;
  nextActions: Status[];
  /** Sources officielles citées par la version (identifiants) et signalements de règle ouverts (0015). */
  sourceIds: string[];
  openFlags: number;
  /** Fiche suspendue (0018) : publiée dans l'atelier, mais plus montrée au public ni à Lawgan. */
  suspended: boolean;
}

/** Groupes du tableau de bord (un groupe = un ou plusieurs statuts). */
export const STATUS_GROUPS: Record<string, Status[]> = {
  drafts: ["draft", "writing", "changes_requested"],
  sources: ["source_check"],
  review: ["in_review"],
  ready: ["validated"],
  published: ["published"],
  revise: ["to_revalidate"],
  archived: ["archived"],
};

async function loadItems(ctx: Ctx): Promise<WorkItem[]> {
  const countries = countriesTouched(ctx.principal, "content.read_unpublished");
  if (countries !== "all" && countries.length === 0) return [];
  const rows = await ctx.sql<{
    id: string; content_id: string; slug: string; iso2: string; country_id: string; language_code: string; version_no: number;
    status: Status; origin: string; title: string; category: string; subcategory: string | null; priority: number;
    jurisdictions: string[]; jurisdiction_ids: string[]; author_id: string | null; author_name: string | null;
    status_changed_at: Date; review_due_at: string | null; has_published: boolean; open_alerts: number; blocking_alerts: number;
    translation_of_id: string | null; source_ids: string[]; open_flags: number; contributor_ids: string[]; suspended: boolean;
  }[]>`
    select * from (
      select distinct on (v.content_id, v.language_code)
        v.id, v.content_id, c.slug, co.iso2, c.country_id, v.language_code, v.version_no, v.status::text as status, v.origin, v.title,
        cat.slug as category, c.subcategory, c.priority,
        (select coalesce(array_agg(j.code order by j.code), '{}') from content.legal_content_jurisdictions lj
           join content.jurisdictions j on j.id = lj.jurisdiction_id where lj.content_id = c.id) as jurisdictions,
        content.content_jurisdiction_ids(c.id) as jurisdiction_ids,
        v.author_id, nullif(u.name, '') as author_name, v.status_changed_at, v.review_due_at::text, v.translation_of_id,
        exists (select 1 from content.legal_content_versions p where p.content_id = v.content_id
                and p.language_code = v.language_code and p.status = 'published') as has_published,
        (select count(*)::int from private.editorial_alerts a where a.content_id = c.id and a.resolved_at is null
           and (a.version_id is null or a.version_id = v.id)) as open_alerts,
        (select count(*)::int from private.editorial_alerts a where a.content_id = c.id and a.resolved_at is null and a.blocking
           and (a.version_id is null or a.version_id = v.id)) as blocking_alerts,
        (select coalesce(array_agg(distinct sv.source_id::text), '{}') from content.legal_content_version_sources vs
           join content.legal_source_versions sv on sv.id = vs.source_version_id where vs.version_id = v.id) as source_ids,
        (select count(*)::int from private.knowledge_flags f where f.version_id = v.id and f.resolved_at is null) as open_flags,
        private.version_contributors(v.id) as contributor_ids, content.content_suspended(c.id) as suspended
      from content.legal_content_versions v
      join content.legal_contents c on c.id = v.content_id
      join content.countries co on co.id = c.country_id
      join content.legal_categories cat on cat.id = c.category_id
      left join private.users u on u.id = v.author_id
      where c.archived_at is null
        and ${countries === "all" ? ctx.sql`true` : ctx.sql`c.country_id in ${ctx.sql(countries)}`}
      order by v.content_id, v.language_code, v.version_no desc
    ) t
    order by priority, status_changed_at`;
  return rows
    .filter((r) => canOnContent(ctx.principal, "content.read_unpublished", { countryId: r.country_id, jurisdictionIds: r.jurisdiction_ids }))
    .map((r) => ({
      versionId: r.id, contentId: r.content_id, slug: r.slug, country: r.iso2, countryId: r.country_id, language: r.language_code,
      versionNo: r.version_no, status: r.status, origin: r.origin, title: r.title, category: r.category, subcategory: r.subcategory,
      priority: r.priority, jurisdictions: r.jurisdictions, jurisdictionIds: r.jurisdiction_ids, authorId: r.author_id,
      authorName: r.author_name, statusSince: iso(r.status_changed_at)!, reviewDueAt: r.review_due_at, hasPublished: r.has_published,
      openAlerts: r.open_alerts, blockingAlerts: r.blocking_alerts, isTranslation: !!r.translation_of_id,
      sourceIds: r.source_ids, openFlags: r.open_flags, suspended: r.suspended,
      nextActions: allowedTransitions(ctx.principal, { countryId: r.country_id, jurisdictionIds: r.jurisdiction_ids, status: r.status, authorId: r.author_id, origin: r.origin, contributorIds: r.contributor_ids }),
    }));
}

function matches(i: WorkItem, f: WorkspaceFilters): boolean {
  if (f.country && i.country !== f.country) return false;
  if (f.language && i.language !== f.language) return false;
  if (f.category && i.category !== f.category) return false;
  if (f.jurisdiction && !i.jurisdictions.includes(f.jurisdiction)) return false;
  if (f.priority && i.priority !== f.priority) return false;
  if (f.alerts && i.openAlerts === 0 && i.openFlags === 0) return false;
  if (f.source && !i.sourceIds.includes(f.source)) return false;
  if (f.status) {
    const group = STATUS_GROUPS[f.status];
    if (group ? !group.includes(i.status) : i.status !== f.status) return false;
  }
  if (f.q) {
    const q = f.q.toLocaleLowerCase("fr").normalize("NFD").replace(/\p{M}/gu, "");
    const hay = `${i.title} ${i.slug} ${i.subcategory ?? ""}`.toLocaleLowerCase("fr").normalize("NFD").replace(/\p{M}/gu, "");
    if (!hay.includes(q)) return false;
  }
  return true;
}

const tally = (items: WorkItem[], key: (i: WorkItem) => string | string[]) => {
  const out: Record<string, number> = {};
  for (const i of items) for (const k of [key(i)].flat()) out[k] = (out[k] ?? 0) + 1;
  return out;
};

export interface Workspace {
  counts: Record<string, number>;
  sourceAlerts: number;
  byCountry: Record<string, number>;
  byLanguage: Record<string, number>;
  byCategory: Record<string, number>;
  byJurisdiction: Record<string, number>;
  items: WorkItem[];
  queue: WorkItem[];
  delays: WorkItem[];
  activity: { name: string; role: "writer" | "reviewer" | "validator"; count: number }[];
  alerts: AlertRow[];
}

export interface AlertRow {
  id: string; contentId: string; versionId: string | null; kind: string; blocking: boolean; details: string;
  raisedAt: string; slug: string; country: string; title: string | null;
}

export async function workspace(ctx: Ctx, filters: WorkspaceFilters = {}): Promise<Workspace> {
  const all = await loadItems(ctx);
  const items = all.filter((i) => matches(i, filters));
  const counts = Object.fromEntries(Object.entries(STATUS_GROUPS).map(([g, st]) => [g, all.filter((i) => st.includes(i.status)).length]));
  const visible = new Set(all.map((i) => i.contentId));
  const alertRows = visible.size ? await ctx.sql<{ id: string; content_id: string; version_id: string | null; kind: string; blocking: boolean; details: string; raised_at: Date; slug: string; iso2: string; title: string | null }[]>`
    select a.id, a.content_id, a.version_id, a.kind, a.blocking, a.details, a.raised_at, c.slug, co.iso2,
           (select v.title from content.legal_content_versions v where v.id = a.version_id) as title
    from private.editorial_alerts a
    join content.legal_contents c on c.id = a.content_id
    join content.countries co on co.id = c.country_id
    where a.resolved_at is null and a.content_id in ${ctx.sql([...visible])}
    order by a.blocking desc, a.raised_at` : [];
  const alerts = alertRows.map((a) => ({ id: a.id, contentId: a.content_id, versionId: a.version_id, kind: a.kind, blocking: a.blocking, details: a.details, raisedAt: iso(a.raised_at)!, slug: a.slug, country: a.iso2, title: a.title }));
  const ids = [...visible];
  const activityRows = ids.length ? await ctx.sql<{ name: string | null; role: "writer" | "reviewer" | "validator"; count: number }[]>`
    select nullif(u.name, '') as name, x.role, count(*)::int as count from (
      select e.actor_id, 'writer' as role from private.editorial_events e
        where e.kind in ('created', 'edited') and e.at > now() - interval '90 days' and e.content_id in ${ctx.sql(ids)}
      union all
      select r.reviewer_id, case when r.kind = 'legal_validation' then 'validator' else 'reviewer' end from private.editorial_reviews r
        join content.legal_content_versions v on v.id = r.version_id
        where r.created_at > now() - interval '90 days' and v.content_id in ${ctx.sql(ids)}
    ) x join private.users u on u.id = x.actor_id
    group by 1, 2 order by 3 desc limit 30` : [];
  const queue = all.filter((i) => i.nextActions.some((a) => a !== "archived" && a !== "draft"));
  const delays = all
    .filter((i) => ["source_check", "in_review", "validated"].includes(i.status) && Date.now() - Date.parse(i.statusSince) > 14 * 86_400_000)
    .sort((a, b) => a.statusSince.localeCompare(b.statusSince));
  return {
    counts,
    sourceAlerts: alerts.filter((a) => a.kind.startsWith("source_")).length,
    byCountry: tally(all, (i) => i.country),
    byLanguage: tally(all, (i) => i.language),
    byCategory: tally(all, (i) => i.category),
    byJurisdiction: tally(all, (i) => i.jurisdictions.length ? i.jurisdictions : ["—"]),
    items, queue, delays, alerts,
    activity: activityRows.map((r) => ({ name: r.name ?? "Membre de l'équipe", role: r.role, count: r.count })),
  };
}

// ------------------------------------------------------------------ Détail d'une fiche
export async function contentDetail(ctx: Ctx, contentId: string) {
  const sql = ctx.sql;
  const [c] = await sql<{ id: string; slug: string; iso2: string; country_id: string; category: string; category_id: string; subcategory: string | null; priority: number; review_frequency_months: number; kind: string; created_at: Date }[]>`
    select c.id, c.slug, co.iso2, c.country_id, cat.slug as category, c.category_id, c.subcategory, c.priority, c.review_frequency_months, c.kind::text, c.created_at
    from content.legal_contents c join content.countries co on co.id = c.country_id join content.legal_categories cat on cat.id = c.category_id
    where c.id = ${contentId}`;
  if (!c) throw new EditorialError("not_found", "Fiche introuvable");
  const jurisdictions = await sql<{ id: string; code: string; names: Record<string, string> }[]>`
    select j.id, j.code, j.names from content.legal_content_jurisdictions lj join content.jurisdictions j on j.id = lj.jurisdiction_id
    where lj.content_id = ${contentId} order by j.code`;
  const scope = { countryId: c.country_id, jurisdictionIds: jurisdictions.map((j) => j.id).sort() };
  if (!canOnContent(ctx.principal, "content.read_unpublished", scope)) throw new EditorialError("forbidden", "Fiche hors de votre périmètre");
  const territories = await sql<{ code: string; names: Record<string, string> }[]>`
    select t.code, t.names from content.legal_content_territories lt join content.territories t on t.id = lt.territory_id where lt.content_id = ${contentId} order by t.code`;
  const versions = await sql<{ id: string; language_code: string; version_no: number; status: Status; origin: string; title: string; author_name: string | null; author_id: string | null; validator_name: string | null; reviewer_name: string | null; validated_at: Date | null; published_at: Date | null; verified_at: string | null; review_due_at: string | null; translation_of_id: string | null; based_on_id: string | null; created_at: Date; status_changed_at: Date; legacy_ref: string | null; contributor_ids: string[] }[]>`
    select v.id, v.language_code, v.version_no, v.status::text as status, v.origin, v.title, v.author_id,
           nullif(ua.name, '') as author_name, nullif(uv.name, '') as validator_name, nullif(ur.name, '') as reviewer_name,
           v.validated_at, v.published_at, v.verified_at::text, v.review_due_at::text, v.translation_of_id, v.based_on_id, v.created_at,
           v.status_changed_at, v.legacy_ref, private.version_contributors(v.id) as contributor_ids
    from content.legal_content_versions v
    left join private.users ua on ua.id = v.author_id
    left join private.users uv on uv.id = v.validated_by
    left join private.users ur on ur.id = v.reviewed_by
    where v.content_id = ${contentId} order by v.language_code, v.version_no desc`;
  const notes = await sql<{ id: string; version_id: string | null; author_name: string | null; system: boolean; body: string; created_at: Date }[]>`
    select n.id, n.version_id, nullif(u.name, '') as author_name, n.author_id is null as system, n.body, n.created_at
    from private.editorial_notes n left join private.users u on u.id = n.author_id where n.content_id = ${contentId} order by n.created_at desc`;
  const events = await sql<{ id: number; version_id: string | null; kind: string; from_status: string | null; to_status: string | null; actor_name: string | null; note: string | null; at: Date }[]>`
    select e.id, e.version_id, e.kind, e.from_status, e.to_status, nullif(u.name, '') as actor_name, e.note, e.at
    from private.editorial_events e left join private.users u on u.id = e.actor_id where e.content_id = ${contentId} order by e.id desc limit 200`;
  const alerts = await sql<{ id: string; version_id: string | null; kind: string; blocking: boolean; details: string; raised_at: Date; resolved_at: Date | null; resolution: string | null }[]>`
    select id, version_id, kind, blocking, details, raised_at, resolved_at, resolution from private.editorial_alerts where content_id = ${contentId}
    order by resolved_at nulls first, raised_at desc`;
  return {
    id: c.id, slug: c.slug, country: c.iso2, countryId: c.country_id, category: c.category, categoryId: c.category_id,
    subcategory: c.subcategory, priority: c.priority, reviewFrequencyMonths: c.review_frequency_months, kind: c.kind, createdAt: iso(c.created_at)!,
    jurisdictions, territories, scope,
    canCreateVersion: canOnContent(ctx.principal, "content.create", scope),
    canFlag: canOnContent(ctx.principal, "content.flag", scope),
    canResolve: canOnContent(ctx.principal, "content.review", scope) || canOnContent(ctx.principal, "content.validate", scope),
    versions: versions.map((v) => ({
      id: v.id, language: v.language_code, versionNo: v.version_no, status: v.status, origin: v.origin, title: v.title,
      authorName: v.author_name, validatorName: v.validator_name, reviewerName: v.reviewer_name, validatedAt: iso(v.validated_at),
      publishedAt: iso(v.published_at), verifiedAt: v.verified_at, reviewDueAt: v.review_due_at, translationOfId: v.translation_of_id,
      basedOnId: v.based_on_id, createdAt: iso(v.created_at)!, statusSince: iso(v.status_changed_at)!, legacyRef: v.legacy_ref,
      nextActions: allowedTransitions(ctx.principal, { ...scope, status: v.status, authorId: v.author_id, origin: v.origin, contributorIds: v.contributor_ids }),
      isContributor: v.author_id === ctx.principal.userId || v.contributor_ids.includes(ctx.principal.userId ?? ""),
    })),
    notes: notes.map((n) => ({ id: n.id, versionId: n.version_id, authorName: n.system ? null : n.author_name ?? "Membre de l'équipe", body: n.body, createdAt: iso(n.created_at)! })),
    events: events.map((e) => ({ id: e.id, versionId: e.version_id, kind: e.kind, from: e.from_status, to: e.to_status, actorName: e.actor_name, note: e.note, at: iso(e.at)! })),
    alerts: alerts.map((a) => ({ id: a.id, versionId: a.version_id, kind: a.kind, blocking: a.blocking, details: a.details, raisedAt: iso(a.raised_at)!, resolvedAt: iso(a.resolved_at), resolution: a.resolution })),
  };
}

export async function versionDetail(ctx: Ctx, versionId: string) {
  const sql = ctx.sql;
  const [v] = await sql<{ id: string; content_id: string; language_code: string; version_no: number; status: Status; origin: string; title: string; summary: string; legal_issue: string; sections: Record<string, string>; rights_obligations: string; keywords: string[]; valid_from: string | null; valid_to: string | null; change_summary: string; author_id: string | null; translation_of_id: string | null; status_changed_at: Date; fingerprint: string }[]>`
    select v.id, v.content_id, v.language_code, v.version_no, v.status::text as status, v.origin, v.title, v.summary, v.legal_issue, v.sections,
           v.rights_obligations, v.keywords, v.valid_from::text, v.valid_to::text, v.change_summary, v.author_id, v.translation_of_id,
           v.status_changed_at, content.version_fingerprint(v.id) as fingerprint
    from content.legal_content_versions v where v.id = ${versionId}`;
  if (!v) throw new EditorialError("not_found", "Version introuvable");
  const content = await contentDetail(ctx, v.content_id);
  const citations = await sql<{ source_version_id: string; section: string; section_detail: string | null; pinpoint: string; supporting_excerpt: string; source_id: string; title: string; kind: string; is_official: boolean; url: string; reference: string | null; version_label: string; in_force_from: string; in_force_to: string | null; verification_status: string; source_status: string }[]>`
    select vs.source_version_id, vs.section, vs.section_detail, vs.pinpoint, vs.supporting_excerpt, s.id as source_id, s.title, s.kind::text, s.is_official,
           s.url, s.reference, sv.version_label, sv.in_force_from::text, sv.in_force_to::text, sv.verification_status, s.status::text as source_status
    from content.legal_content_version_sources vs
    join content.legal_source_versions sv on sv.id = vs.source_version_id
    join content.legal_sources s on s.id = sv.source_id
    where vs.version_id = ${versionId} order by vs.section, vs.pinpoint`;
  const legacy = await sql<{ source_id: string; legacy_label: string; legacy_title: string; url: string; kind: string; is_official: boolean }[]>`
    select l.source_id, l.legacy_label, l.legacy_title, s.url, s.kind::text, s.is_official
    from content.legacy_source_citations l join content.legal_sources s on s.id = l.source_id where l.version_id = ${versionId} order by l.legacy_title`;
  const since = v.status_changed_at;
  const reviews = await sql<{ id: string; reviewer_name: string | null; kind: string; decision: string; checklist: Record<string, string>; comment: string; reservations: string; created_at: Date; current: boolean }[]>`
    select r.id, nullif(u.name, '') as reviewer_name, r.kind, r.decision, r.checklist, r.comment, r.reservations, r.created_at,
           (r.fingerprint = ${v.fingerprint} and r.created_at >= ${since}) as current
    from private.editorial_reviews r join private.users u on u.id = r.reviewer_id where r.version_id = ${versionId} order by r.created_at desc`;
  const checks = await sql<{ source_version_id: string; section: string; pinpoint: string; verdict: string; comment: string; checker_name: string | null; checked_by: string; created_at: Date; current: boolean }[]>`
    select c.source_version_id, c.section, c.pinpoint, c.verdict, c.comment, nullif(u.name, '') as checker_name, c.checked_by, c.created_at,
           (c.fingerprint = ${v.fingerprint} and c.created_at >= ${since}) as current
    from private.citation_checks c join private.users u on u.id = c.checked_by where c.version_id = ${versionId} order by c.created_at desc`;
  const meta = content.versions.find((x) => x.id === versionId)!;
  return {
    content,
    version: {
      id: v.id, language: v.language_code, versionNo: v.version_no, status: v.status, origin: v.origin, title: v.title, summary: v.summary,
      legalIssue: v.legal_issue, sections: v.sections, rightsObligations: v.rights_obligations, keywords: v.keywords,
      validFrom: v.valid_from, validTo: v.valid_to, changeSummary: v.change_summary, translationOfId: v.translation_of_id,
      isAuthor: meta.isContributor, nextActions: meta.nextActions, statusSince: iso(since)!,
    },
    citations: citations.map((c) => ({
      sourceVersionId: c.source_version_id, section: c.section_detail ?? c.section, rawSection: c.section, pinpoint: c.pinpoint,
      excerpt: c.supporting_excerpt, sourceId: c.source_id, title: c.title, kind: c.kind, isOfficial: c.is_official, url: c.url,
      reference: c.reference, versionLabel: c.version_label, inForceFrom: c.in_force_from, inForceTo: c.in_force_to,
      verification: c.verification_status, sourceStatus: c.source_status,
      myCheck: checks.find((k) => k.current && k.checked_by === ctx.principal.userId && k.source_version_id === c.source_version_id && k.section === c.section && k.pinpoint === c.pinpoint)?.verdict ?? null,
    })),
    legacy: legacy.map((l) => ({ sourceId: l.source_id, label: l.legacy_label, title: l.legacy_title, url: l.url, kind: l.kind, isOfficial: l.is_official })),
    reviews: reviews.map((r) => ({ id: r.id, reviewerName: r.reviewer_name ?? "Membre de l'équipe", kind: r.kind, decision: r.decision, checklist: r.checklist, comment: r.comment, reservations: r.reservations, createdAt: iso(r.created_at)!, current: r.current })),
    checks: checks.map((c) => ({ sourceVersionId: c.source_version_id, section: c.section, pinpoint: c.pinpoint, verdict: c.verdict, comment: c.comment, checkerName: c.checker_name ?? "Membre de l'équipe", createdAt: iso(c.created_at)!, current: c.current })),
  };
}

// ------------------------------------------------------------------ Registre des sources
export interface SourceRow {
  id: string; country: string; countryId: string; jurisdiction: string | null; kind: string; isOfficial: boolean; title: string;
  reference: string | null; publisher: string; url: string; language: string; status: string; verification: string;
  lastCheckedAt: string | null; versions: number; citedBy: number; legacyCitedBy: number;
}

export async function listSources(ctx: Ctx, f: { country?: string; kind?: string; verification?: string; q?: string } = {}): Promise<SourceRow[]> {
  const countries = countriesTouched(ctx.principal, "content.read_unpublished");
  if (countries !== "all" && !countries.length) return [];
  const rows = await ctx.sql<{ id: string; iso2: string; country_id: string; jurisdiction: string | null; kind: string; is_official: boolean; title: string; reference: string | null; publisher: string; url: string; language_code: string; status: string; verification_status: string; last_checked_at: Date | null; versions: number; cited_by: number; legacy_cited_by: number }[]>`
    select s.id, co.iso2, s.country_id, j.code as jurisdiction, s.kind::text, s.is_official, s.title, s.reference, s.publisher, s.url,
           s.language_code, s.status::text, s.verification_status, s.last_checked_at,
           (select count(*)::int from content.legal_source_versions sv where sv.source_id = s.id) as versions,
           (select count(distinct v.content_id)::int from content.legal_source_versions sv join content.legal_content_version_sources vs on vs.source_version_id = sv.id
              join content.legal_content_versions v on v.id = vs.version_id where sv.source_id = s.id) as cited_by,
           (select count(distinct v.content_id)::int from content.legacy_source_citations l join content.legal_content_versions v on v.id = l.version_id
              where l.source_id = s.id) as legacy_cited_by
    from content.legal_sources s join content.countries co on co.id = s.country_id left join content.jurisdictions j on j.id = s.jurisdiction_id
    where ${countries === "all" ? ctx.sql`true` : ctx.sql`s.country_id in ${ctx.sql(countries)}`}
      and ${f.country ? ctx.sql`co.iso2 = ${f.country}` : ctx.sql`true`}
      and ${f.kind ? ctx.sql`s.kind::text = ${f.kind}` : ctx.sql`true`}
      and ${f.verification ? ctx.sql`s.verification_status = ${f.verification}` : ctx.sql`true`}
      and ${f.q ? ctx.sql`(s.title ilike ${"%" + f.q + "%"} or s.reference ilike ${"%" + f.q + "%"} or s.url ilike ${"%" + f.q + "%"})` : ctx.sql`true`}
    order by s.is_official desc, s.title`;
  return rows.map((r) => ({
    id: r.id, country: r.iso2, countryId: r.country_id, jurisdiction: r.jurisdiction, kind: r.kind, isOfficial: r.is_official, title: r.title,
    reference: r.reference, publisher: r.publisher, url: r.url, language: r.language_code, status: r.status, verification: r.verification_status,
    lastCheckedAt: iso(r.last_checked_at), versions: r.versions, citedBy: r.cited_by, legacyCitedBy: r.legacy_cited_by,
  }));
}

export async function sourceDetail(ctx: Ctx, sourceId: string) {
  const list = await ctx.sql<{ country_id: string; jurisdiction_id: string | null; access_note: string; issuing_authority: string; act_date: string | null; official_identifier: string }[]>`select country_id, jurisdiction_id, access_note, issuing_authority, act_date::text, official_identifier from content.legal_sources where id = ${sourceId}`;
  if (!list[0]) throw new EditorialError("not_found", "Source introuvable");
  const scope = { countryId: list[0].country_id, jurisdictionIds: list[0].jurisdiction_id ? [list[0].jurisdiction_id] : [] };
  if (!canOnContent(ctx.principal, "content.read_unpublished", scope) && !canOnContent(ctx.principal, "content.read_unpublished", { countryId: scope.countryId, jurisdictionIds: [] })) {
    // Une attribution limitée à une juridiction lit les sources de son pays sans juridiction précise.
    const touched = countriesTouched(ctx.principal, "content.read_unpublished");
    if (touched !== "all" && !touched.includes(scope.countryId)) throw new EditorialError("forbidden", "Source hors de votre périmètre");
  }
  const [s] = (await listSources(ctx)).filter((x) => x.id === sourceId);
  if (!s) throw new EditorialError("forbidden", "Source hors de votre périmètre");
  const versions = await ctx.sql<{ id: string; version_label: string; in_force_from: string; in_force_to: string | null; published_on: string | null; excerpt: string | null; content_sha256: string | null; retrieved_at: Date; retrieved_by: string | null; verification_status: string; verified_at: Date | null; verifier_name: string | null; verification_note: string; cited: number }[]>`
    select sv.id, sv.version_label, sv.in_force_from::text, sv.in_force_to::text, sv.published_on::text, sv.excerpt, sv.content_sha256, sv.retrieved_at,
           sv.retrieved_by, sv.verification_status, sv.verified_at, nullif(u.name, '') as verifier_name, sv.verification_note,
           (select count(*)::int from content.legal_content_version_sources vs where vs.source_version_id = sv.id) as cited
    from content.legal_source_versions sv left join private.users u on u.id = sv.verified_by where sv.source_id = ${sourceId} order by sv.in_force_from desc`;
  const fiches = await ctx.sql<{ content_id: string; slug: string; legacy: boolean }[]>`
    select distinct v.content_id, c.slug, false as legacy from content.legal_source_versions sv
      join content.legal_content_version_sources vs on vs.source_version_id = sv.id
      join content.legal_content_versions v on v.id = vs.version_id join content.legal_contents c on c.id = v.content_id where sv.source_id = ${sourceId}
    union
    select distinct v.content_id, c.slug, true from content.legacy_source_citations l
      join content.legal_content_versions v on v.id = l.version_id join content.legal_contents c on c.id = v.content_id where l.source_id = ${sourceId}
    order by slug`;
  return {
    source: { ...s, accessNote: list[0].access_note, issuingAuthority: list[0].issuing_authority, actDate: list[0].act_date, officialIdentifier: list[0].official_identifier },
    canManage: canOnContent(ctx.principal, "sources.manage", scope),
    canVerify: canOnContent(ctx.principal, "content.review", scope) || canOnContent(ctx.principal, "content.validate", scope),
    versions: versions.map((v) => ({
      id: v.id, label: v.version_label, inForceFrom: v.in_force_from, inForceTo: v.in_force_to, publishedOn: v.published_on, excerpt: v.excerpt,
      sha256: v.content_sha256, retrievedAt: iso(v.retrieved_at)!, retrievedByMe: v.retrieved_by === ctx.principal.userId,
      verification: v.verification_status, verifiedAt: iso(v.verified_at), verifierName: v.verifier_name, verificationNote: v.verification_note, cited: v.cited,
    })),
    fiches: fiches.map((f) => ({ contentId: f.content_id, slug: f.slug, legacy: f.legacy })),
  };
}

/** Versions de sources citables par une fiche (même pays), pour le formulaire de citation. */
export async function citableSourceVersions(sql: Sql, countryId: string) {
  return sql<{ id: string; label: string; title: string; kind: string; is_official: boolean; verification_status: string; in_force_from: string; in_force_to: string | null }[]>`
    select sv.id, sv.version_label as label, s.title, s.kind::text, s.is_official, sv.verification_status, sv.in_force_from::text, sv.in_force_to::text
    from content.legal_source_versions sv join content.legal_sources s on s.id = sv.source_id
    where s.country_id = ${countryId} and s.status = 'active' order by s.is_official desc, s.title, sv.in_force_from desc`;
}

export { day };

// ------------------------------------------------------------------ Journal d'audit (lecture réservée)
export interface AuditEntry {
  id: number; at: string; action: string; actorName: string | null; actorRole: string | null; targetType: string | null; targetId: string | null;
  metadata: Record<string, unknown>;
}
export interface AuditFilters { action?: string; targetType?: string; targetId?: string; before?: number; limit?: number }

/**
 * Journal d'audit, en lecture seule, pour les personnes qui détiennent audit.read sur TOUT le périmètre (le journal n'est
 * pas découpé par pays). Jamais d'adresse IP ni d'e-mail : le journal n'en contient pas en clair. La consultation est
 * elle-même inscrite au journal.
 */
export async function auditJournal(ctx: Ctx, f: AuditFilters = {}): Promise<AuditEntry[]> {
  if (countriesTouched(ctx.principal, "audit.read") !== "all") {
    await ctx.audit?.log({ action: "editorial.denied", actorUserId: ctx.principal.userId, targetType: "audit_log", targetId: null, metadata: { permission: "audit.read" } });
    throw new EditorialError("forbidden", "Permission audit.read requise sur tout le périmètre");
  }
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
  const action = f.action && /^[a-z_]+(\.[a-z_]+)*$/.test(f.action) ? f.action : null;
  const rows = await ctx.sql<{ id: number; at: Date | string; action: string; actor_name: string | null; actor_role: string | null; target_type: string | null;
    target_id: string | null; metadata: Record<string, unknown> }[]>`
    select l.id, l.at, l.action, nullif(u.name, '') as actor_name, l.actor_role, l.target_type, l.target_id, l.metadata
    from private.audit_logs l left join private.users u on u.id = l.actor_user_id
    where (${action}::text is null or l.action = ${action} or l.action like ${(action ?? "") + ".%"})
      and (${f.targetType ?? null}::text is null or l.target_type = ${f.targetType ?? null})
      and (${f.targetId ?? null}::text is null or l.target_id = ${f.targetId ?? null})
      and (${f.before ?? null}::bigint is null or l.id < ${f.before ?? null})
    order by l.id desc limit ${limit}`;
  await ctx.audit?.log({ action: "editorial.audit_viewed", actorUserId: ctx.principal.userId, targetType: "audit_log", targetId: null, metadata: { count: rows.length } });
  return rows.map((r) => ({ id: Number(r.id), at: iso(r.at)!, action: r.action, actorName: r.actor_name, actorRole: r.actor_role, targetType: r.target_type,
    targetId: r.target_id, metadata: r.metadata }));
}
