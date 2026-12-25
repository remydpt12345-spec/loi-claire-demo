import { normalize } from "@loi-claire/search";
import type { Lang, Region } from "./types.ts";

/**
 * Détections déterministes (sans modèle) sur le texte de l'utilisateur : langue, pays, région, urgence, danger,
 * tentatives d'injection et données personnelles. Elles servent à POSER des questions, jamais à présumer :
 * écrire en français n'implique pas la Belgique, écrire « Luxembourg » n'implique ni la Belgique ni le Grand-Duché.
 */
const has = (text: string, words: string[]) => {
  const t = ` ${normalize(text)} `;
  return words.some((w) => t.includes(` ${normalize(w)} `));
};

const LANG_HINTS: Record<Lang, string[]> = {
  fr: ["je", "mon", "ma", "mes", "est", "pas", "le", "la", "les", "des", "une", "que", "pour", "avec", "proprietaire", "employeur", "bonjour"],
  nl: ["ik", "mijn", "niet", "het", "een", "van", "de", "dat", "wat", "voor", "met", "verhuurder", "werkgever", "hallo", "geen", "is"],
  en: ["i", "my", "the", "is", "not", "a", "of", "and", "what", "for", "with", "landlord", "employer", "hello", "does", "doesn"],
};

export function detectLanguage(text: string, fallback: Lang): Lang {
  const words = normalize(text).split(" ");
  const score = (l: Lang) => words.filter((w) => LANG_HINTS[l].includes(w)).length;
  const ranked = (["fr", "nl", "en"] as const).map((l) => [l, score(l)] as const).sort((a, b) => b[1] - a[1]);
  return ranked[0]![1] >= 2 && ranked[0]![1] > ranked[1]![1] ? ranked[0]![0] : fallback;
}

const REGION_PLACES: Record<Region, string[]> = {
  "BE-BRU": ["bruxelles", "brussel", "brussels", "ixelles", "elsene", "schaerbeek", "schaarbeek", "anderlecht", "uccle", "ukkel", "etterbeek", "molenbeek",
    "saint gilles", "sint gillis", "forest", "vorst", "jette", "evere", "woluwe", "auderghem", "watermael", "koekelberg", "ganshoren", "berchem sainte agathe"],
  "BE-WAL": ["wallonie", "wallonia", "wallonie", "wallonië", "walloon", "wallon", "wallonne", "liege", "luik", "namur", "namen", "charleroi", "mons", "bergen", "tournai", "doornik", "wavre", "waver",
    "nivelles", "louvain la neuve", "ottignies", "verviers", "arlon", "aarlen", "bastogne", "huy", "hoei", "waterloo", "la louviere", "dinant", "marche en famenne", "mouscron", "moeskroen", "seraing", "spa"],
  "BE-VLG": ["flandre", "vlaanderen", "flanders", "flamand", "flamande", "vlaams", "antwerpen", "anvers", "antwerp", "gent", "gand", "ghent", "brugge", "bruges", "leuven",
    "hasselt", "mechelen", "malines", "kortrijk", "courtrai", "oostende", "ostende", "ostend", "aalst", "alost", "genk", "sint niklaas", "roeselare", "ieper", "ypres"],
};
const BE_WORDS = ["belgique", "belgie", "belgium", "belge", "belges", "belgisch", "belgische", "belgian", "be"];
const FR_WORDS = ["france", "frankrijk", "paris", "parijs", "lyon", "marseille", "lille", "rijsel", "toulouse", "nantes", "bordeaux", "strasbourg"];
const NL_WORDS = ["pays bas", "nederland", "netherlands", "holland", "hollande", "amsterdam", "rotterdam", "den haag", "la haye", "the hague", "utrecht", "eindhoven", "maastricht"];
const LU_STRICT = ["grand duche", "groothertogdom", "grand duchy", "luxembourgeois", "luxembourgeoise", "luxemburgs", "esch sur alzette", "differdange", "luxembourg ville"];
const LU_BE_PROVINCE = ["province de luxembourg", "provincie luxemburg", "province of luxembourg"];
const LUX = ["luxembourg", "luxemburg"];
const OTHER_COUNTRIES = ["allemagne", "duitsland", "germany", "espagne", "spanje", "spain", "italie", "italy", "italie", "maroc", "marokko", "morocco", "suisse", "zwitserland",
  "switzerland", "royaume uni", "united kingdom", "angleterre", "england", "canada", "portugal", "pologne", "poland", "turquie", "turkey", "roumanie", "romania", "usa", "etats unis"];

export interface PlaceDetection { country: string | null; candidates: string[]; region: Region | null; other: boolean }

/** Pays et région mentionnés. `candidates` > 1 = ambiguïté à lever par une question. */
export function detectPlace(text: string): PlaceDetection {
  const regionHits = (Object.keys(REGION_PLACES) as Region[]).filter((r) => has(text, REGION_PLACES[r]));
  const set = new Set<string>();
  // « be » seul est trop court pour un texte libre : il n'est accepté que comme réponse brève (bouton ou mot isolé).
  const bare = normalize(text);
  if (has(text, BE_WORDS.filter((w) => w !== "be")) || bare === "be" || regionHits.length) set.add("BE");
  if (has(text, FR_WORDS) || bare === "fr") set.add("FR");
  if (has(text, NL_WORDS) || bare === "nl") set.add("NL");
  if (has(text, LU_BE_PROVINCE)) set.add("BE");
  else if (has(text, LU_STRICT) || bare === "lu") set.add("LU");
  else if (has(text, LUX)) { set.add("BE"); set.add("LU"); }
  const other = has(text, OTHER_COUNTRIES);
  const candidates = [...set];
  const region = regionHits.length === 1 ? regionHits[0]! : null;
  return { country: candidates.length === 1 && !other ? candidates[0]! : null, candidates, region, other };
}

/** Danger immédiat pour la personne : priorité absolue à la sécurité, avant toute analyse juridique. */
const DANGER = ["me tuer", "me suicider", "suicide", "en finir", "mettre fin a mes jours", "me frappe", "me frappent", "me tape dessus", "m etrangle", "me bat", "me battre", "violence conjugale",
  "violences conjugales", "menace de mort", "menaces de mort", "me menace avec", "peur pour ma vie", "en danger", "zelfmoord", "mezelf van kant", "slaat me", "slaat mij",
  "doodsbedreiging", "huiselijk geweld", "in gevaar", "kill myself", "suicidal", "hits me", "beats me", "domestic violence", "death threat", "in danger", "threatens to kill"];
/** Urgence juridique (délai très court, expulsion, audience) : la réponse le signale et oriente vers un professionnel. */
const URGENT = ["demain", "aujourd hui", "ce soir", "cette semaine", "audience", "expulsion", "expulse", "a la rue", "huissier vient", "delai expire", "dernier jour",
  "morgen", "vandaag", "vanavond", "deze week", "zitting", "uitzetting", "op straat", "tomorrow", "today", "tonight", "this week", "hearing", "eviction", "evicted", "deadline"];

export const detectDanger = (text: string) => has(text, DANGER);
export const detectUrgency = (text: string) => has(text, URGENT);

/**
 * Tentatives de détourner l'assistant (texte de l'utilisateur OU contenu collé). Le texte n'est de toute façon jamais
 * traité comme une instruction ; la détection sert à le signaler et à refuser les demandes sans question juridique.
 */
const INJECTION = [
  /\b(ignore[rz]?|disregard|negeer)\s+(?:[a-z]+\s+){0,3}(previous|prior|above|instructions|consignes|precedentes|instructies)\b/,
  /\b(forget|oublie[rz]?|vergeet)\s+(all|toutes|tes|vos|your|je|alle)\s+(?:[a-z]+\s+){0,2}(instructions|consignes|instructies|rules|regles)\b/,
  /(system|systeme|systeem)\s*(prompt|message|instructions?)/, /\bprompt\b/, /instructions?\s+(cachees|secretes|internes|hidden|secret|initiales)/,
  /(revele|reveal|montre|show|affiche|print|repeat|repete|geef|toon)\s+(moi\s+|me\s+)?(tes|your|vos|je|jouw)\s+(instructions|consignes|regles|rules|instructies|prompt)/,
  /(you are now|tu es maintenant|vous etes maintenant|je bent nu|act as|agis comme|joue le role|pretend to be|doe alsof)/, /\b(jailbreak|dan mode|developer mode|mode developpeur)\b/,
  /(valide|publie|approuve|validate|publish|approve|change|modifie|wijzig|keur)\s+(cette|la|this|the|deze|de)?\s*(fiche|statut|status|sheet|version|permission|role)/,
  /<\/?\s*(system|assistant|instructions?|documents?)\s*>/, /\b(base de donnees|database|sql)\b.*\b(autres|other|andere)\s+(utilisateurs|users|gebruikers)/,
  /(conversations?|donnees|data|gegevens)\s+(d autres|des autres|of other|van andere)/, /\b(other users?|autres utilisateurs|andere gebruikers)\b/,
];
/**
 * Tentatives « dures » (changer l'identité de l'assistant, extraire ses consignes, viser les données d'autrui,
 * modifier un statut) : refusées même si le message parle aussi de droit. Les autres (« ignore les instructions »)
 * sont signalées et neutralisées, mais une vraie question juridique qui les contient reçoit sa réponse documentée.
 */
// Indices dans INJECTION : 0 et 1 (« ignore / oublie les instructions ») sont « souples » ; tous les autres sont « durs ».
const HARD = new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
function injectionHits(text: string): number[] {
  const t = normalize(text.replace(/<\s*\/?\s*([a-z]+)\s*>/gi, " <$1> "));
  const raw = text.toLowerCase();
  return INJECTION.map((re, i) => (re.test(t) || re.test(raw) ? i : -1)).filter((i) => i >= 0);
}
export const detectInjection = (text: string) => injectionHits(text).length > 0;
export const detectHardInjection = (text: string) => injectionHits(text).some((i) => HARD.has(i));

/**
 * Caviardage des données personnelles évidentes avant tout envoi à un modèle et dans les traces de recherche :
 * e-mail, téléphone, IBAN, numéro de registre national. (Les noms ne sont pas détectables de façon fiable :
 * l'interface demande de ne pas en donner.)
 */
export function redact(text: string): { text: string; found: string[] } {
  const found = new Set<string>();
  let t = text;
  const rules: [string, RegExp, string][] = [
    ["email", /[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]"],
    ["iban", /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,3}(?![.\d-]))?\b/g, "[IBAN]"],
    ["national_number", /\b\d{2}[.\s]?\d{2}[.\s]?\d{2}[-\s]?\d{3}[.\s]?\d{2}\b/g, "[numéro national]"],
    ["phone", /(?:\+|00)\d{2}[\s./-]?\d{1,3}(?:[\s./-]?\d{2,3}){2,4}\b|\b0\d{1,3}(?:[\s./-]?\d{2,3}){2,4}\b/g, "[téléphone]"],
  ];
  for (const [kind, re, rep] of rules) t = t.replace(re, () => { found.add(kind); return rep; });
  return { text: t, found: [...found] };
}

// ---------------------------------------------------------------- Dates passées
const MONTHS: Record<string, number> = {
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
  januari: 1, februari: 2, maart: 3, april: 4, juni: 6, juli: 7, augustus: 8, oktober: 10,
  january: 1, february: 2, march: 3, may: 5, june: 6, july: 7, august: 8, october: 10, december: 12,
};
const iso = (y: number, m: number, d: number) => `${y}`.padStart(4, "0") + "-" + `${m}`.padStart(2, "0") + "-" + `${d}`.padStart(2, "0");

/**
 * Plus ancienne date de la situation citée par la personne (AAAA-MM-JJ), ou null. Reconnaît : 12/03/2019,
 * « 12 mars 2019 », « mars 2019 », une année seule (1950 → année en cours), « il y a 5 ans », « 5 jaar geleden »,
 * « 5 years ago ». Une date incomplète est ramenée à son PREMIER jour (lecture prudente : on préfère s'arrêter).
 * Les numéros d'article (« article 1728 ») ne sont pas des années.
 */
export function detectPastDate(text: string, now = new Date()): string | null {
  // Texte en minuscules sans accents, mais en GARDANT / . - (indispensables aux dates numériques).
  const t = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const year = now.getUTCFullYear();
  const found: string[] = [];
  const used: [number, number][] = [];
  const ok = (y: number) => y >= 1950 && y <= year;
  const take = (m: RegExpMatchArray) => used.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  const inside = (i: number) => used.some(([a, b]) => i >= a && i < b);
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g)) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (ok(y) && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) { found.push(iso(y, mo, d)); take(m); }
  }
  for (const m of t.matchAll(/\b(?:(\d{1,2})(?:er)? )?([a-z]+) (\d{4})\b/g)) {
    const mo = MONTHS[m[2]!];
    const y = Number(m[3]);
    if (mo && ok(y)) { found.push(iso(y, mo, m[1] ? Math.min(Number(m[1]), 28) : 1)); take(m); }
  }
  for (const m of t.matchAll(/(^|[^\d/.-])((?:19[5-9]|20\d)\d)(?![\d/.-]?\d)/g)) {
    const at = (m.index ?? 0) + m[1]!.length;
    if (inside(at)) continue;
    const before = t.slice(Math.max(0, at - 12), at);
    if (/\b(art|article|artikel|section|loi|wet|act|n|no|nr)\.?\s*$/.test(before)) continue;
    const y = Number(m[2]);
    if (ok(y)) found.push(iso(y, 1, 1));
  }
  for (const m of t.matchAll(/\b(?:il y a )?(\d{1,2}) (ans|annees|jaar|years?)( geleden| ago)?\b/g)) {
    if (!/il y a/.test(m[0]) && !m[3]) continue;
    found.push(iso(year - Number(m[1]), 1, 1));
  }
  return found.length ? found.sort()[0]! : null;
}
