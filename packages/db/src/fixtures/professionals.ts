import type { Sql } from "../client.ts";
import type { Tx } from "../actor.ts";

/**
 * POUR LES TESTS AUTOMATISÉS ET L'APERÇU DE DÉMONSTRATION UNIQUEMENT (base `*_test`, `*_e2e` ou `*_demo`).
 * Depuis le lot 5, relire ou valider juridiquement exige un profil professionnel VÉRIFIÉ par une autre personne.
 * Ce module fait passer un compte de test par le vrai chemin : déclaration par la personne, puis contrôle enregistré par
 * un vérificateur fictif (administrateur du pays), avec une preuve explicitement marquée « jeu de test ».
 * Aucune personne réelle, aucune qualification réelle : refusé sur toute autre base.
 */
export const TEST_VERIFIER = "00000000-0000-4000-8000-00000000f001";

async function guard(db: Sql | Tx) {
  const name = (await db<{ name: string }[]>`select current_database() as name`)[0]!.name;
  if (!/_(test|e2e|demo)$/.test(name)) throw new Error(`Profils de test refusés sur la base « ${name} » (réservés aux bases de test et de démonstration)`);
}

async function run(db: Sql | Tx, fn: (tx: Tx) => Promise<void>) {
  if ("begin" in db && typeof db.begin === "function") await (db as Sql).begin(fn);
  else await fn(db as Tx);
}

export async function verifiedProfileForTests(db: Sql | Tx, userId: string, countryId: string, fn: string = "legal_validator"): Promise<void> {
  await guard(db);
  await run(db, async (tx) => {
    await tx`insert into private.users (id, email, email_verified, name, two_factor_enabled)
             values (${TEST_VERIFIER}, 'verificateur-fictif@test.invalid', true, 'Vérificateur fictif', true) on conflict do nothing`;
    await tx`insert into private.user_roles (user_id, role_key, country_id) values (${TEST_VERIFIER}, 'country_admin', ${countryId}) on conflict do nothing`;
    await tx`select set_config('lc.actor', ${userId}, true)`;
    await tx`insert into private.professional_profiles (user_id, country_id, first_name, last_name, function, profession, declared_qualifications, work_languages)
             values (${userId}, ${countryId}, 'Profil', 'de test', ${fn}, 'other', 'Profil fictif de test automatisé : aucune qualification réelle', '{fr,nl,en}')
             on conflict (user_id, country_id) do nothing`;
    const [p] = await tx<{ id: string; verification_status: string }[]>`
      select id, verification_status from private.professional_profiles where user_id = ${userId} and country_id = ${countryId}`;
    if (p!.verification_status === "verified") return;
    await tx`select set_config('lc.actor', ${TEST_VERIFIER}, true)`;
    await tx`insert into private.professional_verification_events (profile_id, checked_by, action, evidence_kind, evidence_reference, valid_until, comment)
             values (${p!.id}, ${TEST_VERIFIER}, 'verify', 'other', 'Jeu de test automatisé : aucune personne ni preuve réelle',
                     current_date + 365, 'Test automatisé')`;
    await tx`select set_config('lc.actor', '', true)`;
  });
}
