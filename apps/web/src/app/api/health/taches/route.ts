import { db } from "@/lib/db";
import { checkTasks } from "@/lib/health";

export const dynamic = "force-dynamic";

/** 200 si les tâches automatiques tournent, 503 sinon : à brancher sur la surveillance extérieure. */
export async function GET() {
  const r = await checkTasks(db());
  return Response.json(r, { status: r.status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
