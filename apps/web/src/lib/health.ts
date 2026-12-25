import { EXPECTED_MIGRATION, taskStates, type Sql } from "@loi-claire/db";

export interface Health {
  status: "ok" | "degraded";
  checks: { database: "ok" | "unreachable" | "outdated"; migrations: number | null };
  version: string;
}

/**
 * État de santé : ne révèle ni adresse, ni message d'erreur interne, ni configuration. Une base en retard sur le code
 * est signalée ; une base en avance (après un retour à la version précédente) est acceptée.
 */
export async function checkHealth(sql: Sql, version: string): Promise<Health> {
  try {
    const [row] = await sql<{ n: number; last: string | null }[]>`select count(*)::int as n, max(id) as last from ops.schema_migrations`;
    const ok = !!row?.last && row.last >= EXPECTED_MIGRATION;
    return { status: ok ? "ok" : "degraded", checks: { database: ok ? "ok" : "outdated", migrations: row?.n ?? 0 }, version };
  } catch {
    return { status: "degraded", checks: { database: "unreachable", migrations: null }, version };
  }
}

/** Purge, alertes et sauvegarde tournent-elles encore ? Réponse sans détail, pour un outil de surveillance extérieur. */
export async function checkTasks(sql: Sql): Promise<{ status: "ok" | "late" }> {
  try {
    const late = (await taskStates(sql)).some((t) => t.task !== "restore_test" && t.late);
    return { status: late ? "late" : "ok" };
  } catch {
    return { status: "late" };
  }
}
