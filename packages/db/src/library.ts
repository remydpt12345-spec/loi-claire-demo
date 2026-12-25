import type { Sql } from "./client.ts";

/**
 * Lecture publique de la bibliothèque juridique.
 * RÈGLE : tout passe par la vue `content.v_public_versions` (version publiée, validée à quatre yeux, pays activé,
 * en vigueur aujourd'hui, fiche non archivée). Aucun brouillon, aucune version en relecture, aucune fiche
 * importée non revalidée ne peut sortir d'ici. Aucune donnée personnelle n'est lue (pas d'auteur, pas de validateur).
 */
export type Lang = "fr" | "nl" | "en";
type Label = Record<string, string>;

export interface CountryInfo { id: string; iso2: string; names: Label; status: string; enabledLanguages: string[] }
export interface CategoryInfo { id: string; slug: string; icon: string; names: Label; publishedCount: number }
export interface JurisdictionInfo { id: string; code: string; names: Label; countryIso2: string }

export interface LibraryFilters { lang: Lang; q?: string; category?: string; jurisdiction?: string; country?: string; limit?: number }

export interface LibraryItem {
  slug: string; countryIso2: string; category: string; title: string; summary: string;
  verifiedAt: string; validFrom: string; validTo: string | null; reviewDueAt: string | null; publishedAt: string;
  jurisdictions: string[];
}

export interface SourceCitation {
  section: string; pinpoint: string; supportingExcerpt: string;
  title: string; reference: string | null; publisher: string; url: string; kind: string; official: boolean;
  versionLabel: string; inForceFrom: string; inForceTo: string | null;
  /** Version de la source vérifiée à quatre yeux dans le registre : seule condition pour dire « en vigueur ». */
  verified: boolean;
}

export interface LibraryEntry extends LibraryItem {
  kind: string;
  sections: Record<string, string>;
  legalIssue: string;
  rightsObligations: string;
  territories: Record<string, string>[];
  keywords: string[];
  versionNo: number;
  isTranslation: boolean;
  sources: SourceCitation[];
  otherLanguages: string[];
}

/** Horodatage complet, que le pilote renvoie un objet Date ou une chaîne (selon la configuration de connexion). */
const iso = (v: Date | string) => (typeof v === "string" ? new Date(v) : v).toISOString();
const d = (v: Date | string | null) => (v === null ? null : typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));

export async function listCountries(sql: Sql): Promise<CountryInfo[]> {
  const rows = await sql<{ id: string; iso2: string; names: Label; status: string; langs: string[] | null }[]>`
    select c.id, c.iso2, c.names, c.status::text as status,
           array_agg(cl.language_code order by cl.language_code) filter (where cl.enabled) as langs
      from content.countries c left join content.country_languages cl on cl.country_id = c.id
     group by c.id order by c.iso2`;
  return rows.map((r) => ({ id: r.id, iso2: r.iso2, names: r.names, status: r.status, enabledLanguages: r.langs ?? [] }));
}

export async function listCategories(sql: Sql, lang: Lang): Promise<CategoryInfo[]> {
  const rows = await sql<{ id: string; slug: string; icon: string; names: Label; n: number }[]>`
    select cat.id, cat.slug, cat.icon, cat.names,
           (select count(*)::int from content.v_public_versions v where v.category_id = cat.id and v.language_code = ${lang}) as n
      from content.legal_categories cat order by cat.position`;
  return rows.map((r) => ({ id: r.id, slug: r.slug, icon: r.icon, names: r.names, publishedCount: r.n }));
}

export async function listJurisdictions(sql: Sql, countryIso2?: string): Promise<JurisdictionInfo[]> {
  const rows = await sql<{ id: string; code: string; names: Label; iso2: string }[]>`
    select j.id, j.code, j.names, c.iso2 from content.jurisdictions j join content.countries c on c.id = j.country_id
     where ${countryIso2 ?? null}::text is null or c.iso2 = ${countryIso2 ?? null}
     order by c.iso2, j.code`;
  return rows.map((r) => ({ id: r.id, code: r.code, names: r.names, countryIso2: r.iso2 }));
}

export interface RegionInfo { code: string; names: Label; countryIso2: string }

/** Régions d'un pays (Wallonie, Bruxelles-Capitale, Flandre…) : filtre « région » de la recherche. */
export async function listRegions(sql: Sql, countryIso2?: string): Promise<RegionInfo[]> {
  const rows = await sql<{ code: string; names: Label; iso2: string }[]>`
    select t.code, t.names, c.iso2 from content.territories t join content.countries c on c.id = t.country_id
     where t.kind = 'region' and (${countryIso2 ?? null}::text is null or c.iso2 = ${countryIso2 ?? null})
     order by c.iso2, t.code`;
  return rows.map((r) => ({ code: r.code, names: r.names, countryIso2: r.iso2 }));
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

export async function searchLibrary(sql: Sql, f: LibraryFilters): Promise<LibraryItem[]> {
  const q = (f.q ?? "").trim().slice(0, 200);
  const terms = q ? q.toLowerCase().split(/\s+/).filter((t) => t.length >= 2).slice(0, 8).map((t) => `%${escapeLike(t)}%`) : [];
  const rows = await sql<{
    slug: string; iso2: string; category: string; title: string; summary: string; verified_at: Date; valid_from: Date;
    valid_to: Date | null; review_due_at: Date | null; published_at: Date; jur: string[] | null;
  }[]>`
    select v.slug, co.iso2, cat.slug as category, v.title, v.summary, v.verified_at, v.valid_from, v.valid_to,
           v.review_due_at, v.published_at,
           (select array_agg(j.code order by j.code) from content.legal_content_jurisdictions lj
              join content.jurisdictions j on j.id = lj.jurisdiction_id where lj.content_id = v.content_id) as jur
      from content.v_public_versions v
      join content.countries co on co.id = v.country_id
      join content.legal_categories cat on cat.id = v.category_id
     where v.language_code = ${f.lang}
       and (${f.category ?? null}::text is null or cat.slug = ${f.category ?? null})
       and (${f.country ?? null}::text is null or co.iso2 = ${f.country ?? null})
       and (${f.jurisdiction ?? null}::text is null or exists (
             select 1 from content.legal_content_jurisdictions lj join content.jurisdictions j on j.id = lj.jurisdiction_id
              where lj.content_id = v.content_id and j.code = ${f.jurisdiction ?? null}))
       and (cardinality(${terms}::text[]) = 0 or (
             select bool_and(lower(v.title || ' ' || v.summary || ' ' || array_to_string(v.keywords, ' ')) like t escape '\\')
               from unnest(${terms}::text[]) as t))
     order by v.published_at desc
     limit ${Math.min(f.limit ?? 50, 100)}`;
  return rows.map((r) => ({
    slug: r.slug, countryIso2: r.iso2, category: r.category, title: r.title, summary: r.summary,
    verifiedAt: d(r.verified_at)!, validFrom: d(r.valid_from)!, validTo: d(r.valid_to), reviewDueAt: d(r.review_due_at),
    publishedAt: iso(r.published_at), jurisdictions: r.jur ?? [],
  }));
}

export async function getLibraryEntry(sql: Sql, countryIso2: string, slug: string, lang: Lang): Promise<LibraryEntry | null> {
  const [v] = await sql<{
    id: string; content_id: string; slug: string; iso2: string; category: string; kind: string; title: string; summary: string;
    sections: Record<string, string>; keywords: string[]; version_no: number; translation_of_id: string | null;
    verified_at: Date; valid_from: Date; valid_to: Date | null; review_due_at: Date | null; published_at: Date;
    legal_issue: string; rights_obligations: string;
  }[]>`
    select v.id, v.content_id, v.slug, co.iso2, cat.slug as category, v.kind::text as kind, v.title, v.summary, v.sections,
           v.legal_issue, v.rights_obligations,
           v.keywords, v.version_no, v.translation_of_id, v.verified_at, v.valid_from, v.valid_to, v.review_due_at, v.published_at
      from content.v_public_versions v
      join content.countries co on co.id = v.country_id
      join content.legal_categories cat on cat.id = v.category_id
     where co.iso2 = ${countryIso2.toUpperCase()} and v.slug = ${slug} and v.language_code = ${lang}`;
  if (!v) return null;
  const sources = await sql<{
    section: string; pinpoint: string; supporting_excerpt: string; title: string; reference: string | null; publisher: string;
    url: string; kind: string; is_official: boolean; version_label: string; in_force_from: Date; in_force_to: Date | null;
    verification_status: string;
  }[]>`
    select vs.section, vs.pinpoint, vs.supporting_excerpt, s.title, s.reference, s.publisher, s.url, s.kind::text as kind, s.is_official,
           sv.version_label, sv.in_force_from, sv.in_force_to, sv.verification_status
      from content.legal_content_version_sources vs
      join content.legal_source_versions sv on sv.id = vs.source_version_id
      join content.legal_sources s on s.id = sv.source_id
     where vs.version_id = ${v.id}
     order by s.is_official desc, vs.section, vs.pinpoint`;
  const jur = await sql<{ code: string }[]>`
    select j.code from content.legal_content_jurisdictions lj join content.jurisdictions j on j.id = lj.jurisdiction_id
     where lj.content_id = ${v.content_id} order by j.code`;
  const territories = await sql<{ names: Record<string, string> }[]>`
    select t.names from content.legal_content_territories lt join content.territories t on t.id = lt.territory_id
     where lt.content_id = ${v.content_id} order by t.code`;
  const langs = await sql<{ language_code: string }[]>`
    select language_code from content.v_public_versions where content_id = ${v.content_id} and language_code <> ${lang} order by language_code`;
  return {
    slug: v.slug, countryIso2: v.iso2, category: v.category, kind: v.kind, title: v.title, summary: v.summary,
    sections: v.sections, legalIssue: v.legal_issue ?? "", rightsObligations: v.rights_obligations ?? "",
    territories: territories.map((t) => t.names), keywords: v.keywords, versionNo: v.version_no, isTranslation: v.translation_of_id !== null,
    verifiedAt: d(v.verified_at)!, validFrom: d(v.valid_from)!, validTo: d(v.valid_to), reviewDueAt: d(v.review_due_at),
    publishedAt: iso(v.published_at), jurisdictions: jur.map((j) => j.code),
    sources: sources.map((s) => ({
      section: s.section, pinpoint: s.pinpoint, supportingExcerpt: s.supporting_excerpt, title: s.title, reference: s.reference,
      publisher: s.publisher, url: s.url, kind: s.kind, official: s.is_official, versionLabel: s.version_label,
      inForceFrom: d(s.in_force_from)!, inForceTo: d(s.in_force_to), verified: s.verification_status === "verified",
    })),
    otherLanguages: langs.map((l) => l.language_code),
  };
}

/** Toutes les fiches publiques (pour le plan du site). */
export async function listPublicPaths(sql: Sql): Promise<{ lang: string; countryIso2: string; slug: string; publishedAt: string }[]> {
  const rows = await sql<{ language_code: string; iso2: string; slug: string; published_at: Date }[]>`
    select v.language_code, co.iso2, v.slug, v.published_at from content.v_public_versions v
      join content.countries co on co.id = v.country_id order by v.published_at desc limit 5000`;
  return rows.map((r) => ({ lang: r.language_code, countryIso2: r.iso2, slug: r.slug, publishedAt: iso(r.published_at) }));
}
