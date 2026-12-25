import type { Sql } from "@loi-claire/db";
import type { Lang, Orientation } from "./types.ts";

/**
 * Préorientation (migration 0014) : ressources d'orientation VÉRIFIÉES par une personne de l'équipe (quatre yeux,
 * page officielle consultée, date de révision non dépassée). Lawgan ne lit que la vue publique : une ressource
 * candidate, retirée ou à revérifier n'est jamais proposée. Aucune disponibilité ni aucun délai n'est annoncé.
 */
const ORDER = ["legal_aid_first_line", "mediation", "consumer_service", "ombudsman", "public_service", "legal_aid_second_line", "court_service", "helpline", "other"];
const REGION_JURISDICTION: Record<string, string> = { "BE-WAL": "BE-WAL-REG", "BE-BRU": "BE-BRU-REG", "BE-VLG": "BE-VLG-REG" };

interface Row { kind: string; jurisdiction: string | null; domains: string[]; names: Record<string, string>; official_url: string; phone: string | null; languages: string[]; cost: string; verified_on: Date | string }

export async function verifiedResources(readerSql: Sql, where: { country: string; region: string | null; domain: string | null }, lang: Lang, limit = 3): Promise<Orientation[]> {
  const jurisdiction = where.region ? REGION_JURISDICTION[where.region] ?? null : null;
  const rows = await readerSql<Row[]>`
    select kind, jurisdiction, domains, names, official_url, phone, languages, cost, verified_on
    from content.v_orientation_resources
    where country = ${where.country}
      and (jurisdiction is null or jurisdiction = ${jurisdiction})
      and (cardinality(domains) = 0 or ${where.domain ?? ""} = any(domains))`;
  const score = (r: Row) => [
    r.domains.length && where.domain && r.domains.includes(where.domain) ? 0 : 1,          // spécialisée dans le domaine d'abord
    r.jurisdiction ? 0 : 1,                                                                 // puis au plus près (région)
    r.languages.length === 0 || r.languages.includes(lang) ? 0 : 1,                         // puis dans la langue de la personne
    ORDER.indexOf(r.kind),
  ];
  const cmp = (a: Row, b: Row) => { const x = score(a), y = score(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!; return 0; };
  return rows.sort(cmp).slice(0, limit).map((r) => ({
    label: r.names[lang] ?? r.names.fr!,
    basis: "verified_resource" as const,
    url: r.official_url,
    ...(r.phone ? { phone: r.phone } : {}),
    kind: r.kind,
    cost: r.cost as Orientation["cost"],
    verifiedOn: new Date(r.verified_on).toISOString().slice(0, 10),
  }));
}
