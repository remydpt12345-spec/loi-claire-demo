import { REPORT_REASONS, store, type ReportReason } from "@loi-claire/lawgan";
import { json, readJson, sameOrigin } from "@/lib/api";
import { lawgan, lawganOpen, who } from "@/lib/lawgan";
import { clientIp, WindowLimiter } from "@/lib/rate-limit";
const limiter = new WindowLimiter(10, 60_000);

/** Signaler une réponse : la question et la réponse concernées (seulement elles) sont transmises à l'équipe. */
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  if (!(await lawganOpen())) return json({ code: "LAWGAN_DISABLED" }, 404);
  if (!sameOrigin(req)) return json({ code: "INVALID_ORIGIN" }, 403);
  if (!limiter.allow(clientIp(req.headers))) return json({ code: "RATE_LIMITED" }, 429);
  const b = await readJson(req);
  const reason = REPORT_REASONS.includes(b.reason as ReportReason) ? (b.reason as ReportReason) : null;
  if (!reason || typeof b.conversationId !== "string" || typeof b.messageId !== "string") return json({ code: "INVALID" }, 400);
  const comment = typeof b.comment === "string" && b.comment.trim() ? b.comment.trim().slice(0, 2000) : null;
  const w = await who(req.headers);
  const ok = w ? await store.reportMessage(lawgan().deps.sql, lawgan().key, w.owner, b.conversationId, b.messageId, reason, comment) : false;
  return ok ? json({ ok: true }) : json({ code: "NOT_FOUND" }, 404);
}
