import { listSessions, revokeOwnSession } from "@loi-claire/auth";
import { json, privateRoute, readJson } from "@/lib/api";
import { lc } from "@/lib/auth";

/** Liste des sessions de la personne connectée — jamais de jeton, jamais les sessions d'autrui. */
export const GET = privateRoute(async (_req, me) => json({ sessions: await listSessions(lc().sql, me.user.id, me.session.id) }));

/** Fermer une de SES sessions (l'identifiant d'une session d'autrui est simplement ignoré). */
export const POST = privateRoute(async (req, me) => {
  const { id } = await readJson(req);
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return json({ code: "INVALID_ID" }, 400);
  const ok = await revokeOwnSession(lc().ctx, me.user.id, id);
  return json({ revoked: ok }, ok ? 200 : 404);
});
