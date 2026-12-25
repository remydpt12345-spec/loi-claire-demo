import { randomBytes } from "node:crypto";
import { createAuditor, loadPrincipal } from "@loi-claire/auth";
import { PUBLIC_DEMO_DATABASE } from "@loi-claire/config/env";
import { assertIdentity, type Sql, stampIdentity } from "@loi-claire/db";
import { migrate, seedReference } from "@loi-claire/db/admin";
import { loadPublicDemoCorpus } from "@loi-claire/db/fixtures/public-demo";
import { createDemoTeam } from "./demo-preview.ts";
import { createResource, publishResource, submitResource, verifyResource, type ResourceInput } from "./orientation.ts";
import type { Ctx } from "./service.ts";

/**
 * Base de la DÉMONSTRATION PUBLIQUE : reconstruite à neuf, uniquement avec des contenus fictifs, puis lue par le site
 * au moyen d'un rôle qui ne peut rien écrire et ne voit ni comptes, ni atelier, ni journal.
 */
const SITE_TABLES = ["content.countries", "content.country_languages", "content.legal_categories", "content.jurisdictions", "content.territories",
  "content.legal_content_jurisdictions", "content.legal_content_territories", "content.legal_content_version_sources",
  "content.legal_source_versions", "content.legal_sources", "content.v_public_versions", "content.v_lawgan_corpus", "content.v_orientation_resources",
  "ops.schema_migrations", "ops.environment_identity", "ops.feature_switches"];

export const ORGANISMS: { fr: string; nl: string; en: string; kind: ResourceInput["kind"]; domains: string[]; slug: string }[] = [
  { slug: "permanence", kind: "legal_aid_first_line", domains: [], fr: "Permanence d'information juridique imaginaire", nl: "Denkbeeldig juridisch infopunt", en: "Imaginary legal information desk" },
  { slug: "mediation", kind: "mediation", domains: ["logement"], fr: "Service imaginaire de médiation de voisinage", nl: "Denkbeeldige dienst voor burenbemiddeling", en: "Imaginary neighbourhood mediation service" },
  { slug: "consommateurs", kind: "helpline", domains: ["consommation"], fr: "Ligne imaginaire d'aide aux consommateurs", nl: "Denkbeeldige hulplijn voor consumenten", en: "Imaginary consumer helpline" },
];

/** Organismes imaginaires publiés par le vrai circuit (saisie, vérification, publication par trois personnes). */
export async function publishDemoOrganisms(w: Ctx, v: Ctx, p: Ctx, countryId: string): Promise<void> {
  for (const o of ORGANISMS) {
    const id = await createResource(w, {
      countryId: countryId, kind: o.kind, domains: o.domains, languages: ["fr", "nl"], cost: "free",
      names: { fr: `[FICTIF] ${o.fr}`, nl: `[FICTIEF] ${o.nl}`, en: `[FICTITIOUS] ${o.en}` },
      missions: { fr: "[FICTIF] Organisme imaginaire : il n'existe pas.", nl: "[FICTIEF] Denkbeeldige organisatie: ze bestaat niet.", en: "[FICTITIOUS] Imaginary organisation: it does not exist." },
      officialUrl: `https://example.test/${o.slug}`,
    });
    await submitResource(w, id);
    // 400 jours : maximum accepté par la base. Au-delà, l'organisme disparaît seul ; relancer cette commande.
    await verifyResource(v, id, { evidenceUrl: "https://example.test/preuve-fictive", reviewDueAt: new Date(Date.now() + 399 * 864e5).toISOString().slice(0, 10) });
    await publishResource(p, id);
  }
}

export async function preparePublicDemo(sql: Sql, siteRole: string): Promise<{ sheets: number; organisms: number }> {
  const [me] = await sql<{ db: string; owner: string }[]>`select current_database() as db, current_user as owner`;
  if (!PUBLIC_DEMO_DATABASE.test(me!.db)) throw new Error(`Refusé sur la base « ${me!.db} » : le nom d'une base de démonstration finit par _demo.`);
  if (!/^[a-z_][a-z0-9_]{2,60}$/.test(siteRole) || siteRole === me!.owner) throw new Error("DEMO_SITE_ROLE : nom d'un rôle de lecture, différent du propriétaire de la base.");
  const [role] = await sql<{ super: boolean }[]>`select rolsuper as super from pg_roles where rolname = ${siteRole}`;
  if (!role) throw new Error(`Le rôle « ${siteRole} » n'existe pas (voir docs/demonstration-publique/deploiement.md).`);

  await assertIdentity(sql, "public_demo");
  await assertOnlyFictitious(sql);
  await sql.unsafe("drop schema if exists content cascade; drop schema if exists private cascade; drop schema if exists ops cascade;");
  await migrate(sql);
  await stampIdentity(sql, "public_demo");
  await seedReference(sql);
  const sheets = await loadPublicDemoCorpus(sql);

  // Clé d'audit jetable : le journal de cette base n'est lu par personne.
  const secret = randomBytes(32).toString("base64url");
  const team = await createDemoTeam(sql);
  const ctx = async (id: string): Promise<Ctx> => ({ sql, principal: await loadPrincipal(sql, id, new Date()), audit: createAuditor(sql, secret) });
  await publishDemoOrganisms(await ctx(team.writer), await ctx(team.validator), await ctx(team.publisher), team.countryId);

  await sql.unsafe(`grant usage on schema content, ops to "${siteRole}"; grant select on ${SITE_TABLES.join(", ")} to "${siteRole}";
    grant execute on function content.version_currently_reliable(uuid, uuid, uuid, date), content.content_suspended(uuid) to "${siteRole}";`);
  return { sheets, organisms: ORGANISMS.length };
}

/** Refuse de reconstruire si un vrai compte s'y trouve : cela n'arrive que si la mauvaise base a été indiquée. */
async function assertOnlyFictitious(sql: Sql) {
  const [t] = await sql<{ content: boolean; users: boolean; identity: boolean }[]>`
    select to_regnamespace('content') is not null as content, to_regclass('private.users') is not null as users, to_regclass('ops.environment_identity') is not null as identity`;
  if (t!.content && !t!.identity) throw new Error("Cette base contient déjà quelque chose mais n'est pas marquée « démonstration ». Rien n'a été fait.");
  if (!t!.users) return;
  const [u] = await sql<{ n: number }[]>`select count(*)::int as n from private.users
    where email::text not like '%@test.invalid' and email::text not like '%@example.test' and email::text not like '%@demo.invalid'`;
  if (u!.n > 0) throw new Error(`Cette base contient ${u!.n} compte(s) qui ne sont pas fictifs. Rien n'a été fait.`);
}
