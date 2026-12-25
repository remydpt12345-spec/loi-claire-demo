import type { Sql } from "@loi-claire/db";

/**
 * Interface de données pour Lawgan (le moteur conversationnel n'est PAS construit ici).
 * Lit uniquement les vues content.v_lawgan_corpus et content.v_lawgan_citations : versions publiées, validées,
 * en vigueur, d'un pays actif. Jamais de brouillon, de note interne, de relecture ni d'identifiant de personne.
 * Prévue pour être appelée avec la connexion du rôle de lecture `loi_claire_content_reader`.
 */
export interface CorpusCitation {
  section: string;
  pinpoint: string;
  supportingExcerpt: string;
  source: {
    id: string; title: string; kind: string; isOfficial: boolean; reference: string | null; publisher: string; url: string;
    language: string; versionLabel: string; inForceFrom: string; inForceTo: string | null; publishedOn: string | null; verification: string;
    /** Version exacte de la source (lot 6) et son extrait de référence. */
    versionId: string; excerpt: string | null;
  };
}

export interface CorpusEntry {
  versionId: string;
  contentId: string;
  /** Empreinte du contenu exact : à citer avec chaque réponse pour savoir sur quelle version elle s'appuie. */
  fingerprint: string;
  country: string;
  jurisdictions: string[];
  territories: string[];
  language: string;
  slug: string;
  category: string;
  subcategory: string | null;
  versionNo: number;
  title: string;
  summary: string;
  legalIssue: string;
  sections: Record<string, string>;
  rightsObligations: string;
  keywords: string[];
  validity: { from: string; to: string | null };
  verifiedAt: string;
  reviewDueAt: string | null;
  validatedAt: string;
  publishedAt: string;
  validationStatus: "validated_and_published";
  citations: CorpusCitation[];
}

const d = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const t = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

export async function corpus(sql: Sql, f: { country?: string; language?: string; jurisdiction?: string; versionIds?: string[] } = {}): Promise<CorpusEntry[]> {
  if (f.versionIds && !f.versionIds.length) return [];
  const rows = await sql<Record<string, any>[]>`
    select * from content.v_lawgan_corpus
    where ${f.country ? sql`country = ${f.country}` : sql`true`}
      and ${f.language ? sql`language = ${f.language}` : sql`true`}
      and ${f.jurisdiction ? sql`${f.jurisdiction} = any(jurisdictions)` : sql`true`}
      and ${f.versionIds ? sql`version_id in ${sql(f.versionIds)}` : sql`true`}
    order by country, slug, language`;
  if (!rows.length) return [];
  const cites = await sql<Record<string, any>[]>`
    select * from content.v_lawgan_citations where version_id in ${sql(rows.map((r) => r.version_id as string))} order by section, pinpoint`;
  return rows.map((r) => ({
    versionId: r.version_id, contentId: r.content_id, fingerprint: r.fingerprint, country: r.country, jurisdictions: r.jurisdictions,
    territories: r.territories, language: r.language, slug: r.slug, category: r.category, subcategory: r.subcategory, versionNo: r.version_no,
    title: r.title, summary: r.summary, legalIssue: r.legal_issue, sections: r.sections, rightsObligations: r.rights_obligations,
    keywords: r.keywords, validity: { from: d(r.valid_from)!, to: d(r.valid_to) }, verifiedAt: d(r.verified_at)!, reviewDueAt: d(r.review_due_at),
    validatedAt: t(r.validated_at), publishedAt: t(r.published_at), validationStatus: "validated_and_published",
    citations: cites.filter((c) => c.version_id === r.version_id).map((c) => ({
      section: c.section_detail ?? c.section, pinpoint: c.pinpoint, supportingExcerpt: c.supporting_excerpt,
      source: {
        id: c.source_id, title: c.source_title, kind: c.source_kind, isOfficial: c.is_official, reference: c.reference, publisher: c.publisher,
        url: c.url, language: c.source_language, versionLabel: c.version_label, inForceFrom: d(c.in_force_from)!, inForceTo: d(c.in_force_to),
        publishedOn: d(c.published_on), verification: c.verification_status,
        versionId: c.source_version_id, excerpt: c.source_excerpt ?? null,
      },
    })),
  }));
}
