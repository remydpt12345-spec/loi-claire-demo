import { boundedDistance, isStop, normalize, stem, typoBudget, words, type Lang } from "./analyze.ts";
import { LEXICONS } from "./lexicon.ts";

/**
 * Moteur de recherche lexical, en mémoire, pour des corpus de quelques milliers de fiches.
 * Il comprend les mots courants (lexique), les fautes de frappe (distance d'édition bornée), les débuts de mots
 * (recherche instantanée) et classe par pertinence (pondération par champ × rareté du mot × couverture de la question).
 *
 * RÈGLES DE SÉCURITÉ : le moteur ne voit que les documents qu'on lui donne. Le chargement (load.ts) ne lui donne
 * QUE des versions publiées, validées et en vigueur. Une recherche porte toujours sur UNE langue, et sur un seul pays
 * quand un pays est demandé : les règles de pays différents ne sont jamais mélangées dans un même classement.
 */
export interface SearchDoc {
  id: string;                 // identifiant de la version
  contentId: string;
  slug: string;
  country: string;            // ISO2
  language: Lang;
  category: string;
  subcategory: string | null;
  jurisdictions: string[];    // codes
  territories: string[];      // codes (vide = tout le pays)
  title: string;
  keywords: string[];
  summary: string;
  legalIssue: string;
  body: string;
  versionNo: number;
  verifiedAt: string;
  validFrom: string;
  validTo: string | null;
}

export interface SearchFilters {
  language: Lang;
  country?: string;
  category?: string;
  subcategory?: string;
  jurisdiction?: string;
  territory?: string;         // une Région : fiches de cette Région + fiches valables dans tout le pays
}

export interface Hit { doc: SearchDoc; score: number; matched: string[] }

export interface SearchResult {
  query: string;
  hits: Hit[];
  /** Mots corrigés (« garanti locatve » → « garantie locative ») : proposés, jamais imposés. */
  corrections: { from: string; to: string }[];
  /** Quand rien n'est trouvé : domaines probables et recherches alternatives. */
  suggestedCategories: string[];
  alternatives: string[];
  /** Une partie de la question n'a pu être rapprochée d'aucune fiche (ex. un sujet pas encore traité). */
  unmatched: string[];
}

const FIELD_WEIGHT = { title: 5, keywords: 6, summary: 2.5, legalIssue: 2.5, body: 1 } as const;
type Field = keyof typeof FIELD_WEIGHT;

interface Indexed {
  doc: SearchDoc;
  weights: Map<string, number>;  // racine → meilleur poids de champ
  phrases: string[];             // mots-clés normalisés (expressions)
}

export interface SearchIndex {
  docs: Indexed[];
  byLang: Map<Lang, { vocab: Map<string, number>; surface: Map<string, string>; display: Map<string, string>; n: number }>;
  builtAt: number;
}

export function buildIndex(docs: SearchDoc[]): SearchIndex {
  const indexed: Indexed[] = [];
  const byLang = new Map<Lang, { vocab: Map<string, number>; surface: Map<string, string>; display: Map<string, string>; n: number }>();
  for (const doc of docs) {
    const lang = doc.language;
    const weights = new Map<string, number>();
    const L = byLang.get(lang) ?? { vocab: new Map(), surface: new Map(), display: new Map(), n: 0 };
    byLang.set(lang, L);
    const fields: Record<Field, string> = {
      title: doc.title, keywords: doc.keywords.join(" "), summary: doc.summary, legalIssue: doc.legalIssue, body: doc.body,
    };
    for (const [field, text] of Object.entries(fields) as [Field, string][]) {
      // Forme écrite (avec accents) de chaque mot, pour proposer une correction lisible : « démonstration ».
      for (const tok of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (tok.length > 2 && !L.display.has(normalize(tok))) L.display.set(normalize(tok), tok);
      for (const w of words(text, lang)) {
        const r = stem(w, lang);
        weights.set(r, Math.max(weights.get(r) ?? 0, FIELD_WEIGHT[field]));
        if (!L.surface.has(r) || w.length < L.surface.get(r)!.length) L.surface.set(r, w);
      }
    }
    for (const r of weights.keys()) L.vocab.set(r, (L.vocab.get(r) ?? 0) + 1);
    L.n++;
    indexed.push({ doc, weights, phrases: doc.keywords.map(normalize).filter((p) => p.includes(" ") || p.length > 4) });
  }
  return { docs: indexed, byLang, builtAt: Date.now() };
}

/** Le document est-il dans le périmètre demandé ? (aucun mélange de pays, de langue ou de juridiction) */
export function inScope(d: SearchDoc, f: SearchFilters): boolean {
  if (d.language !== f.language) return false;
  if (f.country && d.country !== f.country) return false;
  if (f.category && d.category !== f.category) return false;
  if (f.subcategory && d.subcategory !== f.subcategory) return false;
  if (f.jurisdiction && !d.jurisdictions.includes(f.jurisdiction)) return false;
  if (f.territory && d.territories.length > 0 && !d.territories.includes(f.territory)) return false;
  return true;
}

interface Group { label: string; terms: Map<string, number> }  // racine → facteur (1 = mot tapé, < 1 = élargissement)

/** Question → groupes de racines (un groupe par idée), avec synonymes, expressions et corrections. */
function analyzeQuery(q: string, lang: Lang, L: { vocab: Map<string, number>; surface: Map<string, string>; display: Map<string, string> } | undefined, instant: boolean) {
  const lex = LEXICONS[lang];
  const norm = normalize(q);
  const groups: Group[] = [];
  const corrections: { from: string; to: string }[] = [];
  const add = (g: Group, text: string, factor: number) => {
    for (const w of words(text, lang)) { const r = stem(w, lang); g.terms.set(r, Math.max(g.terms.get(r) ?? 0, factor)); }
  };
  // Expressions de plusieurs mots du lexique (« heures sup », « fin du bail ») : un groupe chacune.
  const used = new Set<number>();
  const tokens = norm.split(" ");
  for (let size = 4; size >= 2; size--) {
    for (let i = 0; i + size <= tokens.length; i++) {
      if ([...Array(size).keys()].some((k) => used.has(i + k))) continue;
      const phrase = tokens.slice(i, i + size).join(" ");
      if (lex.expand[phrase]) {
        const g: Group = { label: phrase, terms: new Map() };
        add(g, phrase, 1);
        for (const e of lex.expand[phrase]!) add(g, e, 0.8);
        groups.push(g);
        for (let k = 0; k < size; k++) used.add(i + k);
      }
    }
  }
  const rest = tokens.filter((_, i) => !used.has(i)).filter((w) => w && !isStop(w, lang) && (w.length >= 2 || /\d/.test(w)));
  rest.forEach((w, idx) => {
    const g: Group = { label: w, terms: new Map() };
    const r = stem(w, lang);
    g.terms.set(r, 1);
    for (const e of lex.expand[w] ?? []) add(g, e, 0.8);
    const lexEntry = lex.expand[w];
    if (L && !L.vocab.has(r) && !lexEntry) {
      // Début de mot (dernier mot tapé, recherche instantanée) : « garan » → « garantie ».
      const last = idx === rest.length - 1;
      if (instant && last && w.length >= 3) for (const v of L.vocab.keys()) if (v.startsWith(r)) g.terms.set(v, Math.max(g.terms.get(v) ?? 0, 0.7));
      // Fautes de frappe : mot inconnu rapproché des mots du corpus et du lexique.
      const budget = typoBudget(w.length);
      if (budget > 0) {
        let bestV = "";
        let bestD = Infinity;
        for (const v of L.vocab.keys()) {
          if (v.length < 3) continue;
          // On compare la racine ET le mot tel qu'il apparaît dans les fiches : « demonstrasion » ≈ « demonstration ».
          const sf = L.surface.get(v);
          const d = Math.min(boundedDistance(r, v, budget), sf ? boundedDistance(w, sf, budget) : Infinity);
          if (d < bestD || (d === bestD && (L.vocab.get(v) ?? 0) > (L.vocab.get(bestV) ?? 0))) { bestV = v; bestD = d; }
        }
        for (const key of Object.keys(lex.expand)) {
          if (key.includes(" ") || key.length < 4) continue;
          const d = boundedDistance(w, key, budget);
          if (d < bestD) {
            bestV = stem(key, lang); bestD = d;
            for (const e of lex.expand[key]!) add(g, e, 0.6);
          }
        }
        if (bestD < Infinity) {
          g.terms.set(bestV, Math.max(g.terms.get(bestV) ?? 0, 0.75));
          const sf = L.surface.get(bestV) ?? bestV;
          corrections.push({ from: w, to: L.display.get(sf) ?? sf });
        }
      }
    }
    groups.push(g);
  });
  return { groups, corrections, norm };
}

export function search(index: SearchIndex, query: string, filters: SearchFilters, opts: { limit?: number; instant?: boolean } = {}): SearchResult {
  const lang = filters.language;
  const L = index.byLang.get(lang);
  const q = query.slice(0, 300);
  const { groups, corrections, norm } = analyzeQuery(q, lang, L, opts.instant ?? false);
  const pool = index.docs.filter((d) => inScope(d.doc, filters));
  const n = Math.max(L?.n ?? 1, 1);
  const idf = (r: string) => Math.log(1 + n / ((L?.vocab.get(r) ?? 0) + 0.5));

  let hits: Hit[] = [];
  if (groups.length) {
    for (const d of pool) {
      let score = 0;
      let covered = 0;
      const matched: string[] = [];
      groups.forEach((g) => {
        let best = 0;
        for (const [r, factor] of g.terms) {
          const w = d.weights.get(r);
          if (w) best = Math.max(best, w * factor * idf(r));
        }
        if (best > 0) { score += best; covered++; matched.push(g.label); }
      });
      for (const p of d.phrases) if (p.length > 3 && ` ${norm} `.includes(` ${p} `)) score += 6; // expression exacte d'un mot-clé
      if (score > 0) hits.push({ doc: d.doc, score: score * (0.5 + covered / groups.length), matched });
    }
    hits.sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title));
    const top = hits[0]?.score ?? 0;
    hits = hits.filter((h) => h.score >= top * 0.25);
  } else {
    // Pas de mot significatif : liste du périmètre, par titre (navigation par catégorie).
    hits = pool.map((d) => ({ doc: d.doc, score: 0, matched: [] })).sort((a, b) => a.doc.title.localeCompare(b.doc.title));
  }
  const limit = Math.min(opts.limit ?? 20, 100);
  // Idées de la question qu'aucun des premiers résultats ne couvre (ex. un sujet pas encore traité) : on le dit.
  const shown = hits.slice(0, Math.min(limit, 5));
  const unmatched = shown.length
    ? groups.filter((g) => !shown.some((h) => h.matched.includes(g.label))).map((g) => g.label)
    : groups.map((g) => g.label);

  // Pistes quand rien (ou presque) ne correspond : domaines probables d'après les mots de la question.
  const suggestedCategories: string[] = [];
  if (hits.length === 0 || unmatched.length) {
    const lex = LEXICONS[lang];
    const qWords = new Set(groups.flatMap((g) => [...g.terms.keys()]));
    const scored = Object.entries(lex.domains).map(([cat, cues]) => [cat, cues.filter((c) => words(c, lang).some((w) => qWords.has(stem(w, lang)))).length] as const);
    for (const [cat, s] of scored.sort((a, b) => b[1] - a[1])) if (s > 0 && suggestedCategories.length < 3) suggestedCategories.push(cat);
  }
  const alternatives: string[] = [];
  if (corrections.length) {
    let fixed = normalize(q);
    for (const c of corrections) fixed = fixed.replace(new RegExp(`\\b${c.from}\\b`), c.to);
    if (fixed !== normalize(q)) alternatives.push(fixed);
  }
  if (hits.length === 0 && groups.length > 1) {
    // Question longue sans résultat : proposer chaque idée seule.
    for (const g of groups) if (alternatives.length < 4 && g.label.length > 3) alternatives.push(g.label);
  }
  return { query: q, hits: hits.slice(0, limit), corrections, suggestedCategories, alternatives, unmatched };
}

/** Suggestions pendant la frappe : titres de fiches publiées du périmètre, les plus pertinents d'abord. */
export function suggest(index: SearchIndex, prefix: string, filters: SearchFilters, limit = 6): { title: string; slug: string; country: string; category: string }[] {
  if (normalize(prefix).length < 2) return [];
  return search(index, prefix, filters, { instant: true, limit })
    .hits.map((h) => ({ title: h.doc.title, slug: h.doc.slug, country: h.doc.country, category: h.doc.category }));
}
