import { canOnContent } from "./rules.ts";
import { EditorialError, _internal, type Ctx } from "./service.ts";

/**
 * Organismes de préorientation (migrations 0014 et 0015).
 *
 * Cycle : brouillon → candidat (soumis à vérification) → vérifié (par une SECONDE personne) → publié (par un
 * responsable de publication qui n'a ni saisi ni modifié la fiche). Suspendu : masqué aussitôt, avec un motif.
 * Retiré : définitif, avec un motif. Toute modification du contenu ramène au brouillon : tout est à revérifier.
 *
 * Chaque fonction vérifie la permission côté serveur (rôles relus en base) ; la base revérifie tout, y compris les
 * quatre yeux, et tient l'historique en ajout seul. Seul l'état « publié » est visible du public.
 */
const { write, deny, audit } = _internal;

export const RESOURCE_KINDS = ["legal_aid_first_line", "legal_aid_second_line", "mediation", "ombudsman", "consumer_service",
  "public_service", "helpline", "court_service", "other"] as const;
export const RESOURCE_COSTS = ["free", "conditional", "paid", "unknown"] as const;
export const RESOURCE_STATES = ["draft", "candidate", "verified", "published", "suspended", "withdrawn"] as const;
export type ResourceState = (typeof RESOURCE_STATES)[number];
export const RESOURCE_LANGUAGES = ["fr", "nl", "de", "en"] as const;

export interface ResourceInput {
  countryId: string; jurisdictionId?: string | null; kind: (typeof RESOURCE_KINDS)[number]; domains?: string[];
  names: Record<string, string>; description?: Record<string, string> | null; missions?: Record<string, string> | null;
  officialUrl: string; phone?: string | null; email?: string | null; postalAddress?: string | null;
  languages?: string[]; cost?: (typeof RESOURCE_COSTS)[number];
}
export interface ResourceRow {
  id: string; countryId: string; jurisdictionId: string | null; kind: string; domains: string[]; names: Record<string, string>;
  description: Record<string, string> | null; missions: Record<string, string> | null;
  officialUrl: string; phone: string | null; email: string | null; postalAddress: string | null; languages: string[]; cost: string;
  status: "candidate" | "verified" | "withdrawn"; state: ResourceState;
  evidenceUrl: string | null; reviewDueAt: string | null; verifiedAt: string | null; createdBy: string; verifiedBy: string | null;
  lastEditedBy: string | null; submittedAt: string | null; publishedAt: string | null; publishedBy: string | null;
  suspendedAt: string | null; suspensionReason: string | null; updatedAt: string;
}
export interface ResourceEvent { id: number; at: string; kind: string; actorName: string | null; note: string | null; changes: Record<string, unknown> | null }
/** Ce que la personne connectée peut faire maintenant sur cet organisme (affichage ; la base décide de toute façon). */
export interface ResourceActions {
  edit: boolean; submit: boolean; verify: boolean; unverify: boolean; publish: boolean; suspend: boolean; resume: boolean; withdraw: boolean;
  /** Raison lisible quand une étape est bloquée par la règle des quatre yeux. */
  fourEyes: "verify" | "publish" | null;
}

const https = (v: string, what: string) => {
  const t = v.trim();
  if (!/^https:\/\/\S+$/.test(t) || t.length > 500) throw new EditorialError("invalid", `${what} : adresse https:// complète attendue`);
  return t;
};
/**
 * Tableau de codes → littéral PostgreSQL « {a,b} » (le pilote, dans le site construit, ne sait pas transmettre un tableau
 * JavaScript). Codes en minuscules seulement : rien à échapper.
 */
const codes = (list: string[]) => {
  if (!list.every((c) => /^[a-z_]{2,30}$/.test(c))) throw new EditorialError("invalid", "Code inconnu dans la liste");
  return `{${list.join(",")}}`;
};
const scopeOf = (countryId: string, jurisdictionId: string | null | undefined) => ({ countryId, jurisdictionIds: jurisdictionId ? [jurisdictionId] : [] });
const day = (v: Date | string | null) => (v == null ? null : typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));
const iso = (v: Date | string | null) => (v == null ? null : new Date(v).toISOString());
const label = (v: Record<string, string> | null | undefined) => {
  if (!v) return null;
  const clean = Object.fromEntries(Object.entries(v).map(([k, s]) => [k, (s ?? "").trim()]).filter(([, s]) => s));
  return Object.keys(clean).length ? clean : null;
};
const json = (v: unknown) => (v == null ? null : JSON.stringify(v));

export function resourceState(r: { status: string; submitted_at: unknown; published_at: unknown; suspended_at: unknown }): ResourceState {
  if (r.status === "withdrawn") return "withdrawn";
  if (r.suspended_at) return "suspended";
  if (r.status === "verified") return r.published_at ? "published" : "verified";
  return r.submitted_at ? "candidate" : "draft";
}

function fields(r: ResourceInput) {
  if (!RESOURCE_KINDS.includes(r.kind)) throw new EditorialError("invalid", "Type d'organisme inconnu");
  if (!r.names.fr?.trim()) throw new EditorialError("invalid", "Nom en français obligatoire (nom officiel de l'organisme)");
  if (r.cost && !RESOURCE_COSTS.includes(r.cost)) throw new EditorialError("invalid", "Gratuité inconnue");
  const email = r.email?.trim().toLowerCase() || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email)) throw new EditorialError("invalid", "Adresse e-mail de l'organisme invalide");
  const phone = r.phone?.trim() || null;
  if (phone && !/^\+?[0-9 ./()-]{6,30}$/.test(phone)) throw new EditorialError("invalid", "Téléphone : chiffres, espaces et + seulement");
  const address = r.postalAddress?.trim() || null;
  if (address && (address.length < 5 || address.length > 300)) throw new EditorialError("invalid", "Adresse postale : 5 à 300 caractères");
  if ((r.languages ?? []).some((l) => !(RESOURCE_LANGUAGES as readonly string[]).includes(l))) throw new EditorialError("invalid", "Langue d'accueil inconnue");
  return {
    jurisdiction: r.jurisdictionId || null, kind: r.kind, domains: r.domains ?? [], names: label(r.names)!, description: label(r.description),
    missions: label(r.missions), url: https(r.officialUrl, "Page officielle"), phone, email, address, languages: r.languages ?? [], cost: r.cost ?? "unknown",
  };
}

interface Raw {
  id: string; country_id: string; jurisdiction_id: string | null; kind: string; domains: string[]; names: Record<string, string>;
  description: Record<string, string> | null; missions: Record<string, string> | null; official_url: string; phone: string | null;
  email: string | null; postal_address: string | null; languages: string[]; cost: string; status: ResourceRow["status"];
  evidence_url: string | null; review_due_at: Date | string | null; verified_at: Date | string | null; created_by: string;
  verified_by: string | null; last_edited_by: string | null; submitted_at: Date | string | null; submitted_by: string | null;
  published_at: Date | string | null; published_by: string | null; suspended_by: string | null; suspended_at: Date | string | null; suspension_reason: string | null;
  updated_at: Date | string;
}
const toRow = (r: Raw): ResourceRow => ({
  id: r.id, countryId: r.country_id, jurisdictionId: r.jurisdiction_id, kind: r.kind, domains: r.domains, names: r.names,
  description: r.description, missions: r.missions, officialUrl: r.official_url, phone: r.phone, email: r.email, postalAddress: r.postal_address,
  languages: r.languages, cost: r.cost, status: r.status, state: resourceState(r), evidenceUrl: r.evidence_url, reviewDueAt: day(r.review_due_at),
  verifiedAt: iso(r.verified_at), createdBy: r.created_by, verifiedBy: r.verified_by, lastEditedBy: r.last_edited_by, submittedAt: iso(r.submitted_at),
  publishedAt: iso(r.published_at), publishedBy: r.published_by, suspendedAt: iso(r.suspended_at), suspensionReason: r.suspension_reason,
  updatedAt: iso(r.updated_at)!,
});

async function load(ctx: Ctx, id: string): Promise<Raw> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new EditorialError("not_found", "Organisme introuvable");
  const [r] = await ctx.sql<Raw[]>`select * from content.orientation_resources where id = ${id}`;
  if (!r) throw new EditorialError("not_found", "Organisme introuvable");
  return r;
}
const READ_PERMS = ["sources.manage", "content.validate", "content.publish"] as const;
const canRead = (ctx: Ctx, r: Raw) => READ_PERMS.some((p) => canOnContent(ctx.principal, p, scopeOf(r.country_id, r.jurisdiction_id)));

/** Actions possibles pour la personne connectée (mêmes règles que la base, pour n'afficher que les boutons utiles). */
export function resourceActions(ctx: Ctx, r: ResourceRow): ResourceActions {
  const scope = scopeOf(r.countryId, r.jurisdictionId);
  const me = ctx.principal.userId;
  const can = (p: "sources.manage" | "content.validate" | "content.publish") => canOnContent(ctx.principal, p, scope);
  const live = r.state !== "withdrawn";
  const involved = me === r.createdBy || me === r.lastEditedBy;
  const dueOk = !!r.reviewDueAt && r.reviewDueAt > new Date().toISOString().slice(0, 10);
  const verify = r.state === "candidate" && can("content.validate") && !involved;
  const publish = r.state === "verified" && can("content.publish") && !involved && dueOk;
  return {
    edit: live && can("sources.manage"),
    submit: r.state === "draft" && can("sources.manage"),
    verify, unverify: (r.state === "verified" || r.state === "published") && can("content.validate"),
    publish, suspend: (r.state === "published" || r.state === "verified") && (can("content.validate") || can("content.publish")),
    resume: r.state === "suspended" && r.status === "verified" && can("content.publish") && dueOk,
    withdraw: live && (can("sources.manage") || can("content.validate") || can("content.publish")),
    fourEyes: r.state === "candidate" && can("content.validate") && involved ? "verify"
      : r.state === "verified" && can("content.publish") && involved ? "publish" : null,
  };
}

// ------------------------------------------------------------------ Écriture
export async function createResource(ctx: Ctx, input: ResourceInput): Promise<string> {
  if (!canOnContent(ctx.principal, "sources.manage", scopeOf(input.countryId, input.jurisdictionId))) return deny(ctx, "sources.manage", "orientation_resource", input.countryId);
  const f = fields(input);
  const id = await write(ctx, async (tx) => (await tx<{ id: string }[]>`
    insert into content.orientation_resources (country_id, jurisdiction_id, kind, domains, names, description, missions, official_url, phone, email,
                                               postal_address, languages, cost, created_by)
    values (${input.countryId}, ${f.jurisdiction}, ${f.kind}, ${codes(f.domains)}::text[], ${json(f.names)}::text::jsonb,
            ${json(f.description)}::text::jsonb, ${json(f.missions)}::text::jsonb, ${f.url}, ${f.phone}, ${f.email}, ${f.address},
            ${codes(f.languages)}::text[], ${f.cost}, ${ctx.principal.userId})
    returning id`)[0]!.id);
  await audit(ctx, "editorial.resource_created", "orientation_resource", id);
  return id;
}

/** Modifier le contenu : l'organisme redevient brouillon (soumission, vérification et publication à refaire). */
export async function updateResource(ctx: Ctx, id: string, input: Omit<ResourceInput, "countryId">): Promise<void> {
  const r = await load(ctx, id);
  if (!canOnContent(ctx.principal, "sources.manage", scopeOf(r.country_id, r.jurisdiction_id))) return deny(ctx, "sources.manage", "orientation_resource", id);
  const f = fields({ ...input, countryId: r.country_id });
  if (f.jurisdiction !== r.jurisdiction_id && !canOnContent(ctx.principal, "sources.manage", scopeOf(r.country_id, f.jurisdiction))) {
    return deny(ctx, "sources.manage", "orientation_resource", id);
  }
  await write(ctx, (tx) => tx`update content.orientation_resources set jurisdiction_id = ${f.jurisdiction}, kind = ${f.kind},
    domains = ${codes(f.domains)}::text[], names = ${json(f.names)}::text::jsonb, description = ${json(f.description)}::text::jsonb,
    missions = ${json(f.missions)}::text::jsonb, official_url = ${f.url}, phone = ${f.phone}, email = ${f.email}, postal_address = ${f.address},
    languages = ${codes(f.languages)}::text[], cost = ${f.cost} where id = ${id}`);
  await audit(ctx, "editorial.resource_edited", "orientation_resource", id);
}

async function step(ctx: Ctx, id: string, perms: readonly ("sources.manage" | "content.validate" | "content.publish")[], action: string,
  fn: (r: Raw) => Promise<unknown>) {
  const r = await load(ctx, id);
  const scope = scopeOf(r.country_id, r.jurisdiction_id);
  if (!perms.some((p) => canOnContent(ctx.principal, p, scope))) return deny(ctx, perms[0]!, "orientation_resource", id);
  await fn(r);
  await audit(ctx, "editorial.resource_step", "orientation_resource", id, { action });
}
const reasonOf = (reason: string) => {
  const why = reason.trim();
  if (why.length < 5 || why.length > 1000) throw new EditorialError("invalid", "Motif : 5 à 1 000 caractères");
  return why;
};

export async function submitResource(ctx: Ctx, id: string): Promise<void> {
  await step(ctx, id, ["sources.manage"], "submit", (r) => {
    if (resourceState(r) !== "draft") throw new EditorialError("invalid", "Seul un brouillon se soumet à vérification");
    return write(ctx, (tx) => tx`update content.orientation_resources set submitted_at = now(), submitted_by = ${ctx.principal.userId} where id = ${id}`);
  });
}

export async function verifyResource(ctx: Ctx, id: string, v: { evidenceUrl: string; reviewDueAt: string }): Promise<void> {
  await step(ctx, id, ["content.validate"], "verify", (r) => {
    if (resourceState(r) === "draft") throw new EditorialError("invalid", "Cet organisme est encore un brouillon : il doit d'abord être soumis");
    if ([r.created_by, r.last_edited_by, r.submitted_by].includes(ctx.principal.userId!)) {
      throw new EditorialError("forbidden", "Quatre yeux : une autre personne que celle qui a saisi ou modifié l'organisme doit le vérifier");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.reviewDueAt)) throw new EditorialError("invalid", "Date de révision au format AAAA-MM-JJ");
    return write(ctx, (tx) => tx`update content.orientation_resources set status = 'verified', evidence_url = ${https(v.evidenceUrl, "Page consultée")},
      review_due_at = ${v.reviewDueAt} where id = ${id}`);
  });
}

export async function unverifyResource(ctx: Ctx, id: string, reason: string): Promise<void> {
  const why = reasonOf(reason);
  await step(ctx, id, ["content.validate"], "unverify", () =>
    write(ctx, (tx) => tx`update content.orientation_resources set status = 'candidate' where id = ${id}`, why));
}

export async function publishResource(ctx: Ctx, id: string): Promise<void> {
  await step(ctx, id, ["content.publish"], "publish", (r) => {
    if (resourceState(r) !== "verified") throw new EditorialError("invalid", "Seul un organisme vérifié (et non publié) peut être publié");
    if ([r.created_by, r.last_edited_by].includes(ctx.principal.userId!)) {
      throw new EditorialError("forbidden", "Quatre yeux : la personne qui a saisi ou modifié l'organisme ne peut pas le publier");
    }
    return write(ctx, (tx) => tx`update content.orientation_resources set published_at = now(), published_by = ${ctx.principal.userId} where id = ${id}`);
  });
}

export async function suspendResource(ctx: Ctx, id: string, reason: string): Promise<void> {
  const why = reasonOf(reason);
  await step(ctx, id, ["content.validate", "content.publish"], "suspend", () =>
    write(ctx, (tx) => tx`update content.orientation_resources set suspended_at = now(), suspended_by = ${ctx.principal.userId}, suspension_reason = ${why} where id = ${id}`));
}

export async function resumeResource(ctx: Ctx, id: string, note: string): Promise<void> {
  const why = reasonOf(note);
  await step(ctx, id, ["content.publish"], "resume", () =>
    write(ctx, (tx) => tx`update content.orientation_resources set suspended_at = null, suspended_by = null, suspension_reason = null where id = ${id}`, why));
}

export async function withdrawResource(ctx: Ctx, id: string, reason: string): Promise<void> {
  const why = reasonOf(reason);
  await step(ctx, id, ["sources.manage", "content.validate", "content.publish"], "withdraw", () =>
    write(ctx, (tx) => tx`update content.orientation_resources set status = 'withdrawn' where id = ${id}`, why));
}

// ------------------------------------------------------------------ Lecture (atelier seulement)
export interface ResourceFilters { state?: string; country?: string; kind?: string; domain?: string; language?: string; q?: string }

/** Registre complet (tous les états) des pays où la personne peut saisir, vérifier ou publier. */
export async function listResources(ctx: Ctx, f: ResourceFilters = {}): Promise<ResourceRow[]> {
  const rows = await ctx.sql<Raw[]>`select * from content.orientation_resources order by updated_at desc`;
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) => canRead(ctx, r)).map(toRow).filter((r) =>
    (!f.state || r.state === f.state) && (!f.country || r.countryId === f.country) && (!f.kind || r.kind === f.kind)
    && (!f.domain || r.domains.includes(f.domain)) && (!f.language || r.languages.includes(f.language))
    && (!q || [...Object.values(r.names), r.officialUrl, ...Object.values(r.missions ?? {})].some((s) => s.toLowerCase().includes(q))));
}

/** Fiche complète d'un organisme, avec son historique et les actions possibles. Refusée hors périmètre. */
export async function resourceDetail(ctx: Ctx, id: string): Promise<{ resource: ResourceRow; history: ResourceEvent[]; actions: ResourceActions; people: Record<string, string | null> }> {
  const r = await load(ctx, id);
  if (!canRead(ctx, r)) return deny(ctx, "sources.manage", "orientation_resource", id);
  const resource = toRow(r);
  const history = await ctx.sql<{ id: number; at: Date | string; kind: string; actor_name: string | null; note: string | null; changes: Record<string, unknown> | null }[]>`
    select h.id, h.at, h.kind, nullif(u.name, '') as actor_name, h.note, h.changes
    from private.orientation_resource_history h left join private.users u on u.id = h.actor_id
    where h.resource_id = ${id} order by h.id desc limit 200`;
  const ids = [r.created_by, r.verified_by, r.last_edited_by, r.published_by, r.submitted_by, r.suspended_by].filter((x): x is string => !!x);
  const names = ids.length ? await ctx.sql<{ id: string; name: string | null }[]>`select id, nullif(name, '') as name from private.users where id::text = any(${`{${[...new Set(ids)].join(",")}}`}::text[])` : [];
  return {
    resource,
    history: history.map((h) => ({ id: h.id, at: iso(h.at)!, kind: h.kind, actorName: h.actor_name, note: h.note, changes: h.changes })),
    actions: resourceActions(ctx, resource),
    people: Object.fromEntries(names.map((n) => [n.id, n.name])),
  };
}
