import { readFileSync } from "node:fs";
import { createAuditor, loadPrincipal } from "@loi-claire/auth";
import type { Sql } from "@loi-claire/db";
import { createResource, type ResourceInput } from "./orientation.ts";
import { EditorialError, type Ctx } from "./service.ts";

/**
 * Import des organismes CANDIDATS (fichier JSON préparé par la recherche documentaire) dans l'atelier, en BROUILLON.
 * - au nom d'une personne de l'équipe nommée (elle doit avoir le droit de saisir les organismes du pays) ;
 * - jamais soumis, vérifiés ni publiés : la suite se fait à la main, à quatre yeux, sur la page officielle ;
 * - idempotent : un organisme dont le nom français existe déjà dans le pays n'est pas recréé ;
 * - refusé en préproduction et en production tant que la direction ne l'a pas décidé.
 */
interface CandidateFile {
  country: string;
  organisms: { key: string; kind: ResourceInput["kind"]; domains: string[]; names: Record<string, string>; missions?: Record<string, string>; officialUrl: string; jurisdiction: string | null }[];
}

export async function importCandidateOrganisms(sql: Sql, opts: { file: string; asEmail: string; auditSecret: string; appEnv: string }) {
  if (opts.appEnv === "production" || opts.appEnv === "preproduction") {
    throw new EditorialError("forbidden", "Import des candidats refusé hors développement et test (décision de la direction requise).");
  }
  const data = JSON.parse(readFileSync(opts.file, "utf8")) as CandidateFile;
  const [user] = await sql<{ id: string }[]>`select id from private.users where lower(email) = lower(${opts.asEmail})`;
  if (!user) throw new EditorialError("not_found", "Personne de l'équipe introuvable (adresse e-mail)");
  const [country] = await sql<{ id: string }[]>`select id from content.countries where iso2 = ${data.country}`;
  if (!country) throw new EditorialError("not_found", `Pays ${data.country} absent de la base`);
  const ctx: Ctx = { sql, principal: await loadPrincipal(sql, user.id, new Date()), audit: createAuditor(sql, opts.auditSecret) };
  let created = 0, skipped = 0;
  for (const o of data.organisms) {
    const [exists] = await sql<{ id: string }[]>`
      select id from content.orientation_resources where country_id = ${country.id} and names->>'fr' = ${o.names.fr!}`;
    if (exists) { skipped++; continue; }
    let jurisdictionId: string | null = null;
    if (o.jurisdiction) {
      const [j] = await sql<{ id: string }[]>`select id from content.jurisdictions where code = ${o.jurisdiction}`;
      jurisdictionId = j?.id ?? null;
    }
    await createResource(ctx, {
      countryId: country.id, jurisdictionId, kind: o.kind, domains: o.domains, names: o.names,
      missions: o.missions ?? null, officialUrl: o.officialUrl, cost: "unknown",
    });
    created++;
  }
  return { created, skipped };
}
