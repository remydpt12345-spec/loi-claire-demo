import { env } from "@loi-claire/config/env";
import { createSql, trackTask } from "@loi-claire/db";
import { createAuditor } from "./audit";
import { purgeExpired } from "./account";

/**
 * Commandes d'exploitation (accès serveur uniquement) :
 * - bootstrap-admin <email> : donne le rôle administrateur global au PREMIER compte (refusé s'il en existe déjà un).
 *   Le compte doit exister, avoir vérifié son e-mail ; il devra activer la double authentification avant tout droit.
 * - purge : supprime les données techniques expirées (sessions, jetons, limites, e-mails de dev, comptes non vérifiés > 30 j).
 */
const [cmd, arg] = process.argv.slice(2);
const e = env();
const sql = createSql(e.DATABASE_URL, { max: 1, application: "loi-claire-auth-cli" });

try {
  if (cmd === "bootstrap-admin") {
    if (!arg) throw new Error("Usage : bootstrap-admin <email>");
    const [existing] = await sql<{ n: number }[]>`select count(*)::int as n from private.user_roles where role_key = 'global_admin'`;
    if ((existing?.n ?? 0) > 0) throw new Error("Un administrateur global existe déjà : passez par l'interface d'administration.");
    const [u] = await sql<{ id: string; email_verified: boolean }[]>`select id, email_verified from private.users where email = ${arg}`;
    if (!u) throw new Error("Aucun compte avec cette adresse.");
    if (!u.email_verified) throw new Error("L'adresse de ce compte n'est pas vérifiée.");
    await sql`insert into private.user_roles (user_id, role_key) values (${u.id}, 'global_admin')`;
    await createAuditor(sql, e.BETTER_AUTH_SECRET).log({ action: "rbac.role_granted", targetType: "user", targetId: u.id, metadata: { role: "global_admin", reason: "bootstrap" } });
    console.log("Rôle administrateur global attribué. La double authentification devra être activée à la prochaine connexion.");
  } else if (cmd === "purge") {
    console.log(JSON.stringify(await trackTask(sql, "purge", () => purgeExpired(sql))));
  } else {
    console.error("Usage : bootstrap-admin <email> | purge");
    process.exitCode = 2;
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
