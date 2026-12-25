import { AsyncLocalStorage } from "node:async_hooks";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { accessFrom, type Access } from "./access.ts";
import { memory } from "./memory.ts";
import { createDemoServer, createInternalServer } from "./server.ts";
import { Sandboxes, type Sandbox } from "./sandboxes.ts";

/** Démarre la démonstration interactive : espaces visiteurs + site Next.js, dans un seul processus. Aucun appel vers l'extérieur. */
const log = (event: string, extra: Record<string, unknown> = {}) => console.info(JSON.stringify({ at: new Date().toISOString(), event, ...extra }));
const e = process.env;
const need = (k: string) => e[k] || (console.error(`Réglage manquant : ${k}`), process.exit(1));
const num = (k: string, d: number) => { const n = Number(e[k] ?? d); if (!Number.isFinite(n) || n <= 0) { console.error(`Réglage invalide : ${k}`); process.exit(1); } return n; };
if (e.APP_ENV !== "interactive_demo") { console.error("Ce serveur ne démarre qu'avec APP_ENV=interactive_demo."); process.exit(1); }

let access: Access | null;
try { access = accessFrom(e, need("PUBLIC_SITE_URL")); } catch (x) { console.error((x as Error).message); process.exit(1); }

const appUrl = need("DATABASE_URL");
const spaces = new Sandboxes({
  appUrl, managerUrl: need("DEMO_MANAGER_URL"), template: need("DEMO_TEMPLATE"), common: new URL(appUrl).pathname.slice(1), prefix: "lcv",
  max: num("DEMO_MAX_SPACES", 30), idleMs: num("DEMO_IDLE_MINUTES", 60) * 60_000, maxAgeMs: Math.min(num("DEMO_MAX_HOURS", 6), 6) * 3_600_000, maxBytes: num("DEMO_MAX_MB", 40) * 1024 * 1024, releaseMs: 60_000,
});
await spaces.start();

const storage = ((globalThis as Record<symbol, unknown>)[Symbol.for("loi-claire.demo.sandbox")] = new AsyncLocalStorage<Sandbox>()) as AsyncLocalStorage<Sandbox>;
const port = num("PORT", 3000), hostname = e.HOSTNAME_BIND ?? "0.0.0.0";
const { default: next } = await import("next");
const app = (next as unknown as (o: object) => { prepare(): Promise<void>; getRequestHandler(): (a: unknown, b: unknown) => Promise<void> })({
  dev: false, dir: fileURLToPath(new URL("../../web", import.meta.url)), hostname: "localhost", port });
await app.prepare();

const internal = createInternalServer({ spaces, storage, handler: app.getRequestHandler(), log, siteUrl: need("PUBLIC_SITE_URL") });
await new Promise<void>((r) => internal.listen(0, "127.0.0.1", r));
// Réglage lu par Next.js 16.5.1 (version figée) pour ses propres appels ; à revérifier à chaque mise à jour de Next.js.
process.env.__NEXT_PRIVATE_ORIGIN = `http://127.0.0.1:${(internal.address() as AddressInfo).port}`;

const server = createDemoServer({
  spaces, storage, handler: app.getRequestHandler(), log, access,
  status: () => ({ depuis_s: Math.round(process.uptime()), ...memory() }),
  // Essais privés : une seule machine joue tous les visiteurs, les limites par adresse sont donc plus larges.
  cfg: { siteUrl: need("PUBLIC_SITE_URL"), ipSource: e.DEMO_IP_SOURCE ?? "socket", requestsPerMinute: num("DEMO_REQUESTS_PER_MINUTE", access ? 6000 : 600),
    writesPerMinute: num("DEMO_WRITES_PER_MINUTE", access ? 600 : 60), spacesPerHour: num("DEMO_SPACES_PER_HOUR", access ? 500 : 20), concurrent: num("DEMO_CONCURRENT", 2) },
});
server.listen(port, hostname, () => log("pret", { port, acces: access ? "code" : "public" }));
setInterval(() => void spaces.beat(), 10_000).unref();
setInterval(() => { if (spaces.size) log("mesure", { espaces: spaces.size, ...memory() }); }, 60_000).unref();
setInterval(() => void spaces.sweep().then((n) => { if (n) log("menage", { supprimes: n }); }).catch(() => log("menage_echec")), 30_000).unref();
for (const s of ["SIGTERM", "SIGINT"] as const) process.once(s, () => {
  server.close();
  void spaces.stop().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 8_000).unref();
});
