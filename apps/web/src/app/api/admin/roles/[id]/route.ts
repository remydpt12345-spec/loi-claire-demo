import { revokeRole } from "@loi-claire/auth";
import { json, privateRoute } from "@/lib/api";
import { lc } from "@/lib/auth";

/** Retirer une attribution de rôle (mêmes règles que l'attribution). */
export const POST = privateRoute(async (_req, me, { id }) => {
  await revokeRole(lc().ctx, me.principal, id!);
  return json({ ok: true });
});
