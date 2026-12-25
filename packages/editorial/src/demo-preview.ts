import { createAuditor, loadPrincipal } from "@loi-claire/auth";
import type { Sql } from "@loi-claire/db";
import { createResource, publishResource, submitResource, suspendResource, verifyResource, withdrawResource, type ResourceInput } from "./orientation.ts";
import { addStatement, citeStatement, raiseFlag, resolveFlag, setDeadline } from "./knowledge.ts";
import { addCitation, createContent } from "./service.ts";
import type { Ctx } from "./service.ts";

/**
 * Données de l'APERÇU DE DÉMONSTRATION de l'atelier (base `*_demo` uniquement, jamais une base réelle).
 * Tout est FICTIF et le dit : noms préfixés « [DÉMO] », adresses en example.test, aucun téléphone, aucune adresse postale réelle.
 * Chaque étape passe par les vrais services éditoriaux et les vraies règles de la base (quatre yeux compris) :
 * rien n'est inséré « à la main » dans un état qui n'aurait pas été atteint normalement.
 */
const D = "[DÉMO]";
export const DEMO_TEAM = {
  writer: "00000000-0000-4000-8000-00000000de01",    // rédactrice fictive : saisit et soumet
  validator: "00000000-0000-4000-8000-00000000de02", // validatrice fictive : vérifie
  publisher: "00000000-0000-4000-8000-00000000de03", // autre validatrice fictive : publie
};

const future = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

/** Équipe fictive (comptes sans mot de passe) : partagée par l'aperçu local et la démonstration publique. */
export async function createDemoTeam(sql: Sql) {
  const [be] = await sql<{ id: string }[]>`select id from content.countries where iso2 = 'BE'`;
  const team = [[DEMO_TEAM.writer, "demo-atelier-redaction@example.test", "Rédactrice fictive (démo)", "legal_writer"],
    [DEMO_TEAM.validator, "demo-atelier-validation@example.test", "Validatrice fictive (démo)", "legal_validator"],
    [DEMO_TEAM.publisher, "demo-atelier-publication@example.test", "Publication fictive (démo)", "legal_validator"]] as const;
  const { verifiedProfileForTests } = await import("@loi-claire/db/fixtures/professionals");
  for (const [id, email, name, role] of team) {
    // Comptes fictifs SANS mot de passe : personne ne peut s'y connecter ; ils servent d'auteurs aux étapes déjà franchies.
    await sql`insert into private.users (id, email, email_verified, name, two_factor_enabled) values (${id}, ${email}, true, ${name}, true) on conflict do nothing`;
    await sql`insert into private.user_roles (user_id, role_key, country_id) values (${id}, ${role}, ${be!.id}) on conflict do nothing`;
    if (role === "legal_validator") await verifiedProfileForTests(sql, id, be!.id, role);
  }
  return { ...DEMO_TEAM, countryId: be!.id };
}

export async function loadDemoPreview(sql: Sql, auditSecret: string): Promise<{ resources: number; statements: number; flags: number }> {
  const db = (await sql<{ db: string }[]>`select current_database() as db`)[0]!.db;
  if (!db.endsWith("_demo")) throw new Error(`Données d'aperçu refusées sur la base « ${db} » (réservé à *_demo)`);

  const { countryId } = await createDemoTeam(sql);
  const be = { id: countryId };
  const audit = createAuditor(sql, auditSecret);
  const ctx = async (id: string): Promise<Ctx> => ({ sql, principal: await loadPrincipal(sql, id, new Date()), audit });
  const [w, v, p] = [await ctx(DEMO_TEAM.writer), await ctx(DEMO_TEAM.validator), await ctx(DEMO_TEAM.publisher)];

  // ——— Organismes fictifs : un par état du cycle ———
  const base = (n: string, kind: ResourceInput["kind"], domains: string[]): ResourceInput => ({
    countryId: be!.id, kind, domains, languages: ["fr", "nl"], cost: "free",
    names: { fr: `${D} ${n}`, nl: `[DEMO] ${n} (fictief)`, en: `[DEMO] ${n} (fictitious)` },
    missions: { fr: `${D} Organisme FICTIF créé pour l'aperçu : il n'existe pas. Mission de démonstration : informer et orienter.`,
      nl: "[DEMO] FICTIEVE organisatie voor de demonstratie: bestaat niet.", en: "[DEMO] FICTITIOUS organisation for the preview: it does not exist." },
    description: { fr: `${D} Description de démonstration, sans valeur réelle.` },
    officialUrl: `https://example.test/${encodeURIComponent(n.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\[d[ée]mo\]\s*/i, "").replace(/[^a-z]+/g, "-").replace(/^-+|-+$/g, ""))}`,
    email: "contact@example.test",
  });
  const evidence = { evidenceUrl: "https://example.test/preuve-de-verification-fictive", reviewDueAt: future(180) };
  const draft = await createResource(w, base("Permanence fictive d'information logement", "legal_aid_first_line", ["logement"]));
  const submitted = await createResource(w, base("Service fictif de médiation de voisinage", "mediation", ["logement", "justice"]));
  await submitResource(w, submitted);
  const verified = await createResource(w, base("Bureau fictif d'aide juridique", "legal_aid_second_line", ["justice", "famille"]));
  await submitResource(w, verified); await verifyResource(v, verified, evidence);
  const published = await createResource(w, base("Point fictif d'information juridique généraliste", "legal_aid_first_line", []));
  await submitResource(w, published); await verifyResource(v, published, evidence); await publishResource(p, published);
  const suspended = await createResource(w, base("Ligne fictive d'écoute des consommateurs", "helpline", ["consommation"]));
  await submitResource(w, suspended); await verifyResource(v, suspended, evidence); await publishResource(p, suspended);
  await suspendResource(v, suspended, `${D} Numéro fictif temporairement hors service`);
  const withdrawn = await createResource(w, base("Ancien guichet fictif", "public_service", ["administration"]));
  await withdrawResource(v, withdrawn, `${D} Guichet fictif fermé (démonstration)`);
  void draft;

  // ——— Règles structurées sur une fiche fictive (brouillon) ———
  const [cat] = await sql<{ id: string }[]>`select id from content.legal_categories where slug = 'logement'`;
  const [wal] = await sql<{ id: string }[]>`select id from content.jurisdictions where code = 'BE-WAL-REG'`;
  const [sv] = await sql<{ id: string }[]>`
    select sv.id from content.legal_source_versions sv join content.legal_sources s on s.id = sv.source_id
    where s.title = 'Source officielle de test (fictive)' limit 1`;
  const { versionId } = await createContent(w, { countryId: be!.id, categoryId: cat!.id, slug: "demo-apercu-regles-structurees",
    jurisdictionIds: [wal!.id], language: "fr", title: `${D} Fiche fictive : réponse du bailleur à une demande de réparation` });
  let statements = 0;
  const add = async (i: Parameters<typeof addStatement>[2]) => { statements++; return addStatement(w, versionId, i); };
  const rule = await add({ kind: "rule", section: "rule", statement: `${D} Règle fictive : le bailleur répond par écrit à une demande de réparation.`, validFrom: "2024-01-01" });
  await addCitation(w, versionId, { sourceVersionId: sv!.id, section: "rule", pinpoint: "art. test", supportingExcerpt: "Extrait fictif de la source de test." });
  await citeStatement(w, rule, { sourceVersionId: sv!.id, pinpoint: "art. test", supportingExcerpt: "Extrait fictif de la source de test." });
  await add({ kind: "condition", section: "conditions", parentId: rule, statement: `${D} Condition fictive : la demande est envoyée par écrit.` });
  await add({ kind: "exception", section: "exceptions", parentId: rule, statement: `${D} Exception fictive : réparation urgente, réponse orale admise.` });
  await add({ kind: "derogation", section: "exceptions", parentId: rule, statement: `${D} Dérogation fictive : logements de transit.` });
  await add({ kind: "special_regime", section: "rule", parentId: rule, statement: `${D} Régime particulier fictif : logements sociaux.`, scopeNote: `${D} Logements sociaux fictifs uniquement`, jurisdictionId: wal!.id });
  const delay = await add({ kind: "deadline", section: "deadlines", parentId: rule, statement: `${D} Délai fictif de réponse.` });
  await setDeadline(w, delay, { amount: 15, unit: "working_day", startEvent: `${D} réception de la demande écrite`, consequence: `${D} conséquence fictive` });
  await add({ kind: "rule", section: "rule", statement: `${D} Ancienne règle fictive, abrogée.`, validFrom: "2018-01-01", abrogatedOn: "2023-12-31" });
  await add({ kind: "rule", section: "rule", statement: `${D} Disposition transitoire fictive pour les baux en cours.`, validFrom: "2024-01-01",
    isTransitional: true, transitionalNote: `${D} S'applique aux baux fictifs signés avant 2024.` });

  // ——— Signalements : un ouvert et bloquant, un résolu ———
  await raiseFlag(w, versionId, { statementId: delay, kind: "missing_information", details: `${D} Point de départ du délai à confirmer dans la source (signalement fictif).` });
  const solved = await raiseFlag(w, versionId, { kind: "contradiction", details: `${D} Deux délais différents dans deux sources fictives.`, blocking: false });
  await resolveFlag(v, solved, `${D} Résolu : la source la plus récente (fictive) prévaut.`);

  return { resources: 6, statements, flags: 2 };
}
