import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Sql } from "postgres";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

export interface Migration {
  id: string;
  sql: string;
  checksum: string;
}

/** Instructions considérées comme destructives : interdites sans autorisation écrite dans l'en-tête du fichier. */
const DESTRUCTIVE = [
  /^drop\s+(table|schema|column|database|type|view|materialized\s+view|index|function|trigger)\b/i,
  /^truncate\b/i,
  /^delete\s+from\b/i,
  /^update\s+\S+\s+set\b/i,
  /^alter\s+table\b[\s\S]*\bdrop\b/i,
  /^alter\s+table\b[\s\S]*\balter\s+column\b[\s\S]*\btype\b/i,
];
const APPROVAL = /^--\s*destructive-approved-by:\s*\S+.*\(\d{4}-\d{2}-\d{2}\)\s*$/m;

/** Retire commentaires et corps de fonctions ($$ … $$) avant l'analyse : seules les instructions exécutées comptent,
 * analysées une par une depuis leur début (un « before delete » dans un déclencheur n'est pas une suppression). */
function executableText(sql: string): string {
  return sql.replace(/\$\$[\s\S]*?\$\$/g, "$$$$").replace(/--.*$/gm, "");
}

export class MigrationError extends Error {
  override name = "MigrationError";
}

export function checkDestructive(id: string, sql: string): void {
  const statements = executableText(sql).split(";").map((st) => st.trim()).filter(Boolean);
  const hit = DESTRUCTIVE.find((re) => statements.some((st) => re.test(st)));
  if (hit && !APPROVAL.test(sql)) {
    throw new MigrationError(
      `Migration ${id} : instruction destructive détectée (${hit.source}). ` +
        `Elle exige une sauvegarde vérifiée et l'en-tête « -- destructive-approved-by: <nom> (AAAA-MM-JJ) ».`,
    );
  }
}

export async function loadMigrations(dir = MIGRATIONS_DIR): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
  const seen = new Set<string>();
  const out: Migration[] = [];
  for (const file of files) {
    const id = file.replace(/\.sql$/, "");
    const num = id.slice(0, 4);
    if (seen.has(num)) throw new MigrationError(`Numéro de migration en double : ${num}`);
    seen.add(num);
    const sql = await readFile(path.join(dir, file), "utf8");
    checkDestructive(id, sql);
    out.push({ id, sql, checksum: createHash("sha256").update(sql).digest("hex") });
  }
  return out;
}

async function ensureTable(sql: Sql): Promise<void> {
  await sql`create schema if not exists ops`;
  await sql`
    create table if not exists ops.schema_migrations (
      id text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    )`;
}

export interface MigrateResult {
  applied: string[];
  skipped: string[];
}

/**
 * Applique les migrations manquantes, chacune dans sa transaction, sous verrou consultatif
 * (deux déploiements simultanés ne migrent pas en même temps). Une migration déjà appliquée
 * dont le fichier a changé arrête tout : on n'édite jamais une migration publiée.
 */
export async function migrate(sql: Sql, migrations?: Migration[]): Promise<MigrateResult> {
  const list = migrations ?? (await loadMigrations());
  await ensureTable(sql);
  const result: MigrateResult = { applied: [], skipped: [] };
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('loi-claire:migrations'))`;
    const done = new Map((await tx<{ id: string; checksum: string }[]>`select id, checksum from ops.schema_migrations`).map((r) => [r.id, r.checksum]));
    for (const m of list) {
      const prev = done.get(m.id);
      if (prev) {
        if (prev !== m.checksum) throw new MigrationError(`La migration ${m.id} a été modifiée après application`);
        result.skipped.push(m.id);
        continue;
      }
      await tx.unsafe(m.sql);
      await tx`insert into ops.schema_migrations (id, checksum) values (${m.id}, ${m.checksum})`;
      result.applied.push(m.id);
    }
    const known = new Set(list.map((m) => m.id));
    const unknown = [...done.keys()].filter((id) => !known.has(id));
    if (unknown.length) throw new MigrationError(`Migrations en base absentes du code : ${unknown.join(", ")}`);
  });
  return result;
}
