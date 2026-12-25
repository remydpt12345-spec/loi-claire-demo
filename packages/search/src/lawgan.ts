import type { Sql } from "@loi-claire/db";
import { corpus, type CorpusEntry } from "@loi-claire/editorial";
import { normalize, terms, type Lang } from "./analyze.ts";
import { LEXICONS } from "./lexicon.ts";
import { search, type SearchIndex } from "./engine.ts";

/**
 * Recherche pour Lawgan (le futur assistant). Lawgan n'est PAS construit ici : ce module lui fournit, pour une question,
 * les fiches publiées pertinentes, avec la version exacte (empreinte), le pays et les juridictions, les dates de
 * validité, les sources citées et les passages les plus proches de la question.
 *
 * Règles non négociables :
 *  - le pays est OBLIGATOIRE : on ne mélange jamais les règles de deux pays ;
 *  - une juridiction demandée ne renvoie que les fiches explicitement rattachées à cette juridiction ;
 *  - seul le corpus publié et validé (vue content.v_lawgan_corpus) est lu ; aucun brouillon ni note interne.
 */
export interface LawganQuery {
  question: string;
  country: string;
  language: Lang;
  /** Code de juridiction (ex. BE-WAL-REG) : seules les fiches rattachées à cette juridiction sont renvoyées. */
  jurisdiction?: string;
  limit?: number;
}

export interface LawganPassage { section: string; text: string; score: number }

export interface LawganResult {
  question: string;
  country: string;
  language: Lang;
  jurisdiction: string | null;
  /** Rappel à transmettre à l'utilisateur : information générale, pas un avis sur sa situation. */
  notice: "general_information_not_legal_advice";
  entries: (CorpusEntry & { score: number; passages: LawganPassage[] })[];
  /** Parties de la question qu'aucune fiche ne couvre : Lawgan doit le dire plutôt qu'inventer. */
  uncovered: string[];
}

const PASSAGE_SECTIONS = ["summary", "legal_issue", "rule", "rights_obligations", "procedure", "situation", "exceptions", "deadlines", "evidence", "costs", "help"];

/**
 * Racines de la question, plus les synonymes RELUS du lexique (« caution » → « garantie locative », « heures sup »
 * → « heures supplémentaires »), comme le fait le moteur de recherche. Pas de correction automatique de fautes ici :
 * un passage n'est cité que s'il partage un mot réel ou un synonyme validé avec la question.
 */
export function questionTerms(question: string, lang: Lang): Set<string> {
  const q = new Set(terms(question, lang));
  const expand = LEXICONS[lang].expand;
  const tokens = normalize(question).split(" ");
  for (let size = 1; size <= 4; size++) {
    for (let i = 0; i + size <= tokens.length; i++) {
      for (const e of expand[tokens.slice(i, i + size).join(" ")] ?? []) for (const t of terms(e, lang)) q.add(t);
    }
  }
  return q;
}

/** Découpe une fiche en passages courts et garde ceux qui partagent le plus de mots (racines) avec la question. */
export function passages(entry: Pick<CorpusEntry, "summary" | "legalIssue" | "sections" | "rightsObligations">, question: string, lang: Lang, max = 3): LawganPassage[] {
  const q = questionTerms(question, lang);
  const blocks: [string, string][] = [["summary", entry.summary], ["legal_issue", entry.legalIssue], ["rights_obligations", entry.rightsObligations],
    ...Object.entries(entry.sections ?? {}).filter((e): e is [string, string] => typeof e[1] === "string")];
  const out: LawganPassage[] = [];
  for (const [section, text] of blocks) {
    if (!text) continue;
    for (const piece of text.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 20)) {
      const ts = terms(piece, lang);
      const score = new Set(ts.filter((t) => q.has(t))).size;
      if (score > 0) out.push({ section, text: piece.length > 400 ? piece.slice(0, 397) + "…" : piece, score });
    }
  }
  const rank = (s: string) => { const i = PASSAGE_SECTIONS.indexOf(s); return i < 0 ? 99 : i; };
  return out.sort((a, b) => b.score - a.score || rank(a.section) - rank(b.section)).slice(0, max);
}

export async function lawganRetrieve(sql: Sql, getIndex: () => Promise<SearchIndex>, q: LawganQuery): Promise<LawganResult> {
  if (!q.country || !/^[A-Z]{2}$/.test(q.country)) throw new Error("Lawgan : le pays (code ISO à deux lettres) est obligatoire");
  const index = await getIndex();
  const res = search(index, q.question, { language: q.language, country: q.country, jurisdiction: q.jurisdiction }, { limit: Math.min(q.limit ?? 5, 20) });
  const ids = res.hits.map((h) => h.doc.id);
  const entries = await corpus(sql, { country: q.country, language: q.language, versionIds: ids });
  const byId = new Map(entries.map((e) => [e.versionId, e]));
  const out: LawganResult["entries"] = [];
  for (const h of res.hits) {
    const e = byId.get(h.doc.id);
    // Une version retirée entre la construction de l'index et cette lecture n'est jamais renvoyée.
    if (!e || e.country !== q.country) continue;
    if (q.jurisdiction && !e.jurisdictions.includes(q.jurisdiction)) continue;
    out.push({ ...e, score: Math.round(h.score * 100) / 100, passages: passages(e, q.question, q.language) });
  }
  return {
    question: q.question, country: q.country, language: q.language, jurisdiction: q.jurisdiction ?? null,
    notice: "general_information_not_legal_advice", entries: out, uncovered: res.unmatched,
  };
}
