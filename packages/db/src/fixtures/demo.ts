import type { Sql } from "../client.ts";
import { CHECKLIST_KEYS, type Tx } from "../actor.ts";
import { verifiedProfileForTests } from "./professionals.ts";

/**
 * Jeu de démonstration POUR LES TESTS AUTOMATISÉS ET L'APERÇU DE DÉMONSTRATION UNIQUEMENT (base `*_test`, `*_e2e` ou `*_demo`).
 * Le texte est explicitement fictif : il ne doit jamais être chargé dans une base réelle.
 * Il passe par le vrai circuit éditorial (rédaction → vérification des sources → relecture juridique →
 * validation à quatre yeux avec liste de contrôle → publication → activation), ce qui prouve que la bibliothèque
 * publique n'affiche que ce qui a franchi toutes les étapes.
 */
export const DEMO = {
  writer: "00000000-0000-4000-8000-00000000d001",
  validator: "00000000-0000-4000-8000-00000000d002",
  reviewer: "00000000-0000-4000-8000-00000000d003",
  slug: "fiche-demonstration-tests",
  draftSlug: "brouillon-jamais-public",
  importSlug: "ancienne-fiche-a-revalider",
};

const TEXT = {
  fr: { title: "Fiche de démonstration (test automatisé)", summary: "Contenu fictif utilisé uniquement pour vérifier l'affichage de la bibliothèque. Aucune valeur juridique.", situation: "Situation fictive de démonstration.", rule: "Règle fictive de démonstration, reliée à une source de test.", procedure: "Démarche fictive de démonstration." },
  nl: { title: "Demonstratiefiche (geautomatiseerde test)", summary: "Fictieve inhoud, alleen gebruikt om de weergave van de bibliotheek te controleren. Geen juridische waarde.", situation: "Fictieve situatie ter demonstratie.", rule: "Fictieve regel ter demonstratie, gekoppeld aan een testbron.", procedure: "Fictieve stap ter demonstratie." },
  en: { title: "Demonstration sheet (automated test)", summary: "Fictitious content used only to check how the library is displayed. No legal value.", situation: "Fictitious demonstration situation.", rule: "Fictitious demonstration rule, linked to a test source.", procedure: "Fictitious demonstration step." },
} as const;

const act = (tx: Tx, who: string) => tx`select set_config('lc.actor', ${who}, true)`;

/**
 * Fait franchir à une version tout le circuit jusqu'à « validée » (et « publiée » si demandé), avec les vraies
 * règles de la base : chaque étape au nom de la bonne personne. Réservé aux jeux de test.
 */
export async function runCircuit(tx: Tx, versionId: string, people: { writer: string; reviewer: string; validator: string }, publish = true) {
  const [v] = await tx<{ translation_of_id: string | null }[]>`select translation_of_id from content.legal_content_versions where id = ${versionId}`;
  await act(tx, people.writer);
  await tx`update content.legal_content_versions set status = 'source_check' where id = ${versionId}`;
  await act(tx, people.reviewer);
  await tx`insert into private.editorial_reviews (version_id, reviewer_id, kind, decision) values (${versionId}, ${people.reviewer}, 'source_check', 'approve')`;
  await tx`update content.legal_content_versions set status = 'in_review' where id = ${versionId}`;
  await tx`insert into private.editorial_reviews (version_id, reviewer_id, kind, decision) values (${versionId}, ${people.reviewer}, 'legal_review', 'approve')`;
  await act(tx, people.validator);
  const links = await tx<{ source_version_id: string; section: string; pinpoint: string }[]>`
    select source_version_id, section, pinpoint from content.legal_content_version_sources where version_id = ${versionId}`;
  for (const l of links) {
    await tx`insert into private.citation_checks (version_id, source_version_id, section, pinpoint, checked_by, verdict)
             values (${versionId}, ${l.source_version_id}, ${l.section}, ${l.pinpoint}, ${people.validator}, 'confirmed')`;
  }
  const checklist = Object.fromEntries(CHECKLIST_KEYS.map((k) => [k, k === "translation_quality" && !v!.translation_of_id ? "na" : "ok"]));
  await tx`insert into private.editorial_reviews (version_id, reviewer_id, kind, decision, checklist)
           values (${versionId}, ${people.validator}, 'legal_validation', 'approve', ${tx.json(checklist)})`;
  await tx`update content.legal_content_versions set status = 'validated' where id = ${versionId}`;
  if (publish) await tx`update content.legal_content_versions set status = 'published' where id = ${versionId}`;
}

async function assertFixtureDatabase(sql: Sql) {
  const db = (await sql<{ db: string }[]>`select current_database() as db`)[0]!.db;
  if (!/_(test|e2e|demo(_\d+)?)$/.test(db)) throw new Error(`Jeu de démonstration refusé sur la base « ${db} » (réservé aux bases de test et de démonstration)`);
}

/** Trois auteurs fictifs, sans mot de passe : nécessaires au circuit à quatre yeux, personne ne peut s'y connecter. */
export async function createDemoPeople(tx: Tx, beId: string) {
    const people = [
      [DEMO.writer, "demo-redaction@test.invalid", "legal_writer"],
      [DEMO.validator, "demo-validation@test.invalid", "legal_validator"],
      [DEMO.reviewer, "demo-relecture@test.invalid", "legal_reviewer"],
    ] as const;
    for (const [id, email, role] of people) {
      // Comptes de démonstration sans mot de passe (on ne peut pas s'y connecter) ; second facteur déclaré actif
      // pour que les règles de la base les considèrent comme des membres d'équipe valides.
      await tx`insert into private.users (id, email, email_verified, name, two_factor_enabled)
               values (${id}, ${email}, true, 'Démo', true) on conflict do nothing`;
      await tx`insert into private.user_roles (user_id, role_key, country_id) values (${id}, ${role}, ${beId}) on conflict do nothing`;
      // Relecture et validation exigent un profil vérifié (lot 5) : vérification fictive, propre aux bases de test.
      if (role !== "legal_writer") await verifiedProfileForTests(tx, id, beId, role);
    }
}

export async function activateDemoCountry(tx: Tx, beId: string) {
  await tx`update content.countries set status = 'active', activated_at = now(), activated_by = ${DEMO.validator},
             activation_note = 'Activation de démonstration ou de test (contenus fictifs uniquement)' where id = ${beId}`;
}

export async function loadDemoFixture(sql: Sql): Promise<void> {
  await assertFixtureDatabase(sql);
  await sql.begin(async (tx) => {
    const [be] = await tx<{ id: string }[]>`select id from content.countries where iso2 = 'BE'`;
    await createDemoPeople(tx, be!.id);
    const [cat] = await tx<{ id: string }[]>`select id from content.legal_categories where slug = 'logement'`;
    const [wal] = await tx<{ id: string }[]>`select id from content.jurisdictions where code = 'BE-WAL-REG'`;

    await act(tx, DEMO.writer);
    const [src] = await tx<{ id: string }[]>`
      insert into content.legal_sources (country_id, kind, title, reference, publisher, url, language_code, created_by)
      values (${be!.id}, 'legislation', 'Source officielle de test (fictive)', 'Référence de test', 'Éditeur de test',
              'https://example.test/source-officielle-demo', 'fr', ${DEMO.writer}) returning id`;
    const [sv] = await tx<{ id: string }[]>`
      insert into content.legal_source_versions (source_id, version_label, in_force_from, excerpt, retrieved_at)
      values (${src!.id}, 'v-test', '2020-01-01', 'Extrait fictif de la source de test.', now()) returning id`;
    await act(tx, DEMO.validator);
    await tx`update content.legal_source_versions set verification_status = 'verified', verification_note = 'Jeu de test' where id = ${sv!.id}`;
    await act(tx, DEMO.writer);

    const newContent = async (slug: string) => (await tx<{ id: string }[]>`
      insert into content.legal_contents (country_id, category_id, slug, created_by) values (${be!.id}, ${cat!.id}, ${slug}, ${DEMO.writer}) returning id`)[0]!.id;
    const contentId = await newContent(DEMO.slug);
    await tx`insert into content.legal_content_jurisdictions (content_id, jurisdiction_id) values (${contentId}, ${wal!.id})`;

    let frId: string | null = null;
    for (const lang of ["fr", "nl", "en"] as const) {
      const t = TEXT[lang];
      await act(tx, DEMO.writer);
      const inserted: { id: string }[] = await tx<{ id: string }[]>`
        insert into content.legal_content_versions (content_id, language_code, version_no, title, summary, sections, keywords,
          valid_from, translation_of_id, origin)
        values (${contentId}, ${lang}, 1, ${t.title}, ${t.summary},
                ${tx.json({ situation: t.situation, rule: t.rule, procedure: t.procedure })}, ${["démonstration", "test", "garantie"]},
                '2026-01-01', ${frId}, ${frId ? "translation" : "editorial"})
        returning id`;
      const v = inserted[0]!;
      await tx`insert into content.legal_content_version_sources (version_id, source_version_id, section, pinpoint, supporting_excerpt)
               values (${v.id}, ${sv!.id}, 'rule', 'art. test', 'Extrait fictif qui fonde la règle de test.')`;
      await runCircuit(tx, v.id, DEMO);
      frId ??= v.id;
    }

    // Un brouillon et une ancienne fiche importée « à revalider » : ne doivent JAMAIS apparaître publiquement.
    await act(tx, DEMO.writer);
    const draft = await newContent(DEMO.draftSlug);
    await tx`insert into content.legal_content_versions (content_id, language_code, version_no, title, summary)
             values (${draft}, 'fr', 1, 'Brouillon secret jamais publié', 'Ne doit pas être visible.')`;
    const imported = await newContent(DEMO.importSlug);
    await tx`insert into content.legal_content_versions (content_id, language_code, version_no, title, summary, origin, status)
             values (${imported}, 'fr', 1, 'Ancienne fiche importée non revalidée', 'Ne doit pas être visible.', 'import_v1', 'to_revalidate')`;

    await activateDemoCountry(tx, be!.id);
  });
}
