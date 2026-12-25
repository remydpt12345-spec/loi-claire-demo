import { TEXT } from "./i18n.ts";
import type { Citation, Lang, Orientation } from "./types.ts";

/**
 * Orientation vers les services compétents. Deux origines seulement :
 *  - les organismes cités par la fiche validée (section « organismes compétents ») ;
 *  - une courte liste de références vérifiées, tenue dans ce fichier. Une référence non vérifiée par l'équipe
 *    (`verified: false`) n'est JAMAIS affichée : on n'invente ni numéro ni service.
 */
interface Reference { id: string; countries: string[]; verified: boolean; text: Record<Lang, string>; note: string }
export const REFERENCES: Reference[] = [
  { id: "eu-112", countries: ["*"], verified: true, text: { fr: TEXT.fr.emergency, nl: TEXT.nl.emergency, en: TEXT.en.emergency },
    note: "Numéro d'appel d'urgence unique européen (fait notoire, contrôlé par l'équipe technique)." },
  // Candidats à faire vérifier par l'équipe éditoriale avant toute publication (numéros et horaires) :
  { id: "be-suicide-fr", countries: ["BE"], verified: false, text: { fr: "Centre de prévention du suicide (à vérifier)", nl: "", en: "" }, note: "À vérifier avant affichage." },
  { id: "be-suicide-nl", countries: ["BE"], verified: false, text: { fr: "", nl: "Zelfmoordlijn (te controleren)", en: "" }, note: "À vérifier avant affichage." },
  { id: "be-violence", countries: ["BE"], verified: false, text: { fr: "Ligne d'écoute violences conjugales (à vérifier)", nl: "", en: "" }, note: "À vérifier avant affichage." },
];

export function safetyOrientation(lang: Lang, country: string | null): Orientation[] {
  const refs = REFERENCES.filter((r) => r.verified && (r.countries.includes("*") || (country && r.countries.includes(country))) && r.text[lang]);
  return [...refs.map((r) => ({ label: r.text[lang], basis: "reference" as const })), { label: TEXT[lang].trusted, basis: "reference" as const },
    { label: TEXT[lang].lawyer, basis: "reference" as const }];
}

export function answerOrientation(lang: Lang, citations: Citation[], professional: boolean): Orientation[] {
  const out: Orientation[] = citations.filter((c) => c.passageSection === "competent_bodies").slice(0, 3)
    .map((c) => ({ label: c.passage, basis: "fiche" as const, passageId: c.passageId }));
  if (professional || !out.length) out.push({ label: TEXT[lang].lawyer, basis: "reference" });
  return out;
}
