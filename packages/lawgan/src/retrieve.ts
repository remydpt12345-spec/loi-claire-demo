import type { Sql } from "@loi-claire/db";
import type { CorpusEntry } from "@loi-claire/editorial";
import { lawganRetrieve, type SearchIndex } from "@loi-claire/search";
import type { Citation, Flag, Lang, Passage, Region } from "./types.ts";

/**
 * Recherche documentaire de Lawgan, au-dessus de `lawganRetrieve` (lot 5) qui lit UNIQUEMENT la vue
 * content.v_lawgan_corpus (versions publiées, validées, en vigueur, pays actif). Ici on ajoute :
 *  - la portée : pays obligatoire ; juridiction régionale stricte ; exclusion des fiches d'une AUTRE région ;
 *  - la langue : langue de l'utilisateur d'abord, puis repli signalé sur une autre langue validée ;
 *  - un seuil de pertinence (pas de réponse sur une fiche sans rapport) ;
 *  - l'exclusion des citations dont la source n'est pas « vérifiée » ;
 *  - des signaux : vérification ancienne, relecture dépassée, contradiction possible.
 */
export type Entry = CorpusEntry & { score: number };

export interface RetrievalInput {
  question: string; country: string; lang: Lang; region: Region | null; domain: string | null; limit?: number;
  /** Mode démonstration (bases de test seulement). Sinon, toute fiche fictive est EXCLUE, pas seulement signalée. */
  allowDemo?: boolean;
  /** Domaines ouverts par la politique d'ouverture. Absent : pas de restriction (démonstration). Liste vide : rien. */
  openDomains?: readonly string[];
}

/** Fiche fictive de démonstration (jeux de test) : reconnue à son adresse ou à son titre. */
export const isDemoEntry = (e: { slug: string; title: string }) => e.slug.startsWith("demo-") || /^\[(FICTIF|FICTIEF|FICTITIOUS)\]/.test(e.title);
export interface Retrieval {
  entries: Entry[];
  passages: Passage[];
  citations: Map<string, Citation>;
  usedLanguage: Lang | null;
  flags: Flag[];
  /** Des fiches pertinentes existent mais dépendent d'une région que l'on ne connaît pas encore. */
  needsRegion: boolean;
  searches: number;
}

const REGIONAL_JURISDICTION: Record<Region, string> = { "BE-WAL": "BE-WAL-REG", "BE-BRU": "BE-BRU-REG", "BE-VLG": "BE-VLG-REG" };
const isRegional = (code: string) => /-REG$/.test(code);
/** Score minimal du moteur lexical pour qu'une fiche soit retenue (mesuré sur le banc d'essai, voir docs). */
export const MIN_SCORE = 1;
/** Une fiche nettement moins pertinente que la meilleure (moins de la moitié de son score) est écartée. */
export const RELATIVE_SCORE = 0.5;
const DAY = 86_400_000;

/** Fiches applicables à la région : on retire celles qui ne relèvent QUE d'autres régions. */
export function regionScope(entries: Entry[], region: Region | null): { kept: Entry[]; needsRegion: boolean } {
  if (!region) {
    const regionalOnly = entries.filter((e) => e.jurisdictions.length > 0 && e.jurisdictions.every(isRegional));
    const distinct = new Set(regionalOnly.flatMap((e) => e.jurisdictions));
    // Des fiches régionales pertinentes : impossible de choisir sans connaître la région.
    return { kept: entries.filter((e) => !regionalOnly.includes(e)), needsRegion: distinct.size > 0 };
  }
  const code = REGIONAL_JURISDICTION[region];
  return { kept: entries.filter((e) => !e.jurisdictions.some(isRegional) || e.jurisdictions.includes(code)), needsRegion: false };
}

/** Contradiction possible : deux fiches retenues donnent des durées différentes pour un même type de délai. */
export function contradictions(entries: Entry[]): boolean {
  const durations = (e: Entry) => new Set([...(e.sections.deadlines ?? "").matchAll(/(\d+)\s*(jours?|mois|ans?|semaines?|dagen|maanden|jaar|weken|days?|months?|years?|weeks?)/gi)]
    .map((m) => `${m[1]} ${m[2]!.toLowerCase().replace(/s$/, "")}`));
  const withDeadlines = entries.filter((e) => durations(e).size > 0);
  for (let i = 0; i < withDeadlines.length; i++) {
    for (let j = i + 1; j < withDeadlines.length; j++) {
      const a = withDeadlines[i]!, b = withDeadlines[j]!;
      if (a.category !== b.category) continue;
      if (!a.jurisdictions.some((x) => b.jurisdictions.includes(x))) continue;
      const da = durations(a), db = durations(b);
      if (![...da].some((x) => db.has(x))) return true;
    }
  }
  return false;
}

/** Découpe les fiches retenues en passages citables P1, P2… (phrases des sections validées). */
export function buildPassages(entries: Entry[], max = 40): { passages: Passage[]; citations: Map<string, Citation> } {
  const passages: Passage[] = [];
  const citations = new Map<string, Citation>();
  entries.forEach((e, idx) => {
    const blocks: [string, string][] = [["legal_issue", e.legalIssue], ["rights_obligations", e.rightsObligations],
      ...Object.entries(e.sections ?? {}).filter((x): x is [string, string] => typeof x[1] === "string")];
    const verified = e.citations.filter((c) => c.source.verification === "verified");
    for (const [section, text] of blocks) {
      for (const piece of (text ?? "").split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 15)) {
        if (passages.length >= max) return;
        const id = `P${passages.length + 1}`;
        const p: Passage = { id, entry: idx, section, text: piece, language: e.language as Lang };
        passages.push(p);
        // Sources rattachées à la section du passage ; à défaut, les sources de la fiche (validées avec elle).
        const own = verified.filter((c) => c.section === section);
        const srcs = (own.length ? own : verified).map((c) => ({
          sourceId: c.source.id, sourceVersionId: c.source.versionId, title: c.source.title, versionLabel: c.source.versionLabel, pinpoint: c.pinpoint,
          excerpt: c.supportingExcerpt, sourceExcerpt: c.source.excerpt, url: c.source.url, isOfficial: c.source.isOfficial, language: c.source.language,
          inForceFrom: c.source.inForceFrom, inForceTo: c.source.inForceTo, section: c.section,
        }));
        citations.set(id, {
          passageId: id, passage: piece, passageSection: section,
          fiche: { contentId: e.contentId, slug: e.slug, versionId: e.versionId, versionNo: e.versionNo, fingerprint: e.fingerprint, title: e.title,
            language: e.language as Lang, country: e.country, jurisdictions: e.jurisdictions, validFrom: e.validity.from, validTo: e.validity.to,
            verifiedAt: e.verifiedAt, reviewDueAt: e.reviewDueAt, category: e.category },
          sources: srcs,
        });
      }
    }
  });
  return { passages, citations };
}

export async function retrieve(sql: Sql, getIndex: () => Promise<SearchIndex>, q: RetrievalInput, now = new Date()): Promise<Retrieval> {
  const order: Lang[] = [q.lang, ...(["fr", "nl", "en"] as const).filter((l) => l !== q.lang)];
  let searches = 0;
  let offDomain: Retrieval | null = null;
  // Domaine reconnu mais non ouvert : aucune réponse, même si des fiches de ce domaine (ou proches) sont publiées sur le site.
  if (q.openDomains && q.domain && !q.openDomains.includes(q.domain)) {
    return { entries: [], passages: [], citations: new Map(), usedLanguage: null, flags: ["no_source"], needsRegion: false, searches };
  }
  for (const lang of order) {
    // Langue de repli : la question doit retrouver la fiche par ses propres mots. Cela fonctionne grâce aux mots-clés
    // multilingues saisis par la rédaction (ex. « overuren » dans la fiche française). Un « pont » automatique par le
    // vocabulaire du domaine a été essayé puis RETIRÉ : il ramenait des fiches sans rapport (mesuré sur le jeu de contrôle).
    const res = await lawganRetrieve(sql, getIndex, { question: q.question, country: q.country, language: lang, limit: q.limit ?? 6 });
    searches++;
    // Langue de l'utilisateur : la fiche doit partager des mots avec la question (passages). Langue de repli : la
    // question n'est pas dans la langue de la fiche ; on exige alors que la fiche relève du domaine identifié.
    const pool = res.entries.filter((e) => (q.allowDemo === true || !isDemoEntry(e)) && (!q.openDomains || q.openDomains.includes(e.category)));
    const top0 = pool[0]?.score ?? 0;
    let entries: Entry[] = pool.filter((e) => e.country === q.country && e.score >= MIN_SCORE && e.score >= top0 * RELATIVE_SCORE
      && (lang === q.lang ? e.passages.length > 0 : !!q.domain && e.category === q.domain));
    if (lang !== q.lang && entries.length) {
      // Une fiche qui EXISTE dans la langue de l'utilisateur mais n'y a pas été jugée pertinente ne doit pas revenir
      // par la porte de la traduction : le repli ne sert qu'aux fiches absentes de sa langue.
      const own = await sql<{ content_id: string }[]>`
        select distinct content_id from content.v_lawgan_corpus where language = ${q.lang} and content_id in ${sql(entries.map((e) => e.contentId))}`;
      const has = new Set(own.map((r) => r.content_id));
      entries = entries.filter((e) => !has.has(e.contentId));
    }
    if (q.domain && entries.some((e) => e.category === q.domain)) entries = entries.filter((e) => e.category === q.domain);
    if (!entries.length) continue;
    const scoped = regionScope(entries, q.region);
    const top = scoped.kept.slice(0, 3);
    if (!top.length && !scoped.needsRegion) continue;
    const flags: Flag[] = [];
    if (lang !== q.lang) flags.push("language_fallback");
    if (top.some((e) => now.getTime() - new Date(e.verifiedAt).getTime() > 365 * DAY)) flags.push("old_verification");
    if (top.some((e) => e.reviewDueAt && new Date(e.reviewDueAt).getTime() < now.getTime())) flags.push("review_overdue");
    if (contradictions(top)) flags.push("possible_contradiction");
    if (top.some(isDemoEntry)) flags.push("fictitious_demo");
    const built = buildPassages(top);
    const found: Retrieval = { entries: top, ...built, usedLanguage: lang, flags, needsRegion: scoped.needsRegion && !top.length, searches };
    // Domaine reconnu, mais aucune fiche de ce domaine dans la langue de l'utilisateur (mots communs par hasard, ex.
    // « pay » et « payment ») : une fiche du BON domaine dans une autre langue passe d'abord ; celle-ci sert à défaut.
    if (lang === q.lang && q.domain && !entries.some((e) => e.category === q.domain)) { offDomain = found; continue; }
    return found;
  }
  if (offDomain) return { ...offDomain, searches };
  return { entries: [], passages: [], citations: new Map(), usedLanguage: null, flags: ["no_source"], needsRegion: false, searches };
}
