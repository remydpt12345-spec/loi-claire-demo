import "server-only";
import { env } from "@loi-claire/config/env";
import { createSql, type Sql } from "@loi-claire/db";
import { isInteractiveDemo, sandbox, scope } from "./scope";

/** Connexion partagée par le processus (évite d'ouvrir une connexion par requête en développement). */
export function db(): Sql {
  const globalForDb = scope<{ __lcSql?: Sql }>();
  globalForDb.__lcSql ??= createSql(sandbox()?.databaseUrl ?? env().DATABASE_URL, { max: isInteractiveDemo() ? 3 : 5, application: "loi-claire-web", idleSeconds: isInteractiveDemo() ? 2 : undefined });
  return globalForDb.__lcSql;
}
