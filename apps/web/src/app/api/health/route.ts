import { readFileSync } from "node:fs";
import { db } from "@/lib/db";
import { checkHealth } from "@/lib/health";

/** Nom de l'archive installée (fichier VERSION écrit par infra/scripts/preparer-zip.sh) ; « dev » sur un poste. */
const VERSION = (() => { try { return readFileSync(/* turbopackIgnore: true */ "../../VERSION", "utf8").trim(); } catch { return "dev"; } })();

export const dynamic = "force-dynamic";

export async function GET() {
  const health = await checkHealth(db(), VERSION);
  return Response.json(health, {
    status: health.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
