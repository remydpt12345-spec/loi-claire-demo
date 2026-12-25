import "server-only";
import { countriesTouched, type Ctx } from "@loi-claire/editorial";
import type { Area, Domain, Place } from "@/components/resource-form";

/** Matières que la base accepte pour un organisme (liste fermée de la migration 0014). */
export const RESOURCE_DOMAINS = ["logement", "travail", "famille", "consommation", "dettes", "justice", "administration", "assurances",
  "immobilier", "circulation", "succession", "entreprise"] as const;

/** Pays et territoires où la personne peut saisir un organisme ; matières proposées. Tout est relu en base. */
export async function resourcePlaces(ctx: Ctx): Promise<{ countries: Place[]; areas: Area[]; domains: Domain[] }> {
  const sql = ctx.sql;
  const manage = countriesTouched(ctx.principal, "sources.manage");
  const countries = manage === "all" || manage.length
    ? await sql<Place[]>`select id, iso2, names from content.countries where ${manage === "all" ? sql`true` : sql`id in ${sql(manage)}`} order by iso2`
    : [];
  const areas = countries.length
    ? (await sql<{ id: string; country_id: string; code: string; names: Record<string, string> }[]>`
        select id, country_id, code, names from content.jurisdictions where country_id in ${sql(countries.map((c) => c.id))} and not whole_country order by code`)
        .map((a) => ({ id: a.id, countryId: a.country_id, code: a.code, names: a.names }))
    : [];
  const domains = (await sql<Domain[]>`select slug, names from content.legal_categories order by position, slug`)
    .filter((d) => (RESOURCE_DOMAINS as readonly string[]).includes(d.slug));
  return { countries, areas, domains };
}
