import { activeGrants, can } from "@loi-claire/auth";
import type { Permission } from "@loi-claire/db/rbac";
import { canOnContent } from "./rules.ts";
import { EditorialError, _internal, contentScope, type Ctx } from "./service.ts";

/**
 * Réseau de professionnels du droit et organisation du travail (lot 5).
 *
 * - Une qualification déclarée n'est JAMAIS présentée comme vérifiée : seul un contrôle enregistré par une autre
 *   personne habilitée, preuve à l'appui, rend un profil « vérifié », pour trois ans au plus.
 * - Les coordonnées professionnelles et l'historique de vérification ne sont visibles que des personnes habilitées
 *   (professionals.read) du pays, ou de la personne elle-même. Rien de tout cela n'est public ni transmis à Lawgan.
 * - Les affectations s'appuient sur le circuit du lot 4 : elles ne donnent aucun droit supplémentaire.
 * Toutes les règles sont revérifiées par la base (migration 0009).
 */
const { write, audit, userId, deny } = _internal;

export const FUNCTIONS = ["legal_writer", "legal_reviewer", "legal_validator", "editorial_lead", "jurisdiction_admin"] as const;
export type ProfessionalFunction = (typeof FUNCTIONS)[number];
/** Professions DÉCLARÉES (0012 : médiateur et expert ajoutés). Aucune ne vaut titre vérifié : voir les qualifications. */
export const PROFESSIONS = ["lawyer", "notary", "bailiff", "magistrate", "academic", "in_house_jurist", "jurist", "law_graduate", "mediator", "expert", "other"] as const;
export const VERIFICATION_STATUSES = ["declared", "under_review", "verified", "rejected", "expired", "suspended"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export const DOCUMENT_KINDS = ["identity", "diploma", "bar_register", "notary_register", "bailiff_register", "employer_attestation", "appointment_act", "other"] as const;
export const DOCUMENT_OUTCOMES = ["conform", "not_conform", "illegible", "expired"] as const;
export const VERIFICATION_ACTIONS = ["start_review", "verify", "reject", "suspend", "expire", "note"] as const;
export const EVIDENCE_KINDS = ["official_register", "document_seen", "employer_attestation", "other"] as const;
export const WORK_LANGUAGES = ["fr", "nl", "en", "de"] as const;
export const ASSIGNMENT_KINDS = ["writing", "source_check", "legal_review", "legal_validation", "translation"] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];
export const ASSIGNMENT_STATUSES = ["open", "in_progress", "done", "cancelled", "reassigned"] as const;

/**
 * Pièces à contrôler selon la profession déclarée (guide pour la personne qui vérifie ; rien n'est conservé en copie).
 * Le registre officiel (ex. tableau de l'Ordre des avocats) est la preuve la plus forte quand il existe.
 */
export const REQUIRED_EVIDENCE: Record<(typeof PROFESSIONS)[number], (typeof DOCUMENT_KINDS)[number][]> = {
  lawyer: ["identity", "bar_register"],
  notary: ["identity", "notary_register"],
  bailiff: ["identity", "bailiff_register"],
  magistrate: ["identity", "appointment_act"],
  academic: ["identity", "diploma", "employer_attestation"],
  in_house_jurist: ["identity", "diploma", "employer_attestation"],
  jurist: ["identity", "diploma"],
  law_graduate: ["identity", "diploma"],
  // Médiateur et expert : le titre se prouve par une qualification reconnue (registre officiel), pas par une copie.
  mediator: ["identity"],
  expert: ["identity", "diploma"],
  other: ["identity", "diploma"],
};

/** Permission exigée de la personne affectée (miroir de private.assignment_permission). */
export function assignmentPermission(kind: AssignmentKind): Permission {
  return kind === "legal_validation" ? "content.validate" : kind === "source_check" || kind === "legal_review" ? "content.review" : "content.edit";
}

const day = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
const clean = (s: unknown, max: number) => String(s ?? "").trim().slice(0, max);

/** Le profil est-il vérifié maintenant (et pas seulement « déclaré ») ? */
export function isVerifiedNow(p: { verificationStatus: string; accountStatus: string; verificationExpiresOn: string | null }, today = new Date().toISOString().slice(0, 10)): boolean {
  return p.verificationStatus === "verified" && p.accountStatus === "active" && !!p.verificationExpiresOn && p.verificationExpiresOn >= today;
}

// ------------------------------------------------------------------ Périmètre de lecture des profils
interface ProfileScope { countryId: string; jurisdictionIds: string[]; userId: string }

/** Lecture d'un profil : la personne elle-même, ou professionals.read sur le pays (ou sur TOUTES les juridictions du profil). */
function canReadProfile(ctx: Ctx, p: ProfileScope, perm: Permission = "professionals.read"): boolean {
  if (p.userId === ctx.principal.userId) return true;
  return canOnContent(ctx.principal, perm, { countryId: p.countryId, jurisdictionIds: p.jurisdictionIds });
}

export interface ProfileInput {
  countryId: string;
  firstName: string;
  lastName: string;
  function: ProfessionalFunction;
  profession: (typeof PROFESSIONS)[number];
  declaredQualifications?: string;
  registerReference?: string;
  organisation?: string;
  specialties?: string[];
  workLanguages?: string[];
  professionalEmail?: string | null;
  professionalPhone?: string | null;
}

function normalizeInput(i: ProfileInput) {
  if (!FUNCTIONS.includes(i.function)) throw new EditorialError("invalid", "Fonction inconnue");
  if (!PROFESSIONS.includes(i.profession)) throw new EditorialError("invalid", "Profession inconnue");
  const firstName = clean(i.firstName, 100);
  const lastName = clean(i.lastName, 100);
  if (!firstName || !lastName) throw new EditorialError("invalid", "Prénom et nom sont obligatoires");
  return {
    country_id: i.countryId, first_name: firstName, last_name: lastName, function: i.function, profession: i.profession,
    declared_qualifications: clean(i.declaredQualifications, 3000), register_reference: clean(i.registerReference, 300),
    organisation: clean(i.organisation, 200),
    specialties: (i.specialties ?? []).map((s) => clean(s, 80)).filter(Boolean).slice(0, 20),
    work_languages: (i.workLanguages ?? []).filter((l) => (WORK_LANGUAGES as readonly string[]).includes(l)),
    professional_email: clean(i.professionalEmail, 200) || null,
    professional_phone: clean(i.professionalPhone, 25) || null,
  };
}

/**
 * Crée ou met à jour un profil. Pour soi-même : toujours possible (c'est une déclaration). Pour une autre personne :
 * professionals.manage sur ce pays. Le statut de vérification n'est jamais modifiable ici.
 */
export async function saveProfile(ctx: Ctx, forUserId: string, input: ProfileInput): Promise<string> {
  const me = userId(ctx);
  const v = normalizeInput(input);
  if (forUserId !== me && !can(ctx.principal, "professionals.manage", { countryId: input.countryId })) {
    const [existing] = await ctx.sql<{ jurisdiction_ids: string[] }[]>`
      select private.profile_jurisdiction_ids(id) as jurisdiction_ids from private.professional_profiles where user_id = ${forUserId} and country_id = ${input.countryId}`;
    if (!existing || !canOnContent(ctx.principal, "professionals.manage", { countryId: input.countryId, jurisdictionIds: existing.jurisdiction_ids })) {
      return deny(ctx, "professionals.manage", "professional_profile", forUserId);
    }
  }
  const id = await write(ctx, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into private.professional_profiles ${tx({ user_id: forUserId, ...v })}
      on conflict (user_id, country_id) do update set
        first_name = excluded.first_name, last_name = excluded.last_name, function = excluded.function, profession = excluded.profession,
        declared_qualifications = excluded.declared_qualifications, register_reference = excluded.register_reference,
        organisation = excluded.organisation, specialties = excluded.specialties, work_languages = excluded.work_languages,
        professional_email = excluded.professional_email, professional_phone = excluded.professional_phone
      returning id`;
    return row!.id;
  });
  await audit(ctx, "network.profile_saved", "professional_profile", id, { kind: forUserId === me ? "self" : "manager" });
  return id;
}

export interface ProfileSummary {
  id: string; userId: string; countryId: string; countryIso2: string; firstName: string; lastName: string; function: ProfessionalFunction;
  profession: string; specialties: string[]; workLanguages: string[]; jurisdictions: { id: string; code: string; names: Record<string, string> }[];
  verificationStatus: VerificationStatus; verifiedAt: string | null; verificationExpiresOn: string | null; lastCheckedAt: string | null;
  accountStatus: "active" | "paused" | "left"; verifiedNow: boolean;
}

const PROFILE_COLUMNS = (sql: Ctx["sql"]) => sql`
  p.id, p.user_id, p.country_id, c.iso2, p.first_name, p.last_name, p.function, p.profession, p.specialties, p.work_languages,
  p.verification_status, p.verified_at, p.verification_expires_on, p.last_checked_at, p.account_status,
  coalesce((select json_agg(json_build_object('id', j.id, 'code', j.code, 'names', j.names) order by j.code)
              from private.professional_jurisdictions pj join content.jurisdictions j on j.id = pj.jurisdiction_id where pj.profile_id = p.id), '[]') as jurisdictions`;

function toSummary(r: Record<string, any>): ProfileSummary {
  const s = {
    id: r.id, userId: r.user_id, countryId: r.country_id, countryIso2: r.iso2, firstName: r.first_name, lastName: r.last_name,
    function: r.function, profession: r.profession, specialties: r.specialties, workLanguages: r.work_languages, jurisdictions: r.jurisdictions,
    verificationStatus: r.verification_status, verifiedAt: iso(r.verified_at), verificationExpiresOn: day(r.verification_expires_on),
    lastCheckedAt: iso(r.last_checked_at), accountStatus: r.account_status, verifiedNow: false,
  } as ProfileSummary;
  s.verifiedNow = isVerifiedNow(s);
  return s;
}

/** Liste des profils visibles par la personne (pays et juridictions de ses droits professionals.read). */
export async function listProfiles(ctx: Ctx, f: { countryId?: string; status?: string; fn?: string } = {}): Promise<ProfileSummary[]> {
  userId(ctx);
  const rows = await ctx.sql<Record<string, any>[]>`
    select ${PROFILE_COLUMNS(ctx.sql)}, private.profile_jurisdiction_ids(p.id) as jurisdiction_ids
      from private.professional_profiles p join content.countries c on c.id = p.country_id
     where (${f.countryId ?? null}::uuid is null or p.country_id = ${f.countryId ?? null})
       and (${f.status ?? null}::text is null or p.verification_status = ${f.status ?? null})
       and (${f.fn ?? null}::text is null or p.function = ${f.fn ?? null})
     order by p.last_name, p.first_name`;
  return rows
    .filter((r) => canReadProfile(ctx, { countryId: r.country_id, jurisdictionIds: r.jurisdiction_ids, userId: r.user_id }))
    .map(toSummary);
}

export interface ProfileDetail extends ProfileSummary {
  declaredQualifications: string; registerReference: string; organisation: string;
  professionalEmail: string | null; professionalPhone: string | null;
  verifiedByName: string | null;
  requiredEvidence: string[];
  documents: { kind: string; description: string; outcome: string; seenAt: string; seenByName: string }[];
  events: { action: string; evidenceKind: string | null; evidenceReference: string; registerUrl: string | null; validUntil: string | null; comment: string; at: string; byName: string }[];
  canManage: boolean; canVerify: boolean; isSelf: boolean;
}

const nameOf = (r: { first_name?: string | null; last_name?: string | null; name?: string | null }) =>
  r.first_name ? `${r.first_name} ${r.last_name ?? ""}`.trim() : r.name || "Membre de l'équipe";

export async function profileDetail(ctx: Ctx, profileId: string): Promise<ProfileDetail> {
  const me = userId(ctx);
  const [r] = await ctx.sql<Record<string, any>[]>`
    select ${PROFILE_COLUMNS(ctx.sql)}, private.profile_jurisdiction_ids(p.id) as jurisdiction_ids,
           p.declared_qualifications, p.register_reference, p.organisation, p.professional_email, p.professional_phone,
           vu.name as v_name, vp.first_name as v_first, vp.last_name as v_last
      from private.professional_profiles p join content.countries c on c.id = p.country_id
      left join private.users vu on vu.id = p.verified_by
      left join private.professional_profiles vp on vp.user_id = p.verified_by and vp.country_id = p.country_id
     where p.id = ${profileId}`;
  if (!r) throw new EditorialError("not_found", "Profil introuvable");
  const scope = { countryId: r.country_id as string, jurisdictionIds: r.jurisdiction_ids as string[], userId: r.user_id as string };
  if (!canReadProfile(ctx, scope)) return deny(ctx, "professionals.read", "professional_profile", profileId);
  const docs = await ctx.sql<Record<string, any>[]>`
    select d.kind, d.description, d.outcome, d.seen_at, u.name, pp.first_name, pp.last_name
      from private.professional_documents d join private.users u on u.id = d.seen_by
      left join private.professional_profiles pp on pp.user_id = d.seen_by and pp.country_id = ${scope.countryId}
     where d.profile_id = ${profileId} order by d.seen_at desc`;
  const events = await ctx.sql<Record<string, any>[]>`
    select e.action, e.evidence_kind, e.evidence_reference, e.register_url, e.valid_until, e.comment, e.created_at, u.name, pp.first_name, pp.last_name
      from private.professional_verification_events e join private.users u on u.id = e.checked_by
      left join private.professional_profiles pp on pp.user_id = e.checked_by and pp.country_id = ${scope.countryId}
     where e.profile_id = ${profileId} order by e.created_at desc`;
  const isSelf = scope.userId === me;
  return {
    ...toSummary(r),
    declaredQualifications: r.declared_qualifications, registerReference: r.register_reference, organisation: r.organisation,
    professionalEmail: r.professional_email, professionalPhone: r.professional_phone,
    verifiedByName: r.v_name || r.v_first ? nameOf({ first_name: r.v_first, last_name: r.v_last, name: r.v_name }) : null,
    requiredEvidence: REQUIRED_EVIDENCE[r.profession as (typeof PROFESSIONS)[number]] ?? [],
    documents: docs.map((d) => ({ kind: d.kind, description: d.description, outcome: d.outcome, seenAt: iso(d.seen_at)!, seenByName: nameOf(d) })),
    events: events.map((e) => ({
      action: e.action, evidenceKind: e.evidence_kind, evidenceReference: e.evidence_reference, registerUrl: e.register_url,
      validUntil: day(e.valid_until), comment: e.comment, at: iso(e.created_at)!, byName: nameOf(e),
    })),
    canManage: !isSelf && canOnContent(ctx.principal, "professionals.manage", scope),
    canVerify: !isSelf && canOnContent(ctx.principal, "professionals.verify", scope),
    isSelf,
  };
}

export async function myProfiles(ctx: Ctx): Promise<ProfileSummary[]> {
  const me = userId(ctx);
  const rows = await ctx.sql<Record<string, any>[]>`
    select ${PROFILE_COLUMNS(ctx.sql)} from private.professional_profiles p join content.countries c on c.id = p.country_id
     where p.user_id = ${me} order by c.iso2`;
  return rows.map(toSummary);
}

async function profileScope(ctx: Ctx, profileId: string) {
  const [p] = await ctx.sql<{ country_id: string; jurisdiction_ids: string[]; user_id: string }[]>`
    select country_id, private.profile_jurisdiction_ids(id) as jurisdiction_ids, user_id from private.professional_profiles where id = ${profileId}`;
  if (!p) throw new EditorialError("not_found", "Profil introuvable");
  return { countryId: p.country_id, jurisdictionIds: p.jurisdiction_ids, userId: p.user_id };
}

export async function addProfileJurisdiction(ctx: Ctx, profileId: string, jurisdictionId: string): Promise<void> {
  const s = await profileScope(ctx, profileId);
  const self = s.userId === ctx.principal.userId;
  const manager = can(ctx.principal, "professionals.manage", { countryId: s.countryId })
    || (s.jurisdictionIds.length > 0 && canOnContent(ctx.principal, "professionals.manage", { countryId: s.countryId, jurisdictionIds: [...s.jurisdictionIds, jurisdictionId] }));
  if (!self && !manager) return deny(ctx, "professionals.manage", "professional_profile", profileId);
  await write(ctx, (tx) => tx`insert into private.professional_jurisdictions (profile_id, jurisdiction_id) values (${profileId}, ${jurisdictionId})
                              on conflict do nothing`);
  await audit(ctx, "network.jurisdiction_added", "professional_profile", profileId, { jurisdictionId });
}

export async function recordDocument(ctx: Ctx, profileId: string, d: { kind: (typeof DOCUMENT_KINDS)[number]; outcome: (typeof DOCUMENT_OUTCOMES)[number]; description?: string }): Promise<void> {
  const s = await profileScope(ctx, profileId);
  if (s.userId === ctx.principal.userId) throw new EditorialError("forbidden", "Personne ne contrôle ses propres pièces");
  if (!canOnContent(ctx.principal, "professionals.verify", s)) return deny(ctx, "professionals.verify", "professional_profile", profileId);
  if (!DOCUMENT_KINDS.includes(d.kind) || !DOCUMENT_OUTCOMES.includes(d.outcome)) throw new EditorialError("invalid", "Pièce ou résultat inconnu");
  const me = userId(ctx);
  await write(ctx, (tx) => tx`insert into private.professional_documents (profile_id, kind, description, seen_by, outcome)
                              values (${profileId}, ${d.kind}, ${clean(d.description, 500)}, ${me}, ${d.outcome})`);
  await audit(ctx, "network.document_recorded", "professional_profile", profileId, { kind: d.kind, outcome: d.outcome });
}

export interface VerificationInput {
  action: (typeof VERIFICATION_ACTIONS)[number];
  evidenceKind?: (typeof EVIDENCE_KINDS)[number] | null;
  evidenceReference?: string;
  registerUrl?: string | null;
  validUntil?: string | null;
  comment?: string;
}

export async function recordVerification(ctx: Ctx, profileId: string, v: VerificationInput): Promise<void> {
  const s = await profileScope(ctx, profileId);
  if (s.userId === ctx.principal.userId) throw new EditorialError("forbidden", "Personne ne vérifie ses propres qualifications");
  if (!canOnContent(ctx.principal, "professionals.verify", s)) return deny(ctx, "professionals.verify", "professional_profile", profileId);
  if (!VERIFICATION_ACTIONS.includes(v.action)) throw new EditorialError("invalid", "Action inconnue");
  if (v.evidenceKind && !EVIDENCE_KINDS.includes(v.evidenceKind)) throw new EditorialError("invalid", "Type de preuve inconnu");
  if (v.action === "verify") {
    // Une vérification n'est jamais « déclarative » : au moins une pièce conforme vue, ou un registre officiel consulté.
    const n = (await ctx.sql<{ n: number }[]>`select count(*)::int as n from private.professional_documents where profile_id = ${profileId} and outcome = 'conform'`)[0]!.n;
    if (n === 0 && v.evidenceKind !== "official_register") {
      throw new EditorialError("invalid", "Vérification impossible sans pièce conforme enregistrée ou registre officiel consulté");
    }
  }
  const me = userId(ctx);
  await write(ctx, (tx) => tx`
    insert into private.professional_verification_events (profile_id, checked_by, action, evidence_kind, evidence_reference, register_url, valid_until, comment)
    values (${profileId}, ${me}, ${v.action}, ${v.evidenceKind ?? null}, ${clean(v.evidenceReference, 500)}, ${clean(v.registerUrl, 500) || null},
            ${v.validUntil || null}, ${clean(v.comment, 2000)})`);
  await audit(ctx, "network.verification_recorded", "professional_profile", profileId, { action: v.action });
}

export async function setParticipation(ctx: Ctx, profileId: string, status: "active" | "paused" | "left"): Promise<void> {
  const s = await profileScope(ctx, profileId);
  const self = s.userId === ctx.principal.userId;
  if (!(self && status === "left") && !canOnContent(ctx.principal, "professionals.manage", s)) return deny(ctx, "professionals.manage", "professional_profile", profileId);
  await write(ctx, (tx) => tx`update private.professional_profiles set account_status = ${status} where id = ${profileId}`);
  await audit(ctx, "network.participation_changed", "professional_profile", profileId, { status });
}

/** Comptes internes du pays sans profil : la personne qui gère le réseau peut leur ouvrir un profil. */
export async function teamMembersWithoutProfile(ctx: Ctx, countryId: string): Promise<{ userId: string; name: string; roles: string[] }[]> {
  if (!can(ctx.principal, "professionals.manage", { countryId })) return [];
  const rows = await ctx.sql<{ user_id: string; name: string | null; roles: string[] }[]>`
    select ur.user_id, u.name, array_agg(distinct ur.role_key order by ur.role_key) as roles
      from private.user_roles ur join private.users u on u.id = ur.user_id join private.roles r on r.key = ur.role_key
     where r.internal and (ur.country_id = ${countryId} or r.scope = 'global')
       and not exists (select 1 from private.professional_profiles p where p.user_id = ur.user_id and p.country_id = ${countryId})
     group by ur.user_id, u.name order by u.name`;
  return rows.map((r) => ({ userId: r.user_id, name: r.name || "Membre de l'équipe", roles: r.roles }));
}

/** Synthèse honnête pour l'affichage : combien de profils réellement vérifiés aujourd'hui. */
export async function networkCounts(ctx: Ctx): Promise<{ countryId: string; iso2: string; verified: number; pending: number; total: number }[]> {
  const list = await listProfiles(ctx);
  const by = new Map<string, { countryId: string; iso2: string; verified: number; pending: number; total: number }>();
  for (const p of list) {
    const e = by.get(p.countryId) ?? { countryId: p.countryId, iso2: p.countryIso2, verified: 0, pending: 0, total: 0 };
    e.total++;
    if (p.verifiedNow) e.verified++;
    else if (p.verificationStatus === "declared" || p.verificationStatus === "under_review") e.pending++;
    by.set(p.countryId, e);
  }
  return [...by.values()];
}

// ------------------------------------------------------------------ Affectations
export interface AssignmentRow {
  id: string; contentId: string; contentSlug: string; title: string | null; countryIso2: string; versionId: string | null; versionNo: number | null;
  language: string | null; kind: AssignmentKind; assigneeId: string; assigneeName: string; assignedByName: string; priority: number;
  dueOn: string | null; status: (typeof ASSIGNMENT_STATUSES)[number]; instructions: string; overdue: boolean; createdAt: string; closedAt: string | null;
}

const ASSIGNMENT_SELECT = (sql: Ctx["sql"]) => sql`
  select a.id, a.content_id, c.slug, co.iso2, a.version_id, v.version_no, v.language_code, a.kind, a.assignee_id, a.priority, a.due_on, a.status,
         a.instructions, a.created_at, a.closed_at, c.country_id, content.content_jurisdiction_ids(c.id) as jurisdiction_ids,
         coalesce(v.title, (select v2.title from content.legal_content_versions v2 where v2.content_id = c.id order by (v2.language_code = 'fr') desc, v2.version_no desc limit 1)) as title,
         (a.status in ('open', 'in_progress') and a.due_on < current_date) as overdue,
         ua.name as assignee_user, pa.first_name as assignee_first, pa.last_name as assignee_last,
         ub.name as by_user, pb.first_name as by_first, pb.last_name as by_last
    from private.editorial_assignments a
    join content.legal_contents c on c.id = a.content_id
    join content.countries co on co.id = c.country_id
    left join content.legal_content_versions v on v.id = a.version_id
    join private.users ua on ua.id = a.assignee_id
    left join private.professional_profiles pa on pa.user_id = a.assignee_id and pa.country_id = c.country_id
    join private.users ub on ub.id = a.assigned_by
    left join private.professional_profiles pb on pb.user_id = a.assigned_by and pb.country_id = c.country_id`;

function toAssignment(r: Record<string, any>): AssignmentRow {
  return {
    id: r.id, contentId: r.content_id, contentSlug: r.slug, title: r.title, countryIso2: r.iso2, versionId: r.version_id, versionNo: r.version_no,
    language: r.language_code, kind: r.kind, assigneeId: r.assignee_id, priority: r.priority, dueOn: day(r.due_on), status: r.status,
    instructions: r.instructions, overdue: r.overdue, createdAt: iso(r.created_at)!, closedAt: iso(r.closed_at),
    assigneeName: nameOf({ first_name: r.assignee_first, last_name: r.assignee_last, name: r.assignee_user }),
    assignedByName: nameOf({ first_name: r.by_first, last_name: r.by_last, name: r.by_user }),
  };
}

const ORDER = (sql: Ctx["sql"]) => sql`order by (a.status in ('open', 'in_progress')) desc, (a.due_on < current_date) desc, a.priority, a.due_on nulls last, a.created_at`;

/** « Mes dossiers » : ce qui m'est affecté (ouvert d'abord, retards en tête). */
export async function myAssignments(ctx: Ctx, opts: { includeClosed?: boolean } = {}): Promise<AssignmentRow[]> {
  const me = userId(ctx);
  const rows = await ctx.sql<Record<string, any>[]>`
    ${ASSIGNMENT_SELECT(ctx.sql)} where a.assignee_id = ${me} and (${opts.includeClosed ?? false} or a.status in ('open', 'in_progress')) ${ORDER(ctx.sql)} limit 200`;
  return rows.map(toAssignment);
}

/** Vue d'organisation : affectations des fiches que la personne peut organiser (assignments.manage). */
export async function assignmentBoard(ctx: Ctx, f: { status?: "open" | "closed" | "overdue"; countryId?: string } = {}): Promise<AssignmentRow[]> {
  userId(ctx);
  const rows = await ctx.sql<Record<string, any>[]>`
    ${ASSIGNMENT_SELECT(ctx.sql)}
     where (${f.countryId ?? null}::uuid is null or c.country_id = ${f.countryId ?? null})
       and (${f.status ?? "open"} = 'closed' and a.status not in ('open', 'in_progress')
            or ${f.status ?? "open"} = 'open' and a.status in ('open', 'in_progress')
            or ${f.status ?? "open"} = 'overdue' and a.status in ('open', 'in_progress') and a.due_on < current_date)
     ${ORDER(ctx.sql)} limit 500`;
  return rows
    .filter((r) => canOnContent(ctx.principal, "assignments.manage", { countryId: r.country_id, jurisdictionIds: r.jurisdiction_ids }))
    .map(toAssignment);
}

/** Affectations d'une fiche (pour sa page) : visibles de qui peut lire les fiches non publiées de ce périmètre. */
export async function contentAssignments(ctx: Ctx, contentId: string): Promise<{ rows: AssignmentRow[]; history: { assignmentId: string; action: string; at: string; byName: string; detail: Record<string, unknown> }[] }> {
  const scope = await contentScope(ctx.sql, contentId);
  if (!canOnContent(ctx.principal, "content.read_unpublished", scope)) return deny(ctx, "content.read_unpublished", "legal_content", contentId);
  const rows = await ctx.sql<Record<string, any>[]>`${ASSIGNMENT_SELECT(ctx.sql)} where a.content_id = ${contentId} ${ORDER(ctx.sql)}`;
  const history = await ctx.sql<Record<string, any>[]>`
    select e.assignment_id, e.action, e.created_at, e.detail, u.name, p.first_name, p.last_name
      from private.assignment_events e join private.editorial_assignments a on a.id = e.assignment_id
      left join private.users u on u.id = e.actor_id
      left join private.professional_profiles p on p.user_id = e.actor_id and p.country_id = ${scope.countryId}
     where a.content_id = ${contentId} order by e.created_at desc limit 100`;
  return {
    rows: rows.map(toAssignment),
    history: history.map((h) => ({ assignmentId: h.assignment_id, action: h.action, at: iso(h.created_at)!, detail: h.detail,
      byName: h.name || h.first_name ? nameOf(h) : "Circuit éditorial (clôture automatique)" })),
  };
}

/**
 * Personnes à qui ce travail peut être confié : elles ont DÉJÀ la permission requise sur ce pays et ces juridictions
 * (profil vérifié compris pour la relecture et la validation) et ne sont pas l'auteur de la version à relire.
 */
export async function assignablePeople(ctx: Ctx, contentId: string, kind: AssignmentKind, versionId?: string | null): Promise<{ userId: string; name: string; verified: boolean }[]> {
  const scope = await contentScope(ctx.sql, contentId);
  if (!canOnContent(ctx.principal, "assignments.manage", scope)) return [];
  const perm = assignmentPermission(kind);
  const rows = await ctx.sql<{ user_id: string; name: string | null; first_name: string | null; last_name: string | null; verified: boolean }[]>`
    select distinct u.id as user_id, u.name, p.first_name, p.last_name, coalesce(private.professional_verified(u.id, ${scope.countryId}), false) as verified
      from private.users u
      left join private.professional_profiles p on p.user_id = u.id and p.country_id = ${scope.countryId}
     where private.actor_can_content(u.id, ${perm}, ${contentId})
       and (${versionId ?? null}::uuid is null or ${kind} in ('writing', 'translation')
            or u.id is distinct from (select author_id from content.legal_content_versions where id = ${versionId ?? null}))
     order by p.last_name nulls last, u.name`;
  return rows.map((r) => ({ userId: r.user_id, name: nameOf(r), verified: r.verified }));
}

export interface NewAssignment {
  contentId: string; versionId?: string | null; kind: AssignmentKind; assigneeId: string; priority?: number; dueOn?: string | null; instructions?: string;
}

export async function createAssignment(ctx: Ctx, a: NewAssignment): Promise<string> {
  const me = userId(ctx);
  const scope = await contentScope(ctx.sql, a.contentId);
  if (!canOnContent(ctx.principal, "assignments.manage", scope)) return deny(ctx, "assignments.manage", "legal_content", a.contentId);
  if (!ASSIGNMENT_KINDS.includes(a.kind)) throw new EditorialError("invalid", "Type de travail inconnu");
  const priority = Math.min(3, Math.max(1, Math.round(a.priority ?? 2)));
  const id = await write(ctx, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into private.editorial_assignments (content_id, version_id, kind, assignee_id, assigned_by, priority, due_on, instructions)
      values (${a.contentId}, ${a.versionId ?? null}, ${a.kind}, ${a.assigneeId}, ${me}, ${priority}, ${a.dueOn || null}, ${clean(a.instructions, 2000)})
      returning id`;
    return row!.id;
  });
  await audit(ctx, "network.assignment_created", "legal_content", a.contentId, { kind: a.kind, priority });
  return id;
}

async function assignmentFacts(ctx: Ctx, id: string) {
  const [a] = await ctx.sql<{ content_id: string; assignee_id: string; status: string; kind: AssignmentKind; version_id: string | null; priority: number; due_on: unknown; instructions: string }[]>`
    select content_id, assignee_id, status, kind, version_id, priority, due_on, instructions from private.editorial_assignments where id = ${id}`;
  if (!a) throw new EditorialError("not_found", "Affectation introuvable");
  return a;
}

export async function updateAssignment(ctx: Ctx, id: string, patch: { status?: "in_progress" | "done" | "cancelled"; priority?: number; dueOn?: string | null }): Promise<void> {
  const a = await assignmentFacts(ctx, id);
  const scope = await contentScope(ctx.sql, a.content_id);
  const manager = canOnContent(ctx.principal, "assignments.manage", scope);
  const self = a.assignee_id === ctx.principal.userId;
  if (!manager && !(self && (patch.status === "in_progress" || patch.status === "done") && patch.priority === undefined && patch.dueOn === undefined)) {
    return deny(ctx, "assignments.manage", "legal_content", a.content_id);
  }
  await write(ctx, async (tx) => {
    if (patch.priority !== undefined) await tx`update private.editorial_assignments set priority = ${Math.min(3, Math.max(1, Math.round(patch.priority)))} where id = ${id}`;
    if (patch.dueOn !== undefined) await tx`update private.editorial_assignments set due_on = ${patch.dueOn || null} where id = ${id}`;
    if (patch.status) await tx`update private.editorial_assignments set status = ${patch.status} where id = ${id}`;
  });
  await audit(ctx, "network.assignment_updated", "legal_content", a.content_id, { status: patch.status ?? null, priority: patch.priority ?? null });
}

/** Réaffecter : l'affectation actuelle est close (« réaffectée ») et une nouvelle est créée, liée à la précédente. */
export async function reassign(ctx: Ctx, id: string, newAssigneeId: string, note?: string): Promise<string> {
  const me = userId(ctx);
  const a = await assignmentFacts(ctx, id);
  const scope = await contentScope(ctx.sql, a.content_id);
  if (!canOnContent(ctx.principal, "assignments.manage", scope)) return deny(ctx, "assignments.manage", "legal_content", a.content_id);
  if (newAssigneeId === a.assignee_id) throw new EditorialError("invalid", "Choisir une autre personne");
  const newId = await write(ctx, async (tx) => {
    await tx`update private.editorial_assignments set status = 'reassigned' where id = ${id}`;
    const [row] = await tx<{ id: string }[]>`
      insert into private.editorial_assignments (content_id, version_id, kind, assignee_id, assigned_by, priority, due_on, instructions, replaces_id)
      values (${a.content_id}, ${a.version_id}, ${a.kind}, ${newAssigneeId}, ${me}, ${a.priority},
              ${day(a.due_on) && day(a.due_on)! >= new Date().toISOString().slice(0, 10) ? day(a.due_on) : null},
              ${clean(note ? `${a.instructions}\n${note}` : a.instructions, 2000)}, ${id})
      returning id`;
    return row!.id;
  });
  await audit(ctx, "network.assignment_reassigned", "legal_content", a.content_id, { kind: a.kind });
  return newId;
}

/** Historique de contribution de la personne connectée (rédaction, relectures, contrôles, affectations menées à bien). */
export async function myContributions(ctx: Ctx): Promise<{ at: string; kind: string; detail: string; contentId: string; title: string | null }[]> {
  const me = userId(ctx);
  const rows = await ctx.sql<{ at: Date; kind: string; detail: string; content_id: string; title: string | null }[]>`
    select x.at, x.kind, x.detail, x.content_id,
           (select v2.title from content.legal_content_versions v2 where v2.content_id = x.content_id order by (v2.language_code = 'fr') desc, v2.version_no desc limit 1) as title
      from (
        select e.at, 'status' as kind, coalesce(e.to_status, e.kind) as detail, e.content_id from private.editorial_events e where e.actor_id = ${me}
        union all
        select r.created_at, 'review', r.kind || ':' || r.decision, v.content_id from private.editorial_reviews r
          join content.legal_content_versions v on v.id = r.version_id where r.reviewer_id = ${me}
        union all
        select a.closed_at, 'assignment', a.kind, a.content_id from private.editorial_assignments a where a.assignee_id = ${me} and a.status = 'done'
      ) x
     order by x.at desc limit 200`;
  return rows.map((r) => ({ at: iso(r.at)!, kind: r.kind, detail: r.detail, contentId: r.content_id, title: r.title }));
}

/** Qui peut voir l'espace réseau (pour la navigation). */
export function networkAccess(ctx: Pick<Ctx, "principal">) {
  const has = (perm: Permission) => activeGrants(ctx.principal).some((g) => g.permissions.has(perm));
  return { read: has("professionals.read"), manage: has("professionals.manage"), verify: has("professionals.verify"), assign: has("assignments.manage") };
}


// ------------------------------------------------------------------ Qualifications reconnues (0012)
/**
 * Médiation et expertise. « Médiateur agréé » et « expert judiciaire inscrit » ne sont affichés comme vérifiés
 * qu'après contrôle du registre officiel (Commission fédérale de médiation ; Registre national des experts
 * judiciaires) par une autre personne habilitée. Un expert privé ne se réclame jamais d'un registre officiel.
 * Règles revérifiées par la base (migration 0012).
 */
export const CREDENTIAL_KINDS = ["mediator", "judicial_expert", "private_expert"] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];
export const RECOGNITION_BODIES = ["federal_mediation_commission", "national_register_judicial_experts", "other", "none"] as const;
export type RecognitionBody = (typeof RECOGNITION_BODIES)[number];
export const CREDENTIAL_ACTIONS = ["start_review", "verify", "to_confirm", "reject", "suspend", "expire", "note"] as const;
export const CREDENTIAL_EVIDENCE = ["official_register", "document_seen", "other"] as const;
/** Organismes admis selon le type (miroir de la contrainte credentials_body_ck). */
export const BODIES_FOR: Record<CredentialKind, readonly RecognitionBody[]> = {
  mediator: ["federal_mediation_commission", "other", "none"],
  judicial_expert: ["national_register_judicial_experts"],
  private_expert: ["other", "none"],
};
/** Organismes dont la reconnaissance ne se vérifie que sur registre officiel. */
export const OFFICIAL_REGISTER_BODIES: readonly RecognitionBody[] = ["federal_mediation_commission", "national_register_judicial_experts"];

export interface CredentialInput {
  kind: CredentialKind;
  recognitionBody: RecognitionBody;
  specialty?: string;
  jurisdictionId?: string | null;
  territoryNote?: string;
  registerReference?: string;
  declaredNote?: string;
}

export interface CredentialView {
  id: string; kind: CredentialKind; recognitionBody: RecognitionBody; specialty: string; jurisdictionId: string | null; territoryNote: string;
  registerReference: string; declaredNote: string; status: string; effectiveStatus: string; labelKey: string;
  evidenceKind: string | null; evidenceReference: string; verifiedAt: string | null; validUntil: string | null; verifiedByName: string | null;
  events: { action: string; evidenceKind: string | null; evidenceReference: string; registerUrl: string | null; validUntil: string | null; comment: string; at: string; byName: string }[];
}

function credentialInput(i: CredentialInput) {
  if (!CREDENTIAL_KINDS.includes(i.kind)) throw new EditorialError("invalid", "Type de qualification inconnu");
  if (!BODIES_FOR[i.kind].includes(i.recognitionBody)) throw new EditorialError("invalid", "Organisme de reconnaissance incompatible avec ce type de qualification");
  return {
    kind: i.kind, recognition_body: i.recognitionBody, specialty: clean(i.specialty, 200), jurisdiction_id: i.jurisdictionId || null,
    territory_note: clean(i.territoryNote, 200), register_reference: clean(i.registerReference, 300), declared_note: clean(i.declaredNote, 2000),
  };
}

async function credentialProfile(ctx: Ctx, credentialId: string) {
  const [c] = await ctx.sql<{ profile_id: string }[]>`select profile_id from private.professional_credentials where id = ${credentialId}`;
  if (!c) throw new EditorialError("not_found", "Qualification introuvable");
  return { profileId: c.profile_id, scope: await profileScope(ctx, c.profile_id) };
}

/** Déclare une qualification (la personne elle-même, ou professionals.manage). Elle naît « déclarée ». */
export async function declareCredential(ctx: Ctx, profileId: string, input: CredentialInput): Promise<string> {
  const s = await profileScope(ctx, profileId);
  if (s.userId !== ctx.principal.userId && !canOnContent(ctx.principal, "professionals.manage", s)) return deny(ctx, "professionals.manage", "professional_profile", profileId);
  const v = credentialInput(input);
  const id = await write(ctx, async (tx) => (await tx<{ id: string }[]>`
    insert into private.professional_credentials (profile_id, kind, recognition_body, specialty, jurisdiction_id, territory_note, register_reference, declared_note)
    values (${profileId}, ${v.kind}, ${v.recognition_body}, ${v.specialty}, ${v.jurisdiction_id}, ${v.territory_note}, ${v.register_reference}, ${v.declared_note})
    returning id`)[0]!.id);
  await audit(ctx, "network.credential_declared", "professional_profile", profileId, { kind: v.kind, body: v.recognition_body });
  return id;
}

/** Modifie une déclaration (le type ne change pas). Une qualification vérifiée et modifiée redevient « à contrôler ». */
export async function updateCredential(ctx: Ctx, credentialId: string, input: CredentialInput): Promise<void> {
  const { profileId, scope } = await credentialProfile(ctx, credentialId);
  if (scope.userId !== ctx.principal.userId && !canOnContent(ctx.principal, "professionals.manage", scope)) return deny(ctx, "professionals.manage", "professional_profile", profileId);
  const v = credentialInput(input);
  await write(ctx, (tx) => tx`update private.professional_credentials set recognition_body = ${v.recognition_body}, specialty = ${v.specialty},
    jurisdiction_id = ${v.jurisdiction_id}, territory_note = ${v.territory_note}, register_reference = ${v.register_reference}, declared_note = ${v.declared_note}
    where id = ${credentialId} and kind = ${v.kind}`);
  await audit(ctx, "network.credential_updated", "professional_profile", profileId, { credentialId });
}

export interface CredentialCheckInput {
  action: (typeof CREDENTIAL_ACTIONS)[number];
  evidenceKind?: (typeof CREDENTIAL_EVIDENCE)[number] | null;
  evidenceReference?: string;
  registerUrl?: string | null;
  validUntil?: string | null;
  comment?: string;
}

/** Contrôle d'une qualification (professionals.verify, jamais sur soi-même). Agrément / inscription : registre officiel seulement. */
export async function checkCredential(ctx: Ctx, credentialId: string, v: CredentialCheckInput): Promise<void> {
  const { profileId, scope } = await credentialProfile(ctx, credentialId);
  if (scope.userId === ctx.principal.userId) throw new EditorialError("forbidden", "Personne ne vérifie ses propres qualifications");
  if (!canOnContent(ctx.principal, "professionals.verify", scope)) return deny(ctx, "professionals.verify", "professional_profile", profileId);
  if (!CREDENTIAL_ACTIONS.includes(v.action)) throw new EditorialError("invalid", "Action inconnue");
  if (v.evidenceKind && !CREDENTIAL_EVIDENCE.includes(v.evidenceKind)) throw new EditorialError("invalid", "Type de preuve inconnu");
  if (v.action === "verify") {
    const [c] = await ctx.sql<{ recognition_body: RecognitionBody; register_reference: string }[]>`
      select recognition_body, register_reference from private.professional_credentials where id = ${credentialId}`;
    if (OFFICIAL_REGISTER_BODIES.includes(c!.recognition_body)) {
      if (v.evidenceKind !== "official_register" || !v.registerUrl) throw new EditorialError("invalid", "Vérification uniquement sur le registre officiel (adresse consultée obligatoire)");
      if (!c!.register_reference.trim()) throw new EditorialError("invalid", "Référence d'agrément ou d'inscription manquante");
    }
    if (!v.evidenceKind || clean(v.evidenceReference, 500).length < 10 || !v.validUntil) throw new EditorialError("invalid", "Preuve consultée et date de validité obligatoires");
  }
  const me = userId(ctx);
  await write(ctx, (tx) => tx`
    insert into private.professional_credential_events (credential_id, checked_by, action, evidence_kind, evidence_reference, register_url, valid_until, comment)
    values (${credentialId}, ${me}, ${v.action}, ${v.evidenceKind ?? null}, ${clean(v.evidenceReference, 500)}, ${clean(v.registerUrl, 500) || null},
            ${v.validUntil || null}, ${clean(v.comment, 2000)})`);
  await audit(ctx, "network.credential_checked", "professional_profile", profileId, { credentialId, action: v.action });
}

/** Qualifications d'un profil, avec statut effectif (une vérification dépassée se lit « expirée ») et historique. */
export async function profileCredentials(ctx: Ctx, profileId: string): Promise<CredentialView[]> {
  const s = await profileScope(ctx, profileId);
  if (!canReadProfile(ctx, s)) return deny(ctx, "professionals.read", "professional_profile", profileId);
  const rows = await ctx.sql<Record<string, any>[]>`
    select c.*, u.name as v_name, vp.first_name as v_first, vp.last_name as v_last
      from private.v_professional_credentials c
      left join private.users u on u.id = c.verified_by
      left join private.professional_profiles vp on vp.user_id = c.verified_by and vp.country_id = ${s.countryId}
     where c.profile_id = ${profileId} order by c.created_at`;
  const events = rows.length ? await ctx.sql<Record<string, any>[]>`
    select e.*, u.name, pp.first_name, pp.last_name from private.professional_credential_events e
      join private.users u on u.id = e.checked_by
      left join private.professional_profiles pp on pp.user_id = e.checked_by and pp.country_id = ${s.countryId}
     where e.credential_id in ${ctx.sql(rows.map((r) => r.id as string))} order by e.created_at desc` : [];
  return rows.map((r) => ({
    id: r.id, kind: r.kind, recognitionBody: r.recognition_body, specialty: r.specialty, jurisdictionId: r.jurisdiction_id, territoryNote: r.territory_note,
    registerReference: r.register_reference, declaredNote: r.declared_note, status: r.status, effectiveStatus: r.effective_status, labelKey: r.label_key,
    evidenceKind: r.evidence_kind, evidenceReference: r.evidence_reference, verifiedAt: iso(r.verified_at), validUntil: day(r.valid_until),
    verifiedByName: r.v_name || r.v_first ? nameOf({ first_name: r.v_first, last_name: r.v_last, name: r.v_name }) : null,
    events: events.filter((e) => e.credential_id === r.id).map((e) => ({
      action: e.action, evidenceKind: e.evidence_kind, evidenceReference: e.evidence_reference, registerUrl: e.register_url,
      validUntil: day(e.valid_until), comment: e.comment, at: iso(e.created_at)!, byName: nameOf(e),
    })),
  }));
}
