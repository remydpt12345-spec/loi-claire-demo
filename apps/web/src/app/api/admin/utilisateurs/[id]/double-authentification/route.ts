import { resetMfa } from "@loi-claire/auth";
import { json, privateRoute, readJson } from "@/lib/api";
import { lc } from "@/lib/auth";

/** Procédure « facteur perdu » : administrateur global seulement, motif + référence de vérification d'identité. */
export const POST = privateRoute(async (req, me, { id }) => {
  const { reason, identityCheckRef } = await readJson(req);
  if (typeof reason !== "string" || typeof identityCheckRef !== "string") return json({ code: "REASON_REQUIRED" }, 400);
  await resetMfa(lc().ctx, me.principal, id!, reason, identityCheckRef);
  return json({ ok: true });
});
