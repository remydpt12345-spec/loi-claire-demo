import { LEXICONS, normalize } from "@loi-claire/search";
import type { Lang } from "./types.ts";

/**
 * Domaines juridiques et informations utiles à demander. Les questions ne présument jamais d'une règle : elles
 * expliquent seulement pourquoi l'information « peut changer les règles applicables ».
 * Les mêmes clés de domaine que les catégories éditoriales (logement, travail, consommation…).
 */
const contains = (text: string, phrases: string[]) => {
  const t = ` ${normalize(text)} `;
  return phrases.some((p) => t.includes(` ${normalize(p)} `));
};

/** Domaine le plus probable, toutes langues confondues (on peut écrire « overuren » dans une phrase française). */
export function detectDomain(text: string): string | null {
  // Mots distincts trouvés par domaine (un même mot présent dans deux lexiques ne compte qu'une fois) ;
  // une expression de plusieurs mots (« garantie locative ») pèse plus qu'un mot isolé (« garantie »).
  const hits = new Map<string, Set<string>>();
  for (const lang of ["fr", "nl", "en"] as const) {
    for (const [domain, words] of Object.entries(LEXICONS[lang].domains)) {
      for (const w of words) if (contains(text, [w])) (hits.get(domain) ?? hits.set(domain, new Set()).get(domain)!).add(normalize(w));
    }
  }
  const ranked = [...hits].map(([d, ws]) => [d, [...ws].reduce((n, w) => n + (w.includes(" ") ? 2 : 1), 0)] as const).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  if (ranked.length > 1 && ranked[0]![1] === ranked[1]![1]) return null;
  return ranked[0]![0];
}

/** Domaines dont les règles belges dépendent de la région (le bail d'habitation est régionalisé). */
export const REGIONAL_DOMAINS = new Set(["logement"]);

export interface Slot {
  key: string;
  /** Formulations qui montrent que l'information a déjà été donnée. */
  given: string[];
  q: Record<Lang, { text: string; why: string }>;
  /** Information de date : si elle manque, la réponse le signale (les délais en dépendent). */
  date?: boolean;
  /**
   * INDISPENSABLE : sans elle, on ne sait pas quel régime s'applique (on la demande, une question à la fois).
   * Sinon FACULTATIVE : elle affinerait la réponse ; on répond quand même et on la liste comme « précision utile ».
   */
  essential?: boolean;
}

const SLOTS: Record<string, Slot[]> = {
  logement: [
    { key: "lease_end", essential: true, date: true,
      given: ["fin du bail", "bail est termine", "bail termine", "j ai quitte", "je suis parti", "je suis partie", "demenage", "sorti du logement", "depuis", "il y a",
        "einde van de huur", "huur is afgelopen", "afgelopen", "beeindigd", "geleden", "verhuisd", "vertrokken",
        "lease ended", "lease has ended", "lease is over", "tenancy ended", "moved out", "left the flat", "left the apartment", "ago"],
      q: { fr: { text: "Le bail est-il terminé, et depuis quand avez-vous quitté le logement ?", why: "Les délais se comptent souvent à partir de la fin du bail." },
        nl: { text: "Is de huur afgelopen, en sinds wanneer hebt u de woning verlaten?", why: "Termijnen lopen vaak vanaf het einde van de huur." },
        en: { text: "Has the lease ended, and since when have you left the home?", why: "Time limits often run from the end of the lease." } } },
    { key: "inventory",
      given: ["etat des lieux", "plaatsbeschrijving", "inventory", "check out report", "check in report"],
      q: { fr: { text: "Un état des lieux de sortie a-t-il été fait ? Mentionnait-il des dégâts ?", why: "Cela peut changer ce que le bailleur peut retenir." },
        nl: { text: "Werd er een plaatsbeschrijving bij vertrek opgemaakt? Vermeldde die schade?", why: "Dat kan bepalen wat de verhuurder mag inhouden." },
        en: { text: "Was a check-out inventory made? Did it mention any damage?", why: "It may change what the landlord can keep." } } },
    { key: "reasons",
      given: ["parce que", "pretend", "dit que", "motif", "raison", "degats", "dommages", "omdat", "zegt dat", "schade", "because", "says that", "claims", "damage",
        // Absence de motif dite en clair : c'est une réponse (ne pas la redemander).
        "ne dit rien", "aucune raison", "sans raison", "pas de raison", "aucune explication", "pas d explication", "sans explication", "sans motif",
        "zegt niets", "geen reden", "geen uitleg", "no reason", "no explanation", "says nothing"],
      q: { fr: { text: "Le bailleur vous a-t-il donné une raison pour garder l'argent ?", why: "Les règles et vos options dépendent de cette raison." },
        nl: { text: "Heeft de verhuurder een reden gegeven om het geld te houden?", why: "De regels en uw mogelijkheden hangen van die reden af." },
        en: { text: "Did the landlord give a reason for keeping the money?", why: "The rules and your options depend on that reason." } } },
    { key: "steps",
      given: ["lettre", "recommande", "mise en demeure", "mail", "courrier", "envoye", "brief", "aangetekend", "ingebrekestelling", "letter", "registered", "formal notice", "emailed",
        "ecrit", "ai ecrit", "lui ai ecrit", "relance", "geschreven", "gemaild", "wrote", "written", "asked", "contacted"],
      q: { fr: { text: "Avez-vous déjà fait une démarche (courrier, e-mail, lettre recommandée) ?", why: "La suite des étapes en dépend." },
        nl: { text: "Hebt u al iets ondernomen (brief, e-mail, aangetekende brief)?", why: "De volgende stappen hangen daarvan af." },
        en: { text: "Have you already taken any step (letter, email, registered letter)?", why: "The next steps depend on it." } } },
  ],
  travail: [
    { key: "contract", essential: true,
      given: ["cdi", "cdd", "contrat", "interim", "employe", "ouvrier", "fonctionnaire", "contract", "bediende", "arbeider", "vast contract", "employee", "permanent",
        "blue collar", "white collar", "temp worker", "civil servant", "ambtenaar", "uitzendkracht"],
      q: { fr: { text: "Quel est votre contrat (employé, ouvrier, intérim, fonction publique…) ?", why: "Certaines règles changent selon le type de contrat." },
        nl: { text: "Welk contract hebt u (bediende, arbeider, interim, openbare dienst…)?", why: "Sommige regels hangen af van het soort contract." },
        en: { text: "What kind of contract do you have (employee, blue-collar, temp, public sector…)?", why: "Some rules depend on the type of contract." } } },
    { key: "when", date: true,
      given: ["depuis", "il y a", "en 20", "mois", "semaines", "sinds", "maanden", "weken", "since", "months", "weeks", "ago"],
      q: { fr: { text: "Depuis quand cela dure-t-il ?", why: "Des délais peuvent s'appliquer pour réclamer." },
        nl: { text: "Sinds wanneer duurt dit?", why: "Er kunnen termijnen gelden om iets te vorderen." },
        en: { text: "Since when has this been going on?", why: "Time limits may apply to make a claim." } } },
    { key: "steps",
      given: ["demande", "demande par ecrit", "syndicat", "mail", "lettre", "gevraagd", "vakbond", "asked", "union", "letter"],
      q: { fr: { text: "Avez-vous déjà demandé le paiement à votre employeur ?", why: "La suite des étapes en dépend." },
        nl: { text: "Hebt u uw werkgever al om betaling gevraagd?", why: "De volgende stappen hangen daarvan af." },
        en: { text: "Have you already asked your employer to pay?", why: "The next steps depend on it." } } },
  ],
  consommation: [
    { key: "purchase", date: true,
      given: ["achete", "achat", "commande", "il y a", "en 20", "mois", "gekocht", "besteld", "bought", "ordered", "months ago", "ago"],
      q: { fr: { text: "Quand avez-vous acheté le produit ?", why: "Les garanties durent un temps limité." },
        nl: { text: "Wanneer hebt u het product gekocht?", why: "Garanties gelden maar een beperkte tijd." },
        en: { text: "When did you buy the product?", why: "Warranties only last for a limited time." } } },
    { key: "seller", essential: true,
      given: ["magasin", "en ligne", "internet", "site", "particulier", "professionnel", "winkel", "online", "webshop", "shop", "store", "private seller"],
      q: { fr: { text: "L'avez-vous acheté à un professionnel (magasin, site web) ou à un particulier ?", why: "Les règles ne sont pas les mêmes." },
        nl: { text: "Hebt u het gekocht bij een handelaar (winkel, webshop) of bij een particulier?", why: "De regels zijn niet dezelfde." },
        en: { text: "Did you buy it from a business (shop, website) or from a private person?", why: "The rules are not the same." } } },
  ],
};

export const slotsFor = (domain: string | null): Slot[] => (domain ? SLOTS[domain] ?? [] : []);
export const essentialSlots = (domain: string | null): Slot[] => slotsFor(domain).filter((s) => s.essential);
export const optionalSlots = (domain: string | null): Slot[] => slotsFor(domain).filter((s) => !s.essential);

/** Créneaux dont l'information semble déjà donnée dans le texte. */
export function givenSlots(domain: string | null, text: string): string[] {
  return slotsFor(domain).filter((s) => contains(text, s.given)).map((s) => s.key);
}
