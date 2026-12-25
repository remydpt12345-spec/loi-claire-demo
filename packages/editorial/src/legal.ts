import { canOnContent, countriesTouched, type ContentScope } from "./rules.ts";
import { EditorialError, _internal, refreshAlerts, type Ctx } from "./service.ts";

/**
 * Textes officiels et modifications législatives (migration 0018).
 *  - une source décrit un texte ; ses ARTICLES portent le texte officiel exact et leur propre période de vigueur ;
 *  - une modification est d'abord « signalée », puis confirmée par une autre personne sur le texte officiel ;
 *  - une fiche touchée est signalée automatiquement ; dès l'entrée en vigueur, elle n'est plus montrée tant qu'un juriste
 *    ne l'a pas examinée. Rien n'est récupéré automatiquement sur les sites officiels : la saisie reste humaine.
 */
const { write, audit, deny, userId, versionFacts } = _internal;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | null | undefined, what: string, required = false): string | null => {
  const t = (v ?? "").trim();
  if (!t) { if (required) throw new EditorialError("invalid", `${what} : date requise`); return null; }
  if (!DAY.test(t) || Number.isNaN(Date.parse(t))) throw new EditorialError("invalid", `${what} : date attendue au format AAAA-MM-JJ`);
  return t;
};
const text = (v: string | undefined, min: number, max: number, what: string) => {
  const t = (v ?? "").replace(/\r\n/g, "\n").trim();
  if (t.length < min || t.length > max) throw new EditorialError("invalid", `${what} : ${min} à ${max} caractères`);
  return t;
};
const iso = (v: Date | string | null): string | null => (v == null ? null : new Date(v).toISOString());

async function sourceScope(ctx: Ctx, sourceId: string): Promise<ContentScope> {
  const [s] = await ctx.sql<{ country_id: string; jurisdiction_id: string | null }[]>`select country_id, jurisdiction_id from content.legal_sources where id = ${sourceId}`;
  if (!s) throw new EditorialError("not_found", "Source introuvable");
  return { countryId: s.country_id, jurisdictionIds: s.jurisdiction_id ? [s.jurisdiction_id] : [] };
}
const isJurist = (ctx: Ctx, scope: ContentScope) => canOnContent(ctx.principal, "content.review", scope) || canOnContent(ctx.principal, "content.validate", scope);
async function requireManage(ctx: Ctx, scope: ContentScope, type: string, id: string) {
  if (!canOnContent(ctx.principal, "sources.manage", scope)) await deny(ctx, "sources.manage", type, id);
}
async function requireRead(ctx: Ctx, countryId: string, type: string, id: string) {
  const touched = countriesTouched(ctx.principal, "content.read_unpublished");
  if (touched !== "all" && !touched.includes(countryId)) await deny(ctx, "content.read_unpublished", type, id);
}

/** Fiche d'identité d'un texte : autorité émettrice, date de l'acte, identifiant officiel (ELI, NUMAC, ECLI…). */
export async function setSourceIdentity(ctx: Ctx, sourceId: string, i: { issuingAuthority: string; actDate?: string | null; officialIdentifier?: string }): Promise<void> {
  await requireManage(ctx, await sourceScope(ctx, sourceId), "source", sourceId);
  const authority = text(i.issuingAuthority, 2, 200, "Autorité émettrice");
  const id = text(i.officialIdentifier, 0, 200, "Identifiant officiel");
  await write(ctx, (tx) => tx`update content.legal_sources set issuing_authority = ${authority}, act_date = ${day(i.actDate, "Date de l'acte")}, official_identifier = ${id} where id = ${sourceId}`);
  await audit(ctx, "editorial.source_edited", "source", sourceId);
}

export interface ProvisionInput {
  article: string; heading?: string; body: string; inForceFrom: string; inForceTo?: string | null; transitionalNote?: string; closePrevious?: boolean;
}
export interface Provision {
  id: string; sourceId: string; sourceVersionId: string; versionLabel: string; article: string; heading: string; body: string; sha256: string;
  inForceFrom: string; inForceTo: string | null; repealedOn: string | null; repealedBy: string; transitionalNote: string;
  verified: boolean; verifiedAt: string | null; verifierName: string | null; mine: boolean;
}

export async function addProvision(ctx: Ctx, sourceVersionId: string, p: ProvisionInput): Promise<string> {
  const [sv] = await ctx.sql<{ source_id: string }[]>`select source_id from content.legal_source_versions where id = ${sourceVersionId}`;
  if (!sv) throw new EditorialError("not_found", "Version de source introuvable");
  await requireManage(ctx, await sourceScope(ctx, sv.source_id), "source_version", sourceVersionId);
  const article = text(p.article, 1, 60, "Article"); const heading = text(p.heading, 0, 300, "Intitulé");
  const body = text(p.body, 10, 50_000, "Texte officiel de l'article"); const note = text(p.transitionalNote, 0, 4000, "Dispositions transitoires");
  const from = day(p.inForceFrom, "Entrée en vigueur", true)!; const to = day(p.inForceTo, "Fin de vigueur");
  const id = await write(ctx, async (tx) => {
    if (p.closePrevious) {
      await tx`update content.legal_source_provisions set in_force_to = ${from}
               where source_id = ${sv.source_id} and article = ${article} and in_force_to is null and repealed_on is null and in_force_from < ${from}`;
    }
    return (await tx<{ id: string }[]>`
      insert into content.legal_source_provisions (source_version_id, source_id, article, heading, body, in_force_from, in_force_to, transitional_note, created_by)
      values (${sourceVersionId}, ${sv.source_id}, ${article}, ${heading}, ${body}, ${from}, ${to}, ${note}, ${userId(ctx)}) returning id`)[0]!.id;
  });
  await audit(ctx, "editorial.provision_saved", "source_provision", id, { action: "add" });
  return id;
}

async function provisionScope(ctx: Ctx, id: string) {
  const [p] = await ctx.sql<{ source_id: string }[]>`select source_id from content.legal_source_provisions where id = ${id}`;
  if (!p) throw new EditorialError("not_found", "Article introuvable");
  return sourceScope(ctx, p.source_id);
}

/** Abroger un article ou clore sa période de vigueur (une seule fois ; le texte reste consultable). */
export async function closeProvision(ctx: Ctx, id: string, c: { inForceTo: string; repealed?: boolean; repealedBy?: string; transitionalNote?: string }): Promise<void> {
  await requireManage(ctx, await provisionScope(ctx, id), "source_provision", id);
  const to = day(c.inForceTo, "Fin de vigueur", true)!;
  const by = c.repealed ? text(c.repealedBy, 5, 300, "Texte abrogatoire") : "";
  const note = text(c.transitionalNote, 0, 4000, "Dispositions transitoires");
  await write(ctx, (tx) => tx`update content.legal_source_provisions set in_force_to = ${to}, repealed_on = ${c.repealed ? to : null}, repealed_by = ${by},
    transitional_note = case when ${note} = '' then transitional_note else ${note} end where id = ${id}`);
  await audit(ctx, "editorial.provision_saved", "source_provision", id, { action: c.repealed ? "repeal" : "close" });
}

/** Vérification à quatre yeux : la personne a relu le texte saisi face au texte officiel. */
export async function verifyProvision(ctx: Ctx, id: string): Promise<void> {
  const scope = await provisionScope(ctx, id);
  if (!isJurist(ctx, scope)) await deny(ctx, "content.review", "source_provision", id);
  await write(ctx, (tx) => tx`update content.legal_source_provisions set verified_by = ${userId(ctx)}, verified_at = now() where id = ${id}`);
  await audit(ctx, "editorial.provision_verified", "source_provision", id);
}

const PROVISION_COLUMNS = (sql: Ctx["sql"]) => sql`p.id, p.source_id, p.source_version_id, sv.version_label, p.article, p.heading, p.body, p.body_sha256,
  p.in_force_from::text, p.in_force_to::text, p.repealed_on::text, p.repealed_by, p.transitional_note, p.verified_at, p.created_by, nullif(u.name, '') as verifier_name`;
interface ProvisionRow { id: string; source_id: string; source_version_id: string; version_label: string; article: string; heading: string; body: string; body_sha256: string;
  in_force_from: string; in_force_to: string | null; repealed_on: string | null; repealed_by: string; transitional_note: string; verified_at: Date | null; created_by: string; verifier_name: string | null }
const toProvision = (ctx: Ctx) => (r: ProvisionRow): Provision => ({
  id: r.id, sourceId: r.source_id, sourceVersionId: r.source_version_id, versionLabel: r.version_label, article: r.article, heading: r.heading, body: r.body,
  sha256: r.body_sha256, inForceFrom: r.in_force_from, inForceTo: r.in_force_to, repealedOn: r.repealed_on, repealedBy: r.repealed_by,
  transitionalNote: r.transitional_note, verified: r.verified_at != null, verifiedAt: iso(r.verified_at), verifierName: r.verifier_name, mine: r.created_by === ctx.principal.userId,
});

/** Articles d'une source ; avec `on`, seulement ceux applicables à cette date. */
export async function sourceProvisions(ctx: Ctx, sourceId: string, on?: string | null): Promise<Provision[]> {
  await requireRead(ctx, (await sourceScope(ctx, sourceId)).countryId, "source", sourceId);
  const at = day(on, "Date d'application");
  const rows = await ctx.sql<ProvisionRow[]>`
    select ${PROVISION_COLUMNS(ctx.sql)} from content.legal_source_provisions p join content.legal_source_versions sv on sv.id = p.source_version_id
    left join private.users u on u.id = p.verified_by
    where p.source_id = ${sourceId} and (${at}::date is null or (p.in_force_from <= ${at}::date and (p.in_force_to is null or p.in_force_to > ${at}::date)))
    order by p.article, p.in_force_from desc`;
  return rows.map(toProvision(ctx));
}

/** Le texte d'un article applicable à une date donnée (null si aucun texte enregistré ne couvre cette date). */
export async function provisionAt(ctx: Ctx, sourceId: string, article: string, on: string): Promise<Provision | null> {
  return (await sourceProvisions(ctx, sourceId, on)).find((p) => p.article === article.trim()) ?? null;
}

// ------------------------------------------------------------------ Modifications législatives
export const AMENDMENT_KINDS = ["amendment", "replacement", "repeal", "annulment", "erratum"] as const;
export const EVIDENCE_LEVELS = ["official_text", "official_information", "secondary"] as const;
export interface AmendmentInput {
  countryId: string; kind: (typeof AMENDMENT_KINDS)[number]; title: string; reference?: string; url?: string | null;
  evidence: (typeof EVIDENCE_LEVELS)[number]; publishedOn?: string | null; effectiveOn?: string | null; transitionalNote?: string;
  targets: { sourceId: string; article?: string }[];
}
export interface Amendment {
  id: string; kind: string; title: string; reference: string; url: string | null; evidence: string; publishedOn: string | null; effectiveOn: string | null;
  transitionalNote: string; state: "reported" | "confirmed" | "withdrawn"; confirmedAt: string | null; mine: boolean;
  targets: { sourceId: string; sourceTitle: string; article: string }[];
  impacts: { contentId: string; versionId: string; title: string; language: string; status: string; outcome: string | null }[];
}

export async function reportAmendment(ctx: Ctx, a: AmendmentInput): Promise<string> {
  await requireManage(ctx, { countryId: a.countryId, jurisdictionIds: [] }, "country", a.countryId);
  if (!AMENDMENT_KINDS.includes(a.kind)) throw new EditorialError("invalid", "Type de modification inconnu");
  if (!EVIDENCE_LEVELS.includes(a.evidence)) throw new EditorialError("invalid", "Nature de la preuve inconnue");
  if (!a.targets.length) throw new EditorialError("invalid", "Indiquez au moins un texte modifié");
  const url = (a.url ?? "").trim() || null;
  if (url && !/^https:\/\/\S+$/.test(url)) throw new EditorialError("invalid", "Adresse en https:// requise");
  const id = await write(ctx, async (tx) => {
    const [r] = await tx<{ id: string }[]>`
      insert into content.legal_amendments (country_id, kind, title, reference, url, evidence, published_on, effective_on, transitional_note, created_by)
      values (${a.countryId}, ${a.kind}, ${text(a.title, 5, 500, "Intitulé")}, ${text(a.reference, 0, 300, "Référence")}, ${url}, ${a.evidence},
              ${day(a.publishedOn, "Publication")}, ${day(a.effectiveOn, "Entrée en vigueur")}, ${text(a.transitionalNote, 0, 4000, "Dispositions transitoires")}, ${userId(ctx)}) returning id`;
    for (const t of a.targets) await tx`insert into content.legal_amendment_targets (amendment_id, source_id, article) values (${r!.id}, ${t.sourceId}, ${(t.article ?? "").trim()})`;
    return r!.id;
  });
  await audit(ctx, "editorial.amendment_reported", "legal_amendment", id, { kind: a.kind });
  await refreshAlerts(ctx.sql);
  return id;
}

async function amendmentCountry(ctx: Ctx, id: string): Promise<ContentScope> {
  const [a] = await ctx.sql<{ country_id: string }[]>`select country_id from content.legal_amendments where id = ${id}`;
  if (!a) throw new EditorialError("not_found", "Modification introuvable");
  return { countryId: a.country_id, jurisdictionIds: [] };
}

/** Compléter une modification signalée (jamais une fois confirmée) : preuve officielle, dates, référence. */
export async function updateAmendment(ctx: Ctx, id: string, a: { reference: string; url: string; evidence: (typeof EVIDENCE_LEVELS)[number]; publishedOn?: string | null; effectiveOn?: string | null; transitionalNote?: string }): Promise<void> {
  await requireManage(ctx, await amendmentCountry(ctx, id), "legal_amendment", id);
  if (!EVIDENCE_LEVELS.includes(a.evidence)) throw new EditorialError("invalid", "Nature de la preuve inconnue");
  await write(ctx, (tx) => tx`update content.legal_amendments set reference = ${text(a.reference, 0, 300, "Référence")}, url = ${a.url.trim() || null}, evidence = ${a.evidence},
    published_on = ${day(a.publishedOn, "Publication")}, effective_on = ${day(a.effectiveOn, "Entrée en vigueur")}, transitional_note = ${text(a.transitionalNote, 0, 4000, "Dispositions transitoires")} where id = ${id}`);
  await audit(ctx, "editorial.amendment_edited", "legal_amendment", id);
  await refreshAlerts(ctx.sql);
}

export async function confirmAmendment(ctx: Ctx, id: string): Promise<void> {
  if (!isJurist(ctx, await amendmentCountry(ctx, id))) await deny(ctx, "content.review", "legal_amendment", id);
  await write(ctx, (tx) => tx`update content.legal_amendments set confirmed_by = ${userId(ctx)}, confirmed_at = now() where id = ${id}`);
  await audit(ctx, "editorial.amendment_confirmed", "legal_amendment", id);
  await refreshAlerts(ctx.sql);
}

export async function withdrawAmendment(ctx: Ctx, id: string, reason: string): Promise<void> {
  await amendmentCountry(ctx, id);
  await write(ctx, (tx) => tx`update content.legal_amendments set withdrawn_by = ${userId(ctx)}, withdrawn_at = now(), withdrawal_reason = ${text(reason, 5, 2000, "Motif")} where id = ${id}`);
  await audit(ctx, "editorial.amendment_withdrawn", "legal_amendment", id);
}

/**
 * Examiner l'effet d'une modification sur une version. « Sans effet » clôt les alertes automatiques de cette modification
 * (si aucune autre n'est en attente sur le même texte) ; « à réviser » les laisse ouvertes.
 */
export async function reviewAmendment(ctx: Ctx, amendmentId: string, versionId: string, outcome: "no_impact" | "needs_revision", comment: string): Promise<void> {
  const { scope } = await versionFacts(ctx.sql, versionId);
  if (!isJurist(ctx, scope)) await deny(ctx, "content.review", "version", versionId);
  if (outcome !== "no_impact" && outcome !== "needs_revision") throw new EditorialError("invalid", "Conclusion inconnue");
  const why = text(comment, 5, 2000, "Motif");
  await write(ctx, async (tx) => {
    const hit = await tx<{ source_id: string }[]>`select source_id from private.v_amendment_impacts where amendment_id = ${amendmentId} and version_id = ${versionId}`;
    if (!hit.length) throw new EditorialError("invalid", "Cette modification ne touche pas cette version");
    await tx`insert into private.amendment_reviews (amendment_id, version_id, outcome, comment, reviewed_by) values (${amendmentId}, ${versionId}, ${outcome}, ${why}, ${userId(ctx)})`;
    if (outcome === "no_impact") {
      await tx`update private.editorial_alerts a set resolved_at = now(), resolved_by = ${userId(ctx)}, resolution = ${"Modification sans effet sur la fiche : " + why.slice(0, 1500)}
        where a.version_id = ${versionId} and a.source_id = any(${hit.map((h) => h.source_id)}::uuid[]) and a.raised_by is null and a.resolved_at is null
          and a.kind in ('source_obsolete', 'legal_change_reported')
          and not exists (select 1 from private.v_amendment_impacts i where i.version_id = a.version_id and i.source_id = a.source_id and i.outcome is distinct from 'no_impact')`;
    }
  });
  await audit(ctx, "editorial.amendment_reviewed", "version", versionId, { outcome });
  await refreshAlerts(ctx.sql);
}

/** Modifications connues, avec les fiches touchées dans le périmètre de la personne. */
export async function listAmendments(ctx: Ctx, f: { sourceId?: string; versionId?: string } = {}): Promise<Amendment[]> {
  const touched = countriesTouched(ctx.principal, "content.read_unpublished");
  if (touched !== "all" && !touched.length) return [];
  const rows = await ctx.sql<{ id: string; kind: string; title: string; reference: string; url: string | null; evidence: string; published_on: string | null; effective_on: string | null;
    transitional_note: string; confirmed_at: Date | null; withdrawn_at: Date | null; created_by: string }[]>`
    select a.id, a.kind, a.title, a.reference, a.url, a.evidence, a.published_on::text, a.effective_on::text, a.transitional_note, a.confirmed_at, a.withdrawn_at, a.created_by
    from content.legal_amendments a
    where ${touched === "all" ? ctx.sql`true` : ctx.sql`a.country_id in ${ctx.sql(touched)}`}
      and (${f.sourceId ?? null}::uuid is null or exists (select 1 from content.legal_amendment_targets t where t.amendment_id = a.id and t.source_id = ${f.sourceId ?? null}::uuid))
      and (${f.versionId ?? null}::uuid is null or exists (select 1 from private.v_amendment_impacts i where i.amendment_id = a.id and i.version_id = ${f.versionId ?? null}::uuid))
    order by a.withdrawn_at is not null, a.effective_on desc nulls first, a.created_at desc limit 200`;
  if (!rows.length) return [];
  const idList = rows.map((r) => r.id);
  const targets = await ctx.sql<{ amendment_id: string; source_id: string; title: string; article: string }[]>`
    select t.amendment_id, t.source_id, s.title, t.article from content.legal_amendment_targets t join content.legal_sources s on s.id = t.source_id
    where t.amendment_id in ${ctx.sql(idList)} order by s.title, t.article`;
  const impacts = await ctx.sql<{ amendment_id: string; content_id: string; version_id: string; title: string; language_code: string; status: string; outcome: string | null; country_id: string; jurisdiction_ids: string[] }[]>`
    select distinct i.amendment_id, i.content_id, i.version_id, v.title, v.language_code, v.status::text as status, i.outcome, c.country_id, content.content_jurisdiction_ids(c.id) as jurisdiction_ids
    from private.v_amendment_impacts i join content.legal_content_versions v on v.id = i.version_id join content.legal_contents c on c.id = i.content_id
    where i.amendment_id in ${ctx.sql(idList)} order by v.title`;
  return rows.map((r) => ({
    id: r.id, kind: r.kind, title: r.title, reference: r.reference, url: r.url, evidence: r.evidence, publishedOn: r.published_on, effectiveOn: r.effective_on,
    transitionalNote: r.transitional_note, state: r.withdrawn_at ? "withdrawn" : r.confirmed_at ? "confirmed" : "reported", confirmedAt: iso(r.confirmed_at),
    mine: r.created_by === ctx.principal.userId,
    targets: targets.filter((t) => t.amendment_id === r.id).map((t) => ({ sourceId: t.source_id, sourceTitle: t.title, article: t.article })),
    impacts: impacts.filter((i) => i.amendment_id === r.id && canOnContent(ctx.principal, "content.read_unpublished", { countryId: i.country_id, jurisdictionIds: i.jurisdiction_ids }))
      .map((i) => ({ contentId: i.content_id, versionId: i.version_id, title: i.title, language: i.language_code, status: i.status, outcome: i.outcome })),
  }));
}
