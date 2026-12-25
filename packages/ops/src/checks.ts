import { statfs } from "node:fs/promises";
import type { Env } from "@loi-claire/config/env";
import { isHosted } from "@loi-claire/config/env";
import { countFictitious, environmentOf, errorsLast24h, EXPECTED_MIGRATION, featureStates, readIdentity, taskStates, type Feature, type Sql, type TaskKey } from "@loi-claire/db";

/** Contrôle complet du service, en phrases simples. `fail` : agir maintenant ; `warn` : à regarder ; `ok` : rien à faire. */
export type Level = "ok" | "warn" | "fail";
export interface Check { key: string; level: Level; message: string }

const TASK_NAMES: Record<TaskKey, string> = { purge: "Purge des données expirées", alerts: "Alertes des fiches et des sources", backup: "Sauvegarde", restore_test: "Essai de restauration" };
export const FEATURE_NAMES: Record<Feature, string> = { lawgan: "Lawgan", sign_up: "Inscriptions", search: "Recherche", beta: "Accès des testeurs" };
const date = (d: Date) => d.toLocaleString("fr-BE", { timeZone: "Europe/Brussels", dateStyle: "short", timeStyle: "short" });

export async function runChecks(sql: Sql, env: Env, opts: { url?: string; diskPath?: string } = {}): Promise<Check[]> {
  const out: Check[] = [];
  const add = (key: string, level: Level, message: string) => out.push({ key, level, message });
  const hosted = isHosted(env.APP_ENV);

  if (opts.url) {
    try {
      const r = await fetch(`${opts.url.replace(/\/$/, "")}/api/health`, { signal: AbortSignal.timeout(10_000) });
      add("site", r.ok ? "ok" : "fail", r.ok ? "Le site répond." : `Le site répond avec une erreur (${r.status}).`);
    } catch { add("site", "fail", "Le site ne répond pas."); }
  }

  try { await sql`select 1`; } catch { add("database", "fail", "La base de données ne répond pas."); return out; }
  add("database", "ok", "La base de données répond.");

  const [m] = await sql<{ last: string | null }[]>`select max(id) as last from ops.schema_migrations`.catch(() => [{ last: null }]);
  if (m!.last === EXPECTED_MIGRATION) add("migrations", "ok", "La base est à jour.");
  else if (m!.last && m!.last > EXPECTED_MIGRATION) add("migrations", "warn", "La base est plus récente que cette version du site (normal après un retour arrière).");
  else { add("migrations", "fail", "La base n'est pas à jour : lancer la migration."); return out; }

  const identity = await readIdentity(sql);
  add("identity", identity === environmentOf(env.APP_ENV) ? "ok" : "fail", identity === environmentOf(env.APP_ENV) ? `La base appartient bien à l'environnement « ${identity} ».` : `Mauvaise base : elle appartient à « ${identity ?? "aucun environnement"} ».`);
  if (hosted) {
    const n = await countFictitious(sql);
    add("fictitious", n ? "fail" : "ok", n ? `${n} élément(s) de démonstration dans cette base.` : "Aucune donnée de démonstration.");
  }

  for (const t of await taskStates(sql)) {
    const name = TASK_NAMES[t.task];
    if (!t.lastSuccessAt) add(`task_${t.task}`, hosted ? (t.task === "restore_test" ? "warn" : "fail") : "warn", `${name} : jamais réussie.`);
    else if (t.late) add(`task_${t.task}`, "fail", `${name} : ne tourne plus (dernière réussite le ${date(t.lastSuccessAt)}).`);
    else if (t.failures) add(`task_${t.task}`, "warn", `${name} : ${t.failures} échec(s) depuis la dernière réussite (${t.errorCode}).`);
    else add(`task_${t.task}`, "ok", `${name} : dernière réussite le ${date(t.lastSuccessAt)}.`);
  }

  const errors = await errorsLast24h(sql);
  add("errors", errors > 50 ? "fail" : errors ? "warn" : "ok", errors ? `${errors} erreur(s) du site en 24 heures.` : "Aucune erreur du site en 24 heures.");

  if (env.EMAIL_PROVIDER !== "smtp") add("email", hosted ? "warn" : "ok", "Aucun fournisseur d'e-mails branché : personne ne peut confirmer son adresse.");
  else {
    const [e] = await sql<{ ok: number; ko: number }[]>`select count(*) filter (where status = 'accepted')::int as ok, count(*) filter (where status = 'failed' and error_code not like '%throttled')::int as ko
      from private.email_deliveries where created_at > now() - interval '24 hours'`;
    add("email", e!.ko > e!.ok ? "fail" : e!.ko ? "warn" : "ok", `E-mails en 24 heures : ${e!.ok} accepté(s), ${e!.ko} échec(s).`);
  }

  const [d] = await sql<{ mb: number; used: number; max: number }[]>`select (pg_database_size(current_database()) / 1048576)::int as mb,
    (select count(*) from pg_stat_activity)::int as used, current_setting('max_connections')::int as max`;
  const share = d!.used / d!.max;
  add("connections", share > 0.8 ? "warn" : "ok", `Base : ${d!.mb} Mo, ${d!.used} connexions sur ${d!.max}.`);
  try {
    const f = await statfs(opts.diskPath ?? ".");
    const free = Math.round((f.bavail / f.blocks) * 100);
    add("disk", free < 10 ? "fail" : free < 20 ? "warn" : "ok", `Disque : ${free} % libre.`);
  } catch { add("disk", "warn", "Espace disque illisible."); }

  add("access", "ok", env.SITE_ACCESS === "public" ? "Le site est public." : "Le site est en bêta privée : comptes invités et équipe seulement.");
  for (const s of await featureStates(sql)) if (s.suspended) add(`switch_${s.feature}`, "warn", `${FEATURE_NAMES[s.feature]} : coupé le ${date(s.changedAt!)}. Motif : ${s.reason}`);
  add("lawgan", "ok", env.LAWGAN_ENABLED ? "Lawgan : autorisé par la configuration ; il n'ouvre que si la politique d'ouverture est remplie." : "Lawgan : fermé.");
  return out;
}

export const worst = (c: Check[]): Level => (c.some((x) => x.level === "fail") ? "fail" : c.some((x) => x.level === "warn") ? "warn" : "ok");
