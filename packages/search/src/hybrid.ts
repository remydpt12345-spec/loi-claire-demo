import type { SearchDoc, SearchFilters, SearchIndex } from "./engine.ts";
import { search } from "./engine.ts";

/**
 * Architecture hybride, prête mais sans fournisseur : un « retriever » renvoie une liste classée d'identifiants de
 * versions ; plusieurs listes sont fusionnées par rang réciproque (RRF), méthode simple et robuste qui ne demande
 * aucun réglage de poids.
 *
 * Aujourd'hui : seul le retriever lexical est branché. Un retriever sémantique (plongements) pourra être ajouté sans
 * rien changer d'autre, avec n'importe quel fournisseur ou un modèle local. Il n'est PAS ajouté maintenant : avec
 * quelques dizaines de fiches, le lexique couvre les formulations testées (voir docs/technique/recherche.md) et une
 * base vectorielle ajouterait un coût sans gain démontré.
 */
export interface Retriever {
  name: string;
  retrieve(query: string, filters: SearchFilters, limit: number): Promise<string[]>;
}

/** Fournisseur de plongements (interface seulement — aucune implémentation livrée, aucune dépendance). */
export interface EmbeddingProvider {
  name: string;
  embed(texts: string[]): Promise<number[][]>;
}

export function lexicalRetriever(getIndex: () => Promise<SearchIndex>): Retriever {
  return {
    name: "lexical",
    async retrieve(query, filters, limit) {
      return search(await getIndex(), query, filters, { limit }).hits.map((h) => h.doc.id);
    },
  };
}

/** Fusion par rang réciproque : score(d) = Σ 1 / (k + rang). */
export function reciprocalRankFusion(lists: string[][], k = 60): string[] {
  const score = new Map<string, number>();
  for (const list of lists) list.forEach((id, rank) => score.set(id, (score.get(id) ?? 0) + 1 / (k + rank + 1)));
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * Recherche hybride. Chaque retriever reçoit les MÊMES filtres (langue, pays, juridiction) : aucune fusion ne peut
 * faire entrer un document d'un autre pays ou d'une autre juridiction ; le filtre est en plus réappliqué à la fin.
 */
export async function hybridSearch(retrievers: Retriever[], docsById: Map<string, SearchDoc>, query: string, filters: SearchFilters, limit = 20) {
  const lists = await Promise.all(retrievers.map((r) => r.retrieve(query, filters, limit * 2)));
  return reciprocalRankFusion(lists)
    .map((id) => docsById.get(id))
    .filter((d): d is SearchDoc => !!d && d.language === filters.language && (!filters.country || d.country === filters.country)
      && (!filters.jurisdiction || d.jurisdictions.includes(filters.jurisdiction)))
    .slice(0, limit);
}
