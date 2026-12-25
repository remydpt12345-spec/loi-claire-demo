import type { Locale } from "@/i18n";

const TAG: Record<Locale, string> = { fr: "fr-BE", nl: "nl-BE", en: "en-GB" };

/** Date « AAAA-MM-JJ » affichée en toutes lettres, sans décalage de fuseau. */
export function longDate(locale: Locale, isoDay: string): string {
  return new Intl.DateTimeFormat(TAG[locale], { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${isoDay.slice(0, 10)}T00:00:00Z`));
}

/** Remplace {n} dans un texte traduit. */
export function count(template: string, n: number): string {
  return template.replace("{n}", new Intl.NumberFormat("fr-BE").format(n));
}

export const LANGUAGE_NAMES: Record<Locale, string> = { fr: "Français", nl: "Nederlands", en: "English" };

/** Adresse inventée des données de démonstration (domaines réservés « .test » et « .invalid ») : elle ne mène nulle part. */
export function isFictiveUrl(url: string): boolean {
  try { return /\.(test|invalid)$/.test(new URL(url).hostname); } catch { return false; }
}
