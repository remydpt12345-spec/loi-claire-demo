import { env } from "@loi-claire/config/env";
import { createSql } from "./client.ts";
import { loadMigrations, migrate } from "./migrate.ts";
import { seedReference } from "./seed.ts";
import { loadDemoFixture } from "./fixtures/demo.ts";
import { assertIdentity, stampIdentity } from "./ops.ts";
import { loadLawganDemoFixture } from "./fixtures/lawgan-demo.ts";

const cmd = process.argv[2];
const e = env();
if (cmd === "e2e-prepare" || cmd === "demo-prepare") {
  // Base e2e absente (ex. base dédiée à Lawgan) : créée vide, seulement si son nom finit par _e2e.
  const url = new URL(e.DATABASE_URL);
  const name = decodeURIComponent(url.pathname.slice(1));
  if (new RegExp(`^[a-z0-9_]+_${cmd === "demo-prepare" ? "demo" : "e2e"}$`).test(name)) {
    url.pathname = "/postgres";
    const admin = createSql(url.toString(), { max: 1, application: "loi-claire-cli" });
    try {
      const [found] = await admin<{ n: number }[]>`select count(*)::int as n from pg_database where datname = ${name}`;
      if (!found!.n) await admin.unsafe(`create database "${name}"`);
    } finally { await admin.end(); }
  }
}
const sql = createSql(e.DATABASE_URL, { max: 1, application: "loi-claire-cli" });

try {
  if (cmd === "migrate") {
    // Une base appartient à un seul environnement : contrôle AVANT toute migration, marquage après.
    await assertIdentity(sql, e.APP_ENV);
    const r = await migrate(sql);
    await stampIdentity(sql, e.APP_ENV);
    console.log(`Migrations appliquées : ${r.applied.join(", ") || "aucune"} · déjà en place : ${r.skipped.length}`);
  } else if (cmd === "seed") {
    await assertIdentity(sql, e.APP_ENV);
    await seedReference(sql);
    console.log("Données de référence à jour.");
  } else if (cmd === "status") {
    const all = await loadMigrations();
    const done = new Set((await sql<{ id: string }[]>`select id from ops.schema_migrations`.catch(() => [])).map((r) => r.id));
    for (const m of all) console.log(`${done.has(m.id) ? "✔" : "·"} ${m.id}`);
  } else if (cmd === "reset") {
    // Réinitialisation : réservée au développement et aux tests, jamais ailleurs.
    if (e.APP_ENV !== "development" && e.APP_ENV !== "test") throw new Error("reset interdit hors développement/test");
    await assertIdentity(sql, e.APP_ENV);
    await sql.unsafe("drop schema if exists content cascade; drop schema if exists private cascade; drop schema if exists ops cascade;");
    const r = await migrate(sql);
    await stampIdentity(sql, e.APP_ENV);
    await seedReference(sql);
    console.log(`Base réinitialisée (${r.applied.length} migrations) et données de référence chargées.`);
  } else if (cmd === "e2e-prepare") {
    // Base des tests de bout en bout : remise à zéro + jeu de démonstration fictif. Refusé sur toute autre base.
    const db = (await sql<{ db: string }[]>`select current_database() as db`)[0]!.db;
    if (!db.endsWith("_e2e")) throw new Error(`e2e-prepare refusé sur la base « ${db} » (réservé à *_e2e)`);
    await assertIdentity(sql, e.APP_ENV);
    await sql.unsafe("drop schema if exists content cascade; drop schema if exists private cascade; drop schema if exists ops cascade;");
    await migrate(sql);
    await stampIdentity(sql, e.APP_ENV);
    await seedReference(sql);
    await loadDemoFixture(sql);
    // Corpus FICTIF de Lawgan : seulement sur demande (base dédiée), pour ne pas fausser la bibliothèque publique.
    if (process.argv.includes("--lawgan")) await loadLawganDemoFixture(sql);
    console.log(`Base ${db} prête pour les tests de bout en bout (jeu de démonstration chargé).`);
  } else if (cmd === "demo-prepare") {
    // Base de l'APERÇU DE DÉMONSTRATION : séparée de toute base réelle, remise à zéro, uniquement des données FICTIVES.
    // Refusé sur toute base dont le nom ne finit pas par _demo, et hors de l'environnement « demonstration ».
    const db = (await sql<{ db: string }[]>`select current_database() as db`)[0]!.db;
    if (!db.endsWith("_demo")) throw new Error(`demo-prepare refusé sur la base « ${db} » (réservé à *_demo)`);
    if (e.APP_ENV !== "demonstration") throw new Error("demo-prepare exige APP_ENV=demonstration");
    await sql.unsafe("drop schema if exists content cascade; drop schema if exists private cascade; drop schema if exists ops cascade;");
    await migrate(sql);
    await stampIdentity(sql, e.APP_ENV);
    await seedReference(sql);
    await loadDemoFixture(sql);
    await loadLawganDemoFixture(sql);
    console.log(`Base ${db} prête pour l'aperçu (données fictives de démonstration).`);
  } else {
    console.error("Usage : migrate | seed | status | reset | e2e-prepare | demo-prepare");
    process.exitCode = 2;
  }
} finally {
  await sql.end();
}
