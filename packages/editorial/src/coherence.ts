/**
 * Cohérence d'une traduction juridique : contrôle automatique et déterministe (aucune IA, aucun service externe).
 * Il compare ce qui change le SENS d'une règle : durées, pourcentages, montants, articles, dates, nombre de points d'une
 * liste, exceptions, nuances (« en principe »), généralisations (« toujours »), conseil personnel.
 * Il ne remplace pas la relecture par un juriste compétent dans les deux langues : il signale, le juriste tranche.
 * Une alerte « blocking » empêche la validation, sauf justification écrite du validateur (réserves de validation).
 */
export type Lang = "fr" | "nl" | "en";
export type CoherenceCode =
  | "not_translated" | "section_missing" | "section_added" | "duration_differs" | "percentage_differs" | "amount_differs" | "article_differs" | "date_differs"
  | "number_differs" | "items_differ" | "exception_lost" | "hedge_lost" | "right_widened" | "negation_differs" | "modality_differs" | "personal_advice";
export interface CoherenceIssue { code: CoherenceCode; severity: "blocking" | "warning"; section: string; reference: string; translation: string }
export type TextBySection = Record<string, string>;

const WORDS: Record<Lang, Record<string, number>> = {
  fr: { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, soixante: 60 },
  nl: { twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10, elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15, zestien: 16, twintig: 20, dertig: 30, zestig: 60 },
  en: { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, sixty: 60 },
};
const UNITS: Record<Lang, [RegExp, string][]> = {
  fr: [[/jours?\s+ouvrables?/, "working_day"], [/jours?/, "day"], [/semaines?/, "week"], [/mois/, "month"], [/ans?|années?/, "year"]],
  nl: [[/werkdag(?:en)?/, "working_day"], [/(?:kalender)?dag(?:en)?/, "day"], [/we(?:ek|ken)/, "week"], [/maand(?:en)?/, "month"], [/jaar|jaren/, "year"]],
  en: [[/working\s+days?/, "working_day"], [/(?:calendar\s+)?days?/, "day"], [/weeks?/, "week"], [/months?/, "month"], [/years?/, "year"]],
};
const ONE: Record<Lang, string> = { fr: "un|une", nl: "een|één", en: "one" };
const MONTHS: Record<Lang, string[]> = {
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  nl: ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"],
  en: ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"],
};
const B = "(?<![\\p{L}\\p{N}])"; const E = "(?![\\p{L}\\p{N}])";
const list = (words: string) => new RegExp(`${B}(?:${words})${E}`, "giu");
const EXCEPTION: Record<Lang, RegExp> = {
  fr: list("sauf|excepté|hormis|à moins que?|à l['’]exception|exceptions?|ne s['’]applique(?:nt)? pas"),
  nl: list("behalve|tenzij|uitgezonderd|met uitzondering|uitzondering(?:en)?|(?:is|zijn) niet van toepassing|gelden? niet"),
  en: list("except|unless|exceptions?|excluding|(?:does|do) not apply|apart from"),
};
const HEDGE: Record<Lang, RegExp> = {
  fr: list("en principe|en règle générale|généralement|habituellement|le plus souvent"),
  nl: list("in principe|in de regel|doorgaans|meestal|over het algemeen|gewoonlijk"),
  en: list("in principle|as a rule|generally|usually|normally|in most cases"),
};
const UNIVERSAL: Record<Lang, RegExp> = {
  fr: list("toujours|dans tous les cas|tout le monde|garanti[es]*|sans condition|quoi qu['’]il arrive"),
  nl: list("altijd|in alle gevallen|iedereen|gegarandeerd|zonder voorwaarde(?:n)?|hoe dan ook"),
  en: list("always|in all cases|in every case|everyone|guaranteed|unconditional(?:ly)?|no matter what"),
};
const NEGATION: Record<Lang, RegExp> = { fr: list("ne|n['’]\\p{L}+|aucune?|jamais|sans"), nl: list("niet|geen|nooit|zonder"), en: list("not|no|cannot|never|without|n['’]t") };
const MUST: Record<Lang, RegExp> = { fr: list("doit|doivent|devez|obligatoire(?:ment)?|obligé[es]*|il faut"), nl: list("moet|moeten|verplicht|dient|dienen"), en: list("must|have to|has to|required|mandatory|shall") };
const ADVICE: Record<Lang, RegExp> = {
  fr: list("je vous conseille|nous vous conseillons|nous vous recommandons|dans votre cas|vous avez droit à coup sûr|vous gagnerez|vous devriez (?:porter plainte|attaquer|refuser)"),
  nl: list("ik raad u aan|wij raden u aan|we raden je aan|in uw geval|in jouw geval|u zult winnen|u zou moeten (?:klagen|weigeren)"),
  en: list("i advise you|we advise you|we recommend that you|in your case|you will win|you should (?:sue|refuse|file)"),
};

const count = (t: string, re: RegExp) => [...t.matchAll(re)].length;
const uniq = (xs: string[]) => [...new Set(xs)].sort();
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Repères chiffrés d'un texte, sous une forme commune aux trois langues. */
export function legalMarks(text: string, lang: Lang) {
  let t = ` ${text.toLowerCase().normalize("NFC").replace(/[\u00a0\u202f]/g, " ")} `;
  const take = (re: RegExp, f: (m: RegExpMatchArray) => string) => {
    const out: string[] = [];
    t = t.replace(re, (...a) => { const m = a.slice(0, a.findIndex((x) => typeof x === "number")) as unknown as RegExpMatchArray; out.push(f(m)); return " \u0001 "; });
    return uniq(out);
  };
  const pad = (n: string | number) => String(n).padStart(2, "0");
  const months = MONTHS[lang].join("|");
  const dates = uniq([
    ...take(new RegExp(`(\\d{1,2})(?:er|st|nd|rd|th|e)?\\s+(${months})\\s+(\\d{4})`, "gu"), (m) => `${m[3]}-${pad(MONTHS[lang].indexOf(m[2]!) + 1)}-${pad(m[1]!)}`),
    ...take(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/gu, (m) => `${m[3]}-${pad(m[2]!)}-${pad(m[1]!)}`),
    ...take(/(\d{4})-(\d{2})-(\d{2})/gu, (m) => `${m[1]}-${m[2]}-${m[3]}`),
  ]);
  const articles = uniq([
    ...take(/\b([ivx]+\.\d+(?:\/\d+)?)/gu, (m) => m[1]!),
    ...take(/\b(?:art(?:icles?|ikel(?:en)?|s?\.))\s*(\d+(?:[./]\d+)*(?:bis|ter|quater)?)/gu, (m) => m[1]!.replace(/\.$/, "")),
    ...take(/§\s*(\d+)(?:er|e)?/gu, (m) => `§${m[1]}`),
  ]);
  // « neuf » veut aussi dire « nouveau » (bien neuf) : lu comme un nombre seulement devant une unité de temps.
  const units = UNITS[lang].map(([u]) => u.source).join("|");
  for (const [w, n] of Object.entries(WORDS[lang])) t = t.replace(new RegExp(`${B}${w}${E}${w === "neuf" ? `(?=\\s+(?:${units}))` : ""}`, "gu"), String(n));
  const num = "(\\d+(?:[.,]\\d+)?)";
  const percentages = take(new RegExp(`${num}\\s*(?:%|pour\\s?cent|procent|per\\s?cent|percent)`, "gu"), (m) => m[1]!.replace(",", "."));
  const amounts = uniq([
    ...take(new RegExp("(?:€|eur)\\s*(\\d[\\d .,]*)", "gu"), (m) => m[1]!.replace(/[ .,](?=\d{3}(?!\d))/g, "").replace(",", ".").replace(/[ .]+$/, "")),
    ...take(new RegExp("(\\d[\\d .,]*)\\s*(?:€|euros?|eur)", "gu"), (m) => m[1]!.replace(/[ .,](?=\d{3}(?!\d))/g, "").replace(",", ".").replace(/[ .]+$/, "")),
  ]);
  const durations: string[] = [];
  for (const [u, key] of UNITS[lang]) {
    durations.push(...take(new RegExp(`(\\d+)\\s*(?:à|tot|to|-)\\s*(\\d+)\\s+(?:${u.source})${E}`, "gu"), (m) => `${m[1]}-${m[2]} ${key}`));
    durations.push(...take(new RegExp(`(\\d+)[\\s-]*(?:${u.source})${E}`, "gu"), (m) => `${m[1]} ${key}`));
    durations.push(...take(new RegExp(`${B}(?:${ONE[lang]})\\s+(?:${u.source})${E}`, "gu"), () => `1 ${key}`));
  }
  const numbers = uniq([...t.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", ".")));
  return { dates, articles, percentages, amounts, durations: uniq(durations), numbers };
}

const items = (t: string) => t.split("\n").filter((l) => /^\s*(?:[-•*–]|\d+[.)])\s+/.test(l)).length;

/** Compare une traduction à son original, section par section. */
export function compareTranslation(ref: TextBySection, refLang: Lang, tr: TextBySection, trLang: Lang): CoherenceIssue[] {
  const out: CoherenceIssue[] = [];
  const add = (code: CoherenceCode, severity: "blocking" | "warning", section: string, reference = "", translation = "") => out.push({ code, severity, section, reference, translation });
  for (const section of new Set([...Object.keys(ref), ...Object.keys(tr)])) {
    const a = (ref[section] ?? "").trim(); const b = (tr[section] ?? "").trim();
    if (!a && !b) continue;
    if (a && !b) { add("section_missing", "blocking", section); continue; }
    if (!a && b) { add("section_added", "blocking", section); continue; }
    if (a === b && refLang !== trLang && a.length > 40) { add("not_translated", "blocking", section); continue; }
    const ma = legalMarks(a, refLang); const mb = legalMarks(b, trLang);
    const cmp = (k: keyof typeof ma, code: CoherenceCode, severity: "blocking" | "warning" = "blocking") => {
      if (!same(ma[k], mb[k])) add(code, severity, section, ma[k].join(", ") || "—", mb[k].join(", ") || "—");
    };
    cmp("durations", "duration_differs"); cmp("percentages", "percentage_differs"); cmp("amounts", "amount_differs");
    cmp("articles", "article_differs"); cmp("dates", "date_differs"); cmp("numbers", "number_differs", "warning");
    if (items(a) !== items(b)) add("items_differ", "blocking", section, String(items(a)), String(items(b)));
    const n = (re: Record<Lang, RegExp>) => [count(a, re[refLang]), count(b, re[trLang])] as const;
    const [ea, eb] = n(EXCEPTION);
    if (ea > 0 && eb === 0) add("exception_lost", "blocking", section, String(ea), "0");
    const [ha, hb] = n(HEDGE);
    if (ha > 0 && hb === 0) add("hedge_lost", "blocking", section, String(ha), "0");
    const [ua, ub] = n(UNIVERSAL);
    if (ub > 0 && ua === 0) add("right_widened", "blocking", section, "0", String(ub));
    const [na, nb] = n(NEGATION);
    if ((na === 0) !== (nb === 0)) add("negation_differs", "warning", section, String(na), String(nb));
    const [oa, ob] = n(MUST);
    if ((oa === 0) !== (ob === 0)) add("modality_differs", "warning", section, String(oa), String(ob));
    if (count(b, ADVICE[trLang]) > 0) add("personal_advice", "blocking", section);
  }
  return out;
}

/** Conseil personnel ou promesse dans un texte d'information générale (toutes langues). */
export const personalAdvice = (t: string, lang: Lang) => [...t.matchAll(ADVICE[lang])].map((m) => m[0]);

// ------------------------------------------------------------------ Comparaison de deux textes de la même langue
export interface DiffPart { type: "same" | "added" | "removed"; text: string }
/** Différence mot à mot (plus longue sous-suite commune). Au-delà de 1 500 mots, comparaison par lignes. */
export function diffText(a: string, b: string): DiffPart[] {
  if (a === b) return a ? [{ type: "same", text: a }] : [];
  const words = (s: string): string[] => s.match(/\s+|[^\s]+/g) ?? [];
  let x = words(a); let y = words(b);
  if (x.length > 3000 || y.length > 3000) { x = a.split(/(?<=\n)/); y = b.split(/(?<=\n)/); }
  const m = x.length; const n = y.length;
  const L = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i]![j] = x[i] === y[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: DiffPart[] = [];
  const push = (type: DiffPart["type"], text: string) => { const l = out.at(-1); if (l?.type === type) l.text += text; else out.push({ type, text }); };
  let i = 0; let j = 0;
  while (i < m && j < n) {
    if (x[i] === y[j]) { push("same", x[i]!); i++; j++; }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) push("removed", x[i++]!);
    else push("added", y[j++]!);
  }
  while (i < m) push("removed", x[i++]!);
  while (j < n) push("added", y[j++]!);
  return out;
}
