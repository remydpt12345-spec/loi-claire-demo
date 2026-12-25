import { setUserStatus } from "@loi-claire/auth";
import { json, privateRoute, readJson } from "@/lib/api";
import { lc } from "@/lib/auth";

/** Suspendre / réactiver : droits vérifiés côté serveur (pays, rang, jamais soi-même), motif obligatoire. */
export const POST = privateRoute(async (req, me, { id }) => {
  const { status, reason } = await readJson(req);
  if (status !== "active" && status !== "suspended" && status !== "disabled") return json({ code: "INVALID_STATUS" }, 400);
  if (typeof reason !== "string" || !reason.trim()) return json({ code: "REASON_REQUIRED" }, 400);
  await setUserStatus(lc().ctx, me.principal, id!, status, reason);
  return json({ ok: true });
});
