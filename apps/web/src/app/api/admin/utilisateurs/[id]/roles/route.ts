import { assignRole } from "@loi-claire/auth";
import { ROLES } from "@loi-claire/db/rbac";
import { json, privateRoute, readJson } from "@/lib/api";
import { lc } from "@/lib/auth";

/** Attribuer un rôle : règles anti-escalade appliquées côté serveur, quoi que le navigateur envoie. */
export const POST = privateRoute(async (req, me, { id }) => {
  const { role, countryId, jurisdictionId } = await readJson(req);
  const def = ROLES.find((r) => r.key === role);
  if (!def) return json({ code: "INVALID_ROLE" }, 400);
  const c = typeof countryId === "string" && countryId ? countryId : null;
  const j = typeof jurisdictionId === "string" && jurisdictionId ? jurisdictionId : null;
  await assignRole(lc().ctx, me.principal, id!, def.key, c, j);
  return json({ ok: true });
});
