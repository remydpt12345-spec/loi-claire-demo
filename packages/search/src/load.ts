import type { Sql } from "@loi-claire/db";
import type { Lang } from "./analyze.ts";
import { buildIndex, type SearchDoc, type SearchIndex } from "./engine.ts";

/**
 * Chargement du corpus cherchable. SOURCE UNIQUE : la vue `content.v_lawgan_corpus` — versions publiées, validées,
 * en vigueur aujourd'hui, d'un pays activé, fiche non archivée ; sans identifiant de personne ni note interne.
 * Le site public et Lawgan cherchent donc exactement dans le même corpus, avec la même règle de publication.
 */
const day = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export async function loadPublishedDocs(sql: Sql): Promise<SearchDoc[]> {
  const rows = await sql<{
    version_id: string; content_id: string; country: string; slug: string; category: string; subcategory: string | null; language: string;
    version_no: number; title: string; summary: string; legal_issue: string; sections: Record<string, string>; rights_obligations: string;
    keywords: string[]; valid_from: Date | string; valid_to: Date | string | null; verified_at: Date | string; jurisdictions: string[]; territories: string[];
  }[]>`
    select version_id, content_id, country, slug, category, subcategory, language, version_no, title, summary, legal_issue, sections,
           rights_obligations, keywords, valid_from, valid_to, verified_at, jurisdictions, territories
      from content.v_lawgan_corpus`;
  return rows
    .filter((r) => r.language === "fr" || r.language === "nl" || r.language === "en")
    .map((r) => ({
      id: r.version_id, contentId: r.content_id, slug: r.slug, country: r.country, language: r.language as Lang, category: r.category,
      subcategory: r.subcategory, jurisdictions: r.jurisdictions ?? [], territories: r.territories ?? [], title: r.title,
      keywords: r.keywords ?? [], summary: r.summary ?? "", legalIssue: r.legal_issue ?? "",
      body: [...Object.values(r.sections ?? {}), r.rights_obligations ?? ""].filter((x) => typeof x === "string").join("\n"),
      versionNo: r.version_no, verifiedAt: day(r.verified_at)!, validFrom: day(r.valid_from)!, validTo: day(r.valid_to),
    }));
}

/**
 * Index en cache, reconstruit dès que le corpus publié change (publication, archivage, changement de jour pour les
 * dates de validité). La signature coûte une requête très légère.
 */
export function cachedIndex(sql: Sql) {
  let cache: { sig: string; index: SearchIndex } | null = null;
  let pending: Promise<SearchIndex> | null = null;
  return async function get(): Promise<SearchIndex> {
    const [s] = await sql<{ sig: string }[]>`
      select concat_ws('|', count(*), max(version_id::text), md5(string_agg(version_id::text, ',' order by version_id)), current_date)::text as sig
        from content.v_lawgan_corpus`;
    const sig = s?.sig ?? "";
    if (cache && cache.sig === sig) return cache.index;
    pending ??= loadPublishedDocs(sql).then((docs) => { const index = buildIndex(docs); cache = { sig, index }; return index; }).finally(() => { pending = null; });
    return pending;
  };
}
