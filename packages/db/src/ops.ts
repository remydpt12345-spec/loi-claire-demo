import type { Sql } from "postgres";

/** Dernière migration attendue par ce code (vérifiée par test) : l'état de santé compare la base à cette valeur. */
export const EXPECTED_MIGRATION = "0019_exploitation_et_beta";

/** Date lue en base : certaines connexions du site la rendent en texte (« 2026-12-24 12:06:11+00 »). */
export function toDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(v.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
}

// ---------------------------------------------------------------- Identité de la base
export type EnvironmentName = "local" | "demonstration" | "preproduction" | "production";
export const environmentOf = (appEnv: string): EnvironmentName =>
  appEnv === "public_demo" || appEnv === "interactive_demo" ? "demonstration" : appEnv === "production" || appEnv === "preproduction" || appEnv === "demonstration" ? appEnv : "local";

export class EnvironmentMismatch extends Error {
  override name = "EnvironmentMismatch";
}

/** Environnement auquel la base appartient ; null si elle n'a pas encore d'identité. */
export async function readIdentity(sql: Sql): Promise<EnvironmentName | null> {
  const [t] = await sql<{ ok: boolean }[]>`select to_regclass('ops.environment_identity') is not null as ok`;
  if (!t!.ok) return null;
  const [r] = await sql<{ environment: EnvironmentName }[]>`select environment from ops.environment_identity`;
  return r?.environment ?? null;
}

/** Contenus de démonstration présents ? Ils portent tous un préfixe visible ou une adresse de test. */
export async function countFictitious(sql: Sql): Promise<number> {
  const [r] = await sql<{ n: number }[]>`
    select ((select count(*) from content.legal_content_versions where title ~ '^\\[(FICTIF|FICTIEF|FICTITIOUS|DÉMO)\\]')
          + (select count(*) from content.orientation_resources where names::text ~ '\\[(FICTIF|FICTIEF|FICTITIOUS|DÉMO)\\]')
          + (select count(*) from private.users where email::text like '%@test.invalid' or email::text like '%@example.test' or email::text like '%@demo.invalid'))::int as n`;
  return r!.n;
}

/** Refuse si la base appartient à un autre environnement. À appeler AVANT toute migration. */
export async function assertIdentity(sql: Sql, appEnv: string, opts: { required?: boolean } = {}): Promise<void> {
  const want = environmentOf(appEnv);
  const have = await readIdentity(sql);
  if (have === null) {
    if (opts.required) throw new EnvironmentMismatch("Cette base n'a pas d'identité : lancer d'abord « db:migrate » avec la bonne configuration.");
    return;
  }
  if (have !== want) throw new EnvironmentMismatch(`Cette base appartient à l'environnement « ${have} », pas à « ${want} ». Rien n'a été fait.`);
}

/** Marque la base (une seule fois). Une base réelle ou de préproduction ne peut pas contenir de données de démonstration. */
export async function stampIdentity(sql: Sql, appEnv: string): Promise<EnvironmentName> {
  const want = environmentOf(appEnv);
  await assertIdentity(sql, appEnv);
  if (want === "production" || want === "preproduction") {
    const n = await countFictitious(sql);
    if (n > 0) throw new EnvironmentMismatch(`Cette base contient ${n} élément(s) de démonstration : elle ne peut pas devenir « ${want} ».`);
  }
  await sql`insert into ops.environment_identity (environment, data_kind) values (${want}, ${want === "production" ? "real" : "fictitious"}) on conflict do nothing`;
  await assertIdentity(sql, appEnv, { required: true });
  return want;
}

/**
 * Démonstration publique : le site doit se connecter avec un rôle qui ne peut RIEN écrire et ne voit pas les données
 * privées (comptes, journal, atelier). Vérifié au démarrage : même une faille du site ne donnerait accès à rien d'autre.
 */
export async function assertReadOnlyRole(sql: Sql): Promise<void> {
  const [r] = await sql<{ super: boolean; priv: boolean; writes: number; creates: boolean; drafts: boolean }[]>`
    select (select rolsuper or rolcreaterole or rolcreatedb or rolbypassrls from pg_roles where rolname = current_user) as super,
      has_schema_privilege('private', 'usage') as priv,
      (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('content', 'private', 'ops') and c.relkind in ('r', 'p', 'v', 'm')
          and (pg_has_role(c.relowner, 'usage') or has_table_privilege(c.oid, 'insert, update, delete, truncate'))) as writes,
      has_schema_privilege('content', 'create') or has_schema_privilege('ops', 'create') as creates,
      has_table_privilege('content.legal_content_versions', 'select') as drafts`;
  if (r!.super || r!.priv || r!.writes > 0 || r!.creates || r!.drafts) {
    throw new EnvironmentMismatch("La démonstration publique exige le rôle de lecture seule créé par « demo-publique » (DATABASE_URL du site).");
  }
}

// ---------------------------------------------------------------- Tâches automatiques
export type TaskKey = "purge" | "alerts" | "backup" | "restore_test";
/** Délai maximal (heures) depuis la dernière réussite. Au-delà, la tâche est considérée comme arrêtée. */
export const TASK_MAX_AGE_HOURS: Record<TaskKey, number> = { purge: 3, alerts: 3, backup: 26, restore_test: 24 * 100 };

/** Exécute une tâche et note début, réussite ou échec. L'erreur est rendue à l'appelant, jamais son message en base. */
export async function trackTask<T>(sql: Sql, task: TaskKey, fn: () => Promise<T>): Promise<T> {
  await sql`insert into ops.task_runs (task) values (${task}) on conflict (task) do update set last_started_at = now()`;
  try {
    const r = await fn();
    await sql`update ops.task_runs set last_success_at = now(), consecutive_failures = 0, last_error_code = null where task = ${task}`;
    return r;
  } catch (e) {
    await sql`update ops.task_runs set last_failure_at = now(), consecutive_failures = consecutive_failures + 1, last_error_code = ${safeCode(e)} where task = ${task}`.catch(() => undefined);
    throw e;
  }
}
/** Code d'erreur sans message (le message peut contenir une donnée). Dans le site construit, les noms de classes sont raccourcis : le code PostgreSQL prime. */
export const safeCode = (e: unknown) => String((e as { code?: unknown }).code ?? (e as Error).name ?? "error").replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "error";

export interface TaskState { task: TaskKey; lastSuccessAt: Date | null; failures: number; errorCode: string | null; late: boolean }
export async function taskStates(sql: Sql): Promise<TaskState[]> {
  const rows = await sql<{ task: string; last_success_at: Date | null; consecutive_failures: number; last_error_code: string | null; age: number | null }[]>`
    select task, last_success_at, consecutive_failures, last_error_code, (extract(epoch from now() - last_success_at) / 3600)::float8 as age from ops.task_runs`;
  return (Object.keys(TASK_MAX_AGE_HOURS) as TaskKey[]).map((task) => {
    const r = rows.find((x) => x.task === task);
    return { task, lastSuccessAt: r?.last_success_at ? toDate(r.last_success_at) : null, failures: r?.consecutive_failures ?? 0, errorCode: r?.last_error_code ?? null,
      late: r?.age == null || r.age > TASK_MAX_AGE_HOURS[task] };
  });
}

// ---------------------------------------------------------------- Coupures d'urgence
export const FEATURES = ["lawgan", "sign_up", "search", "beta"] as const;
export type Feature = (typeof FEATURES)[number];
export interface FeatureState { feature: Feature; suspended: boolean; reason: string | null; changedAt: Date | null }

export async function featureStates(sql: Sql): Promise<FeatureState[]> {
  const rows = await sql<{ feature: Feature; suspended: boolean; reason: string; changed_at: Date }[]>`
    select distinct on (feature) feature, suspended, reason, changed_at from ops.feature_switches order by feature, id desc`;
  return FEATURES.map((feature) => {
    const r = rows.find((x) => x.feature === feature);
    return { feature, suspended: r?.suspended ?? false, reason: r?.reason ?? null, changedAt: r ? toDate(r.changed_at) : null };
  });
}

/** Fonctionnalité coupée ? Lu en base à chaque demande (effet immédiat). Base injoignable : considérée comme coupée. */
export async function isSuspended(sql: Sql, feature: Feature): Promise<boolean> {
  try {
    const [r] = await sql<{ suspended: boolean }[]>`select suspended from ops.feature_switches where feature = ${feature} order by id desc limit 1`;
    return r?.suspended ?? false;
  } catch {
    return true;
  }
}

/** Coupe ou rétablit. Rétablir ne fait que lever la coupure : Lawgan garde toutes ses autres conditions d'ouverture. */
export async function setFeature(sql: Sql, feature: Feature, suspended: boolean, reason: string, by: { userId?: string | null; source: "server" | "admin" }): Promise<void> {
  if (!FEATURES.includes(feature)) throw new Error(`Fonctionnalité inconnue. Possibles : ${FEATURES.join(", ")}`);
  if (reason.trim().length < 5) throw new Error("Indiquer un motif (au moins 5 caractères).");
  await sql`insert into ops.feature_switches (feature, suspended, reason, changed_by, source)
    values (${feature}, ${suspended}, ${reason.trim().slice(0, 300)}, ${by.userId ?? null}, ${by.source})`;
}

// ---------------------------------------------------------------- Compteurs d'erreurs
export async function countError(sql: Sql, source: string): Promise<void> {
  const s = source.toLowerCase().replace(/[^a-z_]/g, "_").slice(0, 40) || "unknown";
  await sql`insert into ops.error_counters (hour, source) values (date_trunc('hour', now()), ${s})
    on conflict (hour, source) do update set n = ops.error_counters.n + 1`;
}
export async function errorsLast24h(sql: Sql): Promise<number> {
  const [r] = await sql<{ n: number }[]>`select coalesce(sum(n), 0)::int as n from ops.error_counters where hour > now() - interval '24 hours'`;
  return r!.n;
}
