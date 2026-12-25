import { purgeExpired } from "@loi-claire/auth";
import { env, isHosted } from "@loi-claire/config/env";
import { assertIdentity, assertReadOnlyRole, countError, createSql, EnvironmentMismatch, safeCode, trackTask, type Sql } from "@loi-claire/db";
import { refreshAlerts } from "@loi-claire/editorial";
import { isOnlineDemo } from "./public-demo";

const g = globalThis as unknown as { __lcService?: { sql: Sql } };
const say = (event: string, extra: Record<string, unknown> = {}) => console.info(JSON.stringify({ at: new Date().toISOString(), event, ...extra }));

export async function startService() {
  if (g.__lcService) return;
  let e;
  try { e = env(); } catch (err) { console.error((err as Error).message); process.exit(1); }
  const sql = createSql(e.DATABASE_URL, { max: 1, application: "loi-claire-taches" });
  g.__lcService = { sql };
  await checkIdentity(sql, e.APP_ENV);
  if (e.APP_ENV === "public_demo") return; // lecture seule : ni purge, ni alertes, ni compteur d'erreurs
  if (e.APP_ENV === "interactive_demo") return; // base commune en lecture seule ; chaque espace visiteur est jeté en entier
  if (process.env.PURGE_AUTOMATIQUE === "false") return;
  const run = async () => {
    await task("purge", sql, async () => Object.values(await purgeExpired(sql)).reduce((a, b) => a + b, 0));
    await task("alerts", sql, () => refreshAlerts(sql));
  };
  void run();
  setInterval(run, 60 * 60 * 1000).unref();
}

async function task(key: "purge" | "alerts", sql: Sql, fn: () => Promise<number>) {
  try { say(`task_${key}`, { count: await trackTask(sql, key, fn) }); } catch (err) {
    console.error(JSON.stringify({ at: new Date().toISOString(), event: `task_${key}_failed`, error: safeCode(err) }));
  }
}

/** Mauvaise base : arrêt. Base injoignable : le site démarre (état « degraded ») et le contrôle est refait chaque demi-minute. */
async function checkIdentity(sql: Sql, appEnv: string): Promise<void> {
  try {
    await assertIdentity(sql, appEnv, { required: isHosted(appEnv) });
    if (appEnv === "public_demo") await assertReadOnlyRole(sql);
  } catch (err) {
    if (err instanceof EnvironmentMismatch) { console.error(`Arrêt : ${err.message}`); process.exit(1); }
    setTimeout(() => void checkIdentity(sql, appEnv), 30_000).unref();
  }
}

export async function reportError(err: unknown, ctx: { routePath?: string; routeType?: string }) {
  console.error(JSON.stringify({ at: new Date().toISOString(), event: "request_error", error: safeCode(err ?? {}), digest: (err as { digest?: string })?.digest, route: ctx.routePath, type: ctx.routeType }));
  if (g.__lcService && !isOnlineDemo()) await countError(g.__lcService.sql, ctx.routeType ?? "unknown").catch(() => undefined);
}
