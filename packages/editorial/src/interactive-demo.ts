import { randomBytes } from "node:crypto";
import { createAuditor, createDemoAccounts, DEMO_ACCOUNTS, loadPrincipal, type DemoAccountKey } from "@loi-claire/auth";
import { stampIdentity, type Sql } from "@loi-claire/db";
import { migrate, seedReference } from "@loi-claire/db/admin";
import { verifiedProfileForTests } from "@loi-claire/db/fixtures/professionals";
import { loadPublicDemoCorpus } from "@loi-claire/db/fixtures/public-demo";
import { createDemoTeam, loadDemoPreview } from "./demo-preview.ts";
import { createAssignment, type AssignmentKind } from "./network.ts";
import { publishDemoOrganisms } from "./public-demo.ts";
import { CHECKLIST } from "./rules.ts";
import { addCitation, addSourceVersion, checkCitation, createContent, createSource, recordReview, transition, updateVersion, verifySourceVersion, type Ctx } from "./service.ts";

/**
 * MODÈLE de la démonstration interactive : base `*_demo` neuve, entièrement fictive, recopiée pour chaque visiteur.
 * Les fiches en cours franchissent le VRAI circuit, au nom des comptes de démonstration : chaque profil a quelque chose à faire.
 */
interface Staged { slug: string; category: string; title: string; subject: string; stage: "draft" | "source_check" | "in_review" | "validated" }
const STAGED: Staged[] = [
  { slug: "demo-colocation-depart", category: "logement", stage: "draft", title: "Quitter une colocation", subject: "le départ d'un colocataire" },
  { slug: "demo-bruit-voisin", category: "logement", stage: "source_check", title: "Bruit répété d'un voisin", subject: "les bruits répétés d'un voisin" },
  { slug: "demo-achat-en-ligne", category: "consommation", stage: "in_review", title: "Colis jamais livré après un achat en ligne", subject: "un colis jamais livré" },
  { slug: "demo-conge-refuse", category: "travail", stage: "validated", title: "Jours de congé refusés par l'employeur", subject: "un refus de congé" },
];
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

export async function prepareInteractiveDemo(sql: Sql): Promise<{ sheets: number; inProgress: number; accounts: number }> {
  const [me] = await sql<{ db: string; empty: boolean }[]>`select current_database() as db, to_regnamespace('content') is null and to_regnamespace('private') is null as empty`;
  if (!/_demo$/.test(me!.db)) throw new Error(`Refusé sur la base « ${me!.db} » : le nom du modèle finit par _demo.`);
  if (!me!.empty) throw new Error(`La base « ${me!.db} » n'est pas vide : le modèle se construit toujours dans une base neuve.`);
  await migrate(sql);
  await stampIdentity(sql, "interactive_demo");
  await seedReference(sql);
  const sheets = await loadPublicDemoCorpus(sql);
  const team = await createDemoTeam(sql);
  const countryId = team.countryId;
  await createDemoAccounts(sql, countryId);
  for (const a of DEMO_ACCOUNTS) if (a.role === "legal_reviewer" || a.role === "legal_validator") await verifiedProfileForTests(sql, a.id, countryId, a.role);

  // Clé d'audit jetable, propre à la construction du modèle.
  const audit = createAuditor(sql, randomBytes(32).toString("base64url"));
  const as = async (id: string): Promise<Ctx> => ({ sql, principal: await loadPrincipal(sql, id, new Date()), audit });
  const who = (k: DemoAccountKey) => DEMO_ACCOUNTS.find((a) => a.key === k)!.id;
  const [writer, reviewer, validator, lead] = [await as(who("redaction")), await as(who("relecture")), await as(who("validation")), await as(who("coordination"))];
  await publishDemoOrganisms(await as(team.writer), await as(team.validator), await as(team.publisher), countryId);

  // Source fictive commune aux fiches en cours et à l'aperçu de l'atelier.
  const sourceId = await createSource(writer, { countryId, kind: "legislation", title: "Source officielle de test (fictive)", reference: "Référence fictive de démonstration",
    publisher: "Éditeur fictif de démonstration", url: "https://example.test/source-officielle-demo", languageCode: "fr" });
  const sourceVersionId = await addSourceVersion(writer, sourceId, { versionLabel: "démo-1", inForceFrom: "2020-01-01", excerpt: "Disposition fictive T-1 : la demande est faite par écrit, puis la réponse arrive dans les quinze jours de démonstration." });
  await verifySourceVersion(validator, sourceVersionId, "verified", "Vérification fictive, pour la démonstration");

  const [fed] = await sql<{ id: string }[]>`select id from content.jurisdictions where code = 'BE-FED'`;
  const assign = (contentId: string, versionId: string, kind: AssignmentKind, key: DemoAccountKey, due: number, instructions: string) =>
    createAssignment(lead, { contentId, versionId, kind, assigneeId: who(key), priority: 2, dueOn: day(due), instructions: `[DÉMO] ${instructions}` });
  for (const f of STAGED) {
    const [cat] = await sql<{ id: string }[]>`select id from content.legal_categories where slug = ${f.category}`;
    const { contentId, versionId } = await createContent(writer, { countryId, categoryId: cat!.id, slug: f.slug, jurisdictionIds: [fed!.id], language: "fr", title: `[FICTIF] ${f.title}` });
    await updateVersion(writer, versionId, {
      summary: `Fiche fictive de démonstration sur ${f.subject}.`, legalIssue: `Que prévoit la règle fictive T-1 pour ${f.subject} ?`,
      rightsObligations: "Selon la règle fictive T-1, la personne peut demander une réponse écrite.",
      keywords: ["démonstration", ...f.title.toLowerCase().split(/[^a-zà-ÿ]+/).filter((w) => w.length > 4)], validFrom: "2024-01-01",
      sections: {
        situation: `Une personne fictive rencontre une difficulté : ${f.subject}.`,
        rule: "Selon la règle fictive T-1, la demande est faite par écrit.",
        conditions: "La règle fictive T-1 s'applique si la demande est datée.",
        exceptions: "Une urgence de démonstration dispense de l'écrit.",
        procedure: "Écrire d'abord à l'autre personne. Sans réponse, contacter un organisme imaginaire de démonstration.",
        deadlines: "Le délai fictif de réponse est de quinze jours de démonstration.",
        documents_needed: "Copie de la demande fictive.",
        competent_bodies: "Permanence d'information juridique imaginaire.",
      },
    });
    const cites = (["rule", "deadlines"] as const).map((section) => ({ sourceVersionId, section, pinpoint: "art. T-1" }));
    for (const c of cites) await addCitation(writer, versionId, { ...c, supportingExcerpt: "La demande est faite par écrit, puis la réponse arrive dans les quinze jours de démonstration." });
    if (f.stage === "draft") { await assign(contentId, versionId, "writing", "redaction", 5, "Compléter la fiche, puis la soumettre à la vérification."); continue; }
    await transition(writer, versionId, "source_check");
    if (f.stage === "source_check") { await assign(contentId, versionId, "source_check", "relecture", 4, "Vérifier les sources, puis relire la fiche."); continue; }
    await recordReview(reviewer, versionId, { kind: "source_check", decision: "approve" });
    await transition(reviewer, versionId, "in_review");
    await recordReview(reviewer, versionId, { kind: "legal_review", decision: "approve" });
    if (f.stage === "in_review") { await assign(contentId, versionId, "legal_validation", "validation", 3, "Contrôler chaque citation, remplir la liste de contrôle, puis valider."); continue; }
    for (const c of cites) await checkCitation(validator, versionId, { ...c, verdict: "confirmed" });
    await recordReview(validator, versionId, { kind: "legal_validation", decision: "approve", checklist: Object.fromEntries(CHECKLIST.map((k) => [k, k === "translation_quality" ? "na" : "ok"])) });
    await transition(validator, versionId, "validated");
  }
  await loadDemoPreview(sql, randomBytes(32).toString("base64url"));
  return { sheets, inProgress: STAGED.length + 1, accounts: DEMO_ACCOUNTS.length };
}

/** Au démarrage : les échéances des travaux fictifs repartent d'aujourd'hui, même si l'image a été fabriquée il y a des semaines. */
export async function refreshDemoDates(sql: Sql): Promise<void> {
  const [me] = await sql<{ db: string }[]>`select current_database() as db`;
  if (!/_demo$/.test(me!.db)) throw new Error(`Refusé sur la base « ${me!.db} »`);
  await sql`update private.editorial_assignments set due_on = due_on + (current_date - created_at::date), created_at = now() where created_at::date < current_date and due_on is not null`;
}
