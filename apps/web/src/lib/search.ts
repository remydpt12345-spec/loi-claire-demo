import "server-only";
import { cachedIndex, inScope, search, suggest, type Lang, type SearchFilters, type SearchIndex, type SearchResult } from "@loi-claire/search";
import { db } from "./db";
import { scope } from "./scope";

/**
 * Recherche publique. L'index est construit en mémoire à partir de la vue publiée (content.v_lawgan_corpus) et
 * reconstruit automatiquement dès qu'une fiche est publiée, retirée ou expire : aucun service externe, aucun coût.
 */
export const searchIndex = (): Promise<SearchIndex> => (scope<{ __lcSearch?: () => Promise<SearchIndex> }>().__lcSearch ??= cachedIndex(db()))();

export interface PublicFilters { language: Lang; country?: string; region?: string; jurisdiction?: string; category?: string; subcategory?: string }

const toEngine = (f: PublicFilters): SearchFilters => ({
  language: f.language, country: f.country || undefined, territory: f.region || undefined, jurisdiction: f.jurisdiction || undefined,
  category: f.category || undefined, subcategory: f.subcategory || undefined,
});

export async function publicSearch(q: string, f: PublicFilters, opts: { instant?: boolean; limit?: number } = {}): Promise<SearchResult> {
  return search(await searchIndex(), q.slice(0, 200), toEngine(f), opts);
}

export async function publicSuggest(prefix: string, f: PublicFilters, limit = 6) {
  return suggest(await searchIndex(), prefix.slice(0, 80), toEngine(f), limit);
}

/** Sous-catégories réellement publiées (dans la langue et la catégorie choisies) : on ne propose jamais un filtre vide. */
export async function publishedSubcategories(f: { language: Lang; category?: string; country?: string }): Promise<string[]> {
  const index = await searchIndex();
  const set = new Set<string>();
  for (const { doc: d } of index.docs) {
    if (d.language !== f.language || !d.subcategory) continue;
    if (f.category && d.category !== f.category) continue;
    if (f.country && d.country !== f.country) continue;
    set.add(d.subcategory);
  }
  return [...set].sort((a, b) => a.localeCompare(b, f.language));
}

/** Parcourir sans question : toutes les fiches du périmètre choisi, par ordre alphabétique. */
export async function publicBrowse(f: PublicFilters, limit = 100) {
  const index = await searchIndex();
  const e = toEngine(f);
  return index.docs.map((x) => x.doc).filter((d) => inScope(d, e)).sort((a, b) => a.title.localeCompare(b.title, f.language)).slice(0, limit);
}
