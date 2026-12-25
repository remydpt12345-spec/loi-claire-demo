import "server-only";
import { cookies } from "next/headers";
import { listCountries, type CountryInfo } from "@loi-claire/db/library";
import { db } from "./db";

export const COUNTRY_COOKIE = "lc_country";
/** Premier territoire visé (décision de direction) : affiché « en préparation » tant qu'il n'est pas activé. */
export const FIRST_TERRITORY = "BE";

export type TerritoryState = "active" | "preparing" | "later";
export interface Territory { iso2: string; names: Record<string, string>; state: TerritoryState }

/**
 * Territoires tels que la base les déclare. Seul un pays au statut « active » (activation tracée en base,
 * contenus publiés dans chaque langue) est sélectionnable. Un pays présent en base n'est jamais présenté comme couvert.
 */
export async function territories(): Promise<Territory[]> {
  const rows: CountryInfo[] = await listCountries(db());
  const state = (c: CountryInfo): TerritoryState =>
    c.status === "active" ? "active" : c.status === "validating" || c.iso2 === FIRST_TERRITORY ? "preparing" : "later";
  return rows.map((c) => ({ iso2: c.iso2, names: c.names, state: state(c) })).sort((a, b) =>
    a.state === b.state ? (a.iso2 === FIRST_TERRITORY ? -1 : b.iso2 === FIRST_TERRITORY ? 1 : a.iso2.localeCompare(b.iso2)) : order(a.state) - order(b.state));
}
const order = (s: TerritoryState) => (s === "active" ? 0 : s === "preparing" ? 1 : 2);

/** Territoire courant : celui choisi (s'il est actif), sinon le seul territoire actif, sinon aucun. */
export async function currentTerritory(list?: Territory[]): Promise<Territory | null> {
  const all = list ?? (await territories());
  const active = all.filter((t) => t.state === "active");
  const chosen = (await cookies()).get(COUNTRY_COOKIE)?.value;
  return active.find((t) => t.iso2 === chosen) ?? (active.length === 1 ? active[0]! : null);
}
