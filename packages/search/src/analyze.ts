/**
 * Analyse du texte (documents et questions) : minuscules, sans accents, mots vides retirés, racine simple.
 * Volontairement sans dépendance ni service extérieur : le même code tourne sur le serveur, dans les tests et
 * (plus tard) dans Lawgan.
 */
export type Lang = "fr" | "nl" | "en";

export const normalize = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[’'`]/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();

const STOP: Record<Lang, Set<string>> = {
  fr: new Set(("je j me m moi mon ma mes le la les l un une des de du d a au aux et ou en est c ce ca cela ces cet cette que qu qui quoi " +
    "pour par sur pas plus il elle on nous vous ils elles y se s n ne t tu te toi ton ta tes son sa ses leur leurs avec dans comment " +
    "quel quelle quels quelles ai as avons avez ont suis es sommes etes sont etait ete etre avoir fait faire faut peux peut veux veut " +
    "voudrais puis dois doit tres trop bien aussi encore deja toujours jamais rien tout tous toute toutes mais donc car si alors " +
    "quand chez sans sous entre vers apres avant depuis lui eux ici la-bas quoi est-ce estce svp merci bonjour aide aider besoin " +
    "savoir question probleme droit droits").split(" ")),
  nl: new Set(("ik mij me mijn de het een en of van te in op aan voor met door is zijn was waren ben bent wordt worden werd niet geen " +
    "dat die dit deze wat wie hoe welke waarom er hier daar je jij jou jouw u uw we wij ons onze ze zij hun haar hij als om naar bij " +
    "uit over ook nog al dan maar kan kun kunnen mag moet moeten heb hebt heeft hebben had wil wilt willen zou zal zullen doen " +
    "gedaan erg te heel alles niets iets altijd nooit wanneer zonder tussen na sinds hem hulp vraag probleem recht rechten").split(" ")),
  en: new Set(("i me my mine myself a an the and or of to in on at for from with by is are was were be been being am it its this " +
    "that these those he she they we you your yours our their his her him them what which who whom how why when do does did done " +
    "can could should would will shall may might must not no so if as about into than then there here have has had get got just " +
    "want wants need needs very too also still already always never nothing all any some please help question problem right rights").split(" ")),
};

/** Racine légère par langue (suffixes du pluriel et des formes courantes). Appliquée de la même façon partout. */
export function stem(word: string, lang: Lang): string {
  const w = word;
  if (/^\d+$/.test(w)) return w;
  if (lang === "fr") {
    if (w.length <= 4) return w.replace(/s$/, "");
    return w.replace(/(issements?|issement|ements?|ations?|ateurs?|atrices?|euses?|eurs?|ances?|ences?|ables?|ibles?|iques?|ismes?|istes?|ites?|ees?|ee|es|e|s|x)$/, "") || w;
  }
  if (lang === "nl") {
    if (w.length <= 4) return w;
    return w.replace(/(heden|ingen|ing|baar|lijk|en|e|s)$/, "") || w;
  }
  if (w.length <= 4) return w.replace(/s$/, "");
  return w.replace(/(ations?|ments?|ings?|ness|ies|ied|ed|es|s|ly)$/, "") || w;
}

export const isStop = (w: string, lang: Lang) => STOP[lang].has(w);

/** Mots significatifs (normalisés, sans mots vides, au moins 2 caractères ou chiffres). */
export function words(text: string, lang: Lang): string[] {
  return normalize(text).split(" ").filter((w) => w && !STOP[lang].has(w) && (w.length >= 2 || /\d/.test(w)));
}

export const terms = (text: string, lang: Lang) => words(text, lang).map((w) => stem(w, lang));

/** Distance d'édition bornée : renvoie la distance si ≤ max, sinon Infinity (rapide pour les mots courts). */
export function boundedDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return Infinity;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let min = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      // Inversion de deux lettres voisines (faute de frappe très courante) = une seule erreur.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur[j] = v;
      min = Math.min(min, v);
    }
    if (min > max) return Infinity;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length]! <= max ? prev[b.length]! : Infinity;
}

/** Nombre de fautes tolérées selon la longueur du mot. */
export const typoBudget = (len: number) => (len >= 8 ? 2 : len >= 4 ? 1 : 0);
