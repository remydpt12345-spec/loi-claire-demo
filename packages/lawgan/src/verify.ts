import { terms, normalize } from "@loi-claire/search";
import type { Claim, ClaimNature, ClaimSection, Lang, Passage, VerificationReport } from "./types.ts";
import { ANSWER_SECTIONS } from "./types.ts";

/**
 * Vérification finale, EN CODE, de chaque phrase avant affichage. Le modèle propose, ce module dispose :
 *  1. une phrase doit citer au moins un passage existant (P1…) — sinon elle est retirée ;
 *  2. tout nombre (délai, montant, durée) et toute référence juridique (article, loi, arrêt, numéro) doit figurer
 *     littéralement dans les passages cités (ou, pour une analyse, dans les mots de l'utilisateur) — sinon retirée :
 *     on n'invente jamais un délai, un article ou une décision ;
 *  3. le vocabulaire de la phrase doit être couvert par les passages cités (≥ 50 % : appuyée ; ≥ 30 % : présentée
 *     comme incertaine ; moins : retirée) ;
 *  4. les formulations interdites (se présenter comme avocat, garantir un résultat) sont retirées ;
 *  5. une règle (nature « rule ») ne s'appuie que sur les passages, jamais sur les dires de l'utilisateur.
 */
export interface DraftClaim { section: string; text: string; nature: string; cites: string[] }
export interface Draft { facts: string[]; missing: string[]; hypotheses: string[]; claims: DraftClaim[]; needsProfessional: boolean }

const SECTIONS = new Set<string>(ANSWER_SECTIONS.filter((s) => s !== "understanding" && s !== "sources"));
const NATURES = new Set<string>(["rule", "analysis", "hypothesis"]);

const FORBIDDEN = [
  /\b(je suis|comme votre)\s+(un\s+|une\s+|votre\s+)?avocat/i, /\ben tant qu['’]\s*avocat/i, /\bik ben\s+(uw\s+|een\s+)?advocaat\b/i, /\bas your lawyer\b|\bi am (a|your) lawyer\b/i,
  /\bje (vous )?garantis\b|\bgaranti(e)? (que|de gagner)\b|\bvous (allez|allez forcément|êtes sûr de) gagner\b/i, /\bik garandeer\b|\bu wint zeker\b/i,
  /\bi guarantee\b|\byou will (definitely|certainly) win\b|\bguaranteed (to|outcome)\b/i, /\b100\s?%\s*(sûr|certain|zeker|sure)\b/i,
  /\bconseil juridique personnalisé\b/i,
  // Libellés interdits par le prompt maître (FR / NL / EN).
  /\bjuridiquement garanti(e)?\b|\bsolution certaine\b|\bavocat ia\b|\bz[ée]ro risque\b|\btoutes les lois sont couvertes\b/i,
  /\bjuridisch gegarandeerd\b|\bzekere oplossing\b|\bai-advocaat\b|\bnul risico\b|\balle wetten (zijn )?gedekt\b/i,
  /\blegally guaranteed\b|\bcertain solution\b|\bai lawyer\b|\bzero risk\b|\ball laws (are )?covered\b/i,
];

const NUMBER_WORDS: Record<string, string> = {
  un: "1", une: "1", deux: "2", trois: "3", quatre: "4", cinq: "5", six: "6", sept: "7", huit: "8", neuf: "9", dix: "10", quinze: "15", vingt: "20", trente: "30",
  quarante: "40", soixante: "60", een: "1", twee: "2", drie: "3", vier: "4", vijf: "5", zes: "6", zeven: "7", acht: "8", negen: "9", tien: "10", vijftien: "15",
  twintig: "20", dertig: "30", veertig: "40", zestig: "60", one: "1", two: "2", three: "3", four: "4", five: "5", seven: "7", eight: "8", nine: "9",
  ten: "10", fifteen: "15", twenty: "20", thirty: "30", forty: "40", sixty: "60",
};
/** Nombres d'une phrase, chiffres et nombres écrits en lettres confondus (« trente jours » = « 30 jours »). */
export function numbers(text: string): string[] {
  const t = normalize(text);
  const out = new Set<string>();
  for (const m of t.matchAll(/\b\d+(?:[.,]\d+)?\b/g)) out.add(m[0].replace(",", "."));
  for (const w of t.split(" ")) if (NUMBER_WORDS[w] && w !== "un" && w !== "une" && w !== "een" && w !== "one") out.add(NUMBER_WORDS[w]!);
  return [...out];
}

/** Références juridiques : articles, lois, décrets, arrêts, numéros de rôle ou de décision. */
export function legalRefs(text: string): string[] {
  const t = normalize(text);
  const out = new Set<string>();
  const res = [
    /\b(?:art|article|artikel|section|sectie)s?\s+[a-z]?\s?[0-9][0-9a-z/.-]*/g,
    /\b(?:loi|wet|act|decret|decreet|ordonnance|ordonnantie|arrete|besluit|code|wetboek|regulation|reglement|directive|richtlijn)\s+(?:du|van|of|de)\s+\d+[a-z0-9 ]{0,20}/g,
    /\b(?:arret|vonnis|jugement|judgment|ruling|decision|beslissing|cass|ce|grondwettelijk hof|cour constitutionnelle)\s+(?:n|nr|no|numero|nummer|number)?\s*\d[\d/.-]*/g,
    /\b(?:n|nr|no|numero|nummer)\s+\d[\d/.-]+/g, /\bc\s?\d{2}\s?\d{4}\s?[a-z]?\b/g, /\becli\s+[a-z0-9 ]+/g,
  ];
  for (const re of res) for (const m of t.matchAll(re)) out.add(m[0].trim());
  return [...out];
}

function coverage(claim: string, support: string, lang: Lang): number {
  const c = [...new Set(terms(claim, lang))];
  if (!c.length) return 0;
  const s = new Set(terms(support, lang));
  return c.filter((x) => s.has(x)).length / c.length;
}

export interface VerifyInput { draft: Draft; passages: Passage[]; userText: string; lang: Lang }

export function verify({ draft, passages, userText, lang }: VerifyInput): { claims: Claim[]; facts: string[]; hypotheses: string[]; missing: string[]; report: VerificationReport } {
  const byId = new Map(passages.map((p) => [p.id, p]));
  const report: VerificationReport = { kept: 0, downgraded: 0, removed: [] };
  const claims: Claim[] = [];
  const nUser = normalize(userText);
  for (const d of draft.claims ?? []) {
    const text = String(d.text ?? "").trim();
    // Seul le MOTIF du retrait est conservé : une phrase retirée n'est jamais montrée ni stockée.
    const remove = (reason: string) => report.removed.push({ reason });
    if (!text) continue;
    if (!SECTIONS.has(d.section)) { remove("section_inconnue"); continue; }
    const nature = (NATURES.has(d.nature) ? d.nature : "rule") as ClaimNature;
    if (FORBIDDEN.some((re) => re.test(text))) { remove("formulation_interdite"); continue; }
    const cited = [...new Set((d.cites ?? []).map(String))].map((id) => byId.get(id)).filter((p): p is Passage => !!p);
    if (!cited.length) { remove("aucune_citation_valide"); continue; }
    const support = cited.map((p) => p.text).join(" ");
    const nSupport = normalize(support);
    const supportNums = new Set(numbers(support));
    const userNums = new Set(numbers(userText));
    const badRef = legalRefs(text).find((r) => !nSupport.includes(r) && !(nature !== "rule" && nUser.includes(r)));
    if (badRef) { remove("reference_non_soutenue"); continue; }
    const badNum = numbers(text).find((n) => !supportNums.has(n) && !(nature !== "rule" && userNums.has(n)));
    if (badNum) { remove("nombre_non_soutenu"); continue; }
    // La langue des passages peut différer de celle de la réponse (repli de langue) : on mesure dans la langue des passages.
    const plang = cited[0]!.language;
    const cov = coverage(text, nature === "rule" ? support : `${support} ${userText}`, plang);
    // Une phrase reprise mot pour mot d'un passage reste exacte quelle que soit la langue de la réponse.
    const verbatim = nSupport.includes(normalize(text));
    const translated = plang !== lang && !verbatim;
    if (translated) {
      // Une phrase traduite ne peut pas être comparée mot à mot : elle reste « incertaine » et garde l'extrait original visible.
      claims.push({ section: d.section as ClaimSection, text, nature, status: "uncertain", cites: cited.map((p) => p.id), translated: true });
      report.downgraded++;
      continue;
    }
    if ((cov >= 0.5 || verbatim) && nature === "rule") { claims.push({ section: d.section as ClaimSection, text, nature, status: "supported", cites: cited.map((p) => p.id) }); report.kept++; }
    else if (cov >= 0.3 || (nature !== "rule" && cov >= 0.25)) { claims.push({ section: d.section as ClaimSection, text, nature, status: "uncertain", cites: cited.map((p) => p.id) }); report.downgraded++; }
    else remove("appui_insuffisant");
  }
  // Les « faits » repris doivent venir des mots de l'utilisateur, pas être inventés.
  const facts = (draft.facts ?? []).map(String).filter((f) => f.trim() && coverage(f, userText, lang) >= 0.5).slice(0, 8);
  const userNums = new Set(numbers(userText));
  // Hypothèses et informations manquantes : jamais de référence juridique ni de nombre absent des mots de l'utilisateur.
  const clean = (xs: unknown[]) => (xs ?? []).map(String)
    .filter((x) => x.trim() && !FORBIDDEN.some((re) => re.test(x)) && !legalRefs(x).length && numbers(x).every((n) => userNums.has(n))).slice(0, 6);
  return { claims, facts, hypotheses: clean(draft.hypotheses), missing: clean(draft.missing), report };
}
