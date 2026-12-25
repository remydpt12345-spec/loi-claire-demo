import type { AsyncLocalStorage } from "node:async_hooks";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { ACCESS_COOKIE, ACCESS_HEADER, type Access } from "./access.ts";
import { clientAddress, Gate, limitKey, Limiter } from "./limits.ts";
import { DEMO_PATH, langOf, lockPage, noticePage, NOTICES, type Notice } from "./pages.ts";
import { DemoFull, type Sandbox, type Sandboxes } from "./sandboxes.ts";

export const COOKIE = "lc_demo";
const MAX_BODY = 1024 * 1024;

export interface ServerConfig {
  siteUrl: string;
  /** D'où vient l'adresse du visiteur : voir `clientAddress`. */
  ipSource: string;
  requestsPerMinute: number;
  writesPerMinute: number;
  spacesPerHour: number;
  /** Pages préparées en même temps (mémoire bornée). */
  concurrent: number;
  /** Durée après laquelle une page trop lente rend sa place aux autres. */
  holdMs?: number;
}
export type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/** Une lecture publique se fait sur la base commune ; tout le reste ouvre un espace personnel. */
export function needsPersonal(method: string, path: string): boolean {
  if (method !== "GET" && method !== "HEAD") return true;
  return path.startsWith("/api/auth/") || path.startsWith("/api/compte");
}

const cookies = (raw: string | undefined) => new Map((raw ?? "").split(";").map((c) => { const i = c.indexOf("="); return [c.slice(0, i).trim(), c.slice(i + 1).trim()] as const; }));

export function createDemoServer(o: { cfg: ServerConfig; spaces: Sandboxes; storage: AsyncLocalStorage<Sandbox>; handler: Handler; log?: (event: string, extra?: Record<string, unknown>) => void;
  /** Verrou des essais privés ; absent = démonstration ouverte. */
  access?: Access | null;
  /** Mesures techniques, lisibles seulement par qui a le code d'essai. */
  status?: () => Record<string, unknown> }): Server {
  const { cfg, spaces, storage } = o;
  const site = new URL(cfg.siteUrl);
  const secure = site.protocol === "https:" ? "; Secure" : "";
  const all = new Limiter(cfg.requestsPerMinute, 60_000), writes = new Limiter(cfg.writesPerMinute, 60_000), fresh = new Limiter(cfg.spacesPerHour, 3_600_000);
  const guesses = new Limiter(10, 60_000);
  const gate = new Gate(cfg.concurrent, 150);
  const attrs = `Path=/; HttpOnly; SameSite=Lax${secure}`;

  const page = (res: ServerResponse, status: number, html: string, extra: Record<string, string | string[]> = {}) => {
    res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff", "referrer-policy": "same-origin",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", ...extra });
    res.end(html);
  };
  /** Porte fermée : rien du site ne répond. Rend vrai si la demande peut continuer. */
  const pass = async (access: Access, req: IncomingMessage, res: ServerResponse, method: string, path: string, key: string, ip: string): Promise<boolean> => {
    if (method === "POST" && path === "/acces") {
      if (req.headers.origin !== site.origin) { refuse(req, res, 403, "error", path); return false; }
      if (!guesses.take(key)) { refuse(req, res, 429, "too_many", path); return false; }
      let body = "";
      for await (const chunk of req) { body += String(chunk); if (body.length > 2_000) { refuse(req, res, 413, "too_big", path); return false; } }
      const form = new URLSearchParams(body), lang = langOf(`/${form.get("langue") ?? "fr"}`);
      if (!access.accepts(form.get("code") ?? "")) { page(res, 401, lockPage(lang, true)); return false; }
      res.writeHead(303, { location: `/${lang}`, "set-cookie": `${ACCESS_COOKIE}=${access.cookie}; ${attrs}; Max-Age=604800`, "cache-control": "no-store" });
      res.end();
      return false;
    }
    if (!access.open(req, cookies(req.headers.cookie).get(ACCESS_COOKIE))) {
      if (path === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" }); res.end("User-agent: *\nDisallow: /\n"); return false; }
      page(res, 401, lockPage(langOf(path)));
      return false;
    }
    if (method === "GET" && path === "/acces/etat") {
      // Sert à vérifier, chez l'hébergeur, d'où vient l'adresse du visiteur : seule la personne qui a le code voit SA propre adresse.
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ ...o.status?.(), espaces: spaces.size, adresse: { retenue: ip, transmise: req.headers["x-forwarded-for"] ?? null, cloudflare: req.headers["cf-connecting-ip"] ?? null, directe: req.socket.remoteAddress ?? null } }));
      return false;
    }
    return true;
  };

  const refuse = (req: IncomingMessage, res: ServerResponse, status: number, notice: Notice, path: string) => {
    const lang = path.startsWith("/api") || path === "/" ? langOf(new URL(String(req.headers.referer ?? "/fr"), site).pathname) : langOf(path);
    const html = String(req.headers.accept ?? "").includes("text/html");
    res.writeHead(status, { "content-type": html ? "text/html; charset=utf-8" : "application/json", "cache-control": "no-store", "x-robots-tag": "noindex",
      "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      ...(status === 429 || status === 503 ? { "retry-after": "60" } : {}), connection: "close" });
    res.end(html ? noticePage(lang, notice) : JSON.stringify({ code: notice.toUpperCase(), message: NOTICES[lang][notice] }));
  };

  return createServer({ maxHeaderSize: 16_384, requestTimeout: 30_000, headersTimeout: 15_000 }, async (req, res) => {
    const method = req.method ?? "GET";
    let path = "/", leave: (() => void) | null = null, hold: NodeJS.Timeout | undefined;
    try {
      path = new URL(req.url ?? "/", site).pathname;
      if (path === "/sante") { const ok = spaces.healthy(); res.writeHead(ok ? 200 : 503, { "content-type": "text/plain", "cache-control": "no-store" }); return void res.end(ok ? "ok" : "ko"); }

      const ip = clientAddress(cfg.ipSource, req.headers, req.socket.remoteAddress);
      const relais = String(req.headers["x-forwarded-for"] ?? "").split(",").filter((x) => x.trim()).length; // un nombre, jamais les adresses
      const key = limitKey(ip);
      const asset = path.startsWith("/_next/static/");
      if (!asset && !all.take(key)) return refuse(req, res, 429, "too_many", path);

      if (o.access) {
        if (!(await pass(o.access, req, res, method, path, key, ip))) return;
        delete req.headers[ACCESS_HEADER];
      }

      // Ce que le site croit savoir du visiteur est écrit ICI, jamais repris de ce qu'il envoie.
      for (const h of Object.keys(req.headers)) if (h.startsWith("x-forwarded-") || h === "forwarded" || h === "x-real-ip" || h === "x-middleware-subrequest") delete req.headers[h];
      req.headers["x-real-ip"] = ip;
      req.headers.host = site.host;
      req.headers["x-forwarded-host"] = site.host;
      req.headers["x-forwarded-proto"] = site.protocol.slice(0, -1);
      if (asset) return await storage.run(spaces.common, () => o.handler(req, res));

      const write = method !== "GET" && method !== "HEAD";
      if (write) {
        if (!writes.take(key)) return refuse(req, res, 429, "too_many", path);
        const size = req.headers["content-length"];
        if ((size === undefined && req.headers["transfer-encoding"]) || Number(size ?? 0) > MAX_BODY) return refuse(req, res, 413, "too_big", path);
      }

      leave = await gate.enter();
      if (!leave) return refuse(req, res, 503, "too_many", path);
      if (res.destroyed) return; // parti pendant l'attente
      // Un envoi ou une lecture volontairement lents ne doivent pas garder la place des autres.
      hold = setTimeout(leave, cfg.holdMs ?? 15_000);
      const sent = cookies(req.headers.cookie);
      let space = spaces.find(sent.get(COOKIE));
      const setCookies: string[] = [];
      if (!space && sent.has(COOKIE)) {
        // Espace terminé : les anciens cookies ne servent plus à rien, on les retire et on le dit au visiteur.
        for (const name of sent.keys()) if (name === COOKIE || /^(__Secure-|__Host-)?lc[._-]/.test(name)) setCookies.push(`${name}=; ${attrs}; Max-Age=0`);
        if (method === "GET" && String(req.headers.accept ?? "").includes("text/html") && !req.headers.rsc) {
          res.writeHead(303, { location: `${DEMO_PATH[langOf(path)]}?etat=expire`, "set-cookie": setCookies, "cache-control": "no-store" });
          return void res.end();
        }
      }
      if (!space && needsPersonal(method, path)) {
        if (write && req.headers.origin !== site.origin) return refuse(req, res, 403, "error", path); // un autre site ne peut pas remplir le serveur
        if (!fresh.take(key)) return refuse(req, res, 429, "too_many", path);
        const made = await spaces.create();
        space = made.sandbox;
        setCookies.length = 0;
        setCookies.push(`${COOKIE}=${made.id}; ${attrs}`);
        req.headers.cookie = `${COOKIE}=${made.id}`; // un premier envoi n'a aucun autre cookie utile ; l'appel interne qui suit retrouve ainsi l'espace
        o.log?.("espace_cree", { total: spaces.size, relais });
      }
      if (space?.full && write && !path.includes("demonstrati")) return refuse(req, res, 507, "space_full", path);
      if (setCookies.length) {
        const writeHead = res.writeHead.bind(res) as (...a: unknown[]) => ServerResponse;
        let done = false;
        res.writeHead = ((...a: unknown[]) => { if (!done) { done = true; for (const c of setCookies) res.appendHeader("set-cookie", c); } return writeHead(...a); }) as typeof res.writeHead;
      }
      const target = space ?? spaces.common;
      await storage.run(target, () => spaces.use(target, () => new Promise<void>((resolve, reject) => {
        res.once("close", resolve);
        o.handler(req, res).catch(reject);
      })));
    } catch (e) {
      const full = e instanceof DemoFull;
      if (!full) o.log?.("erreur", { nom: (e as Error).name, code: (e as { code?: string }).code });
      if (res.headersSent) return void res.destroy();
      refuse(req, res, full ? 503 : 500, full ? "busy" : "error", path);
    } finally { clearTimeout(hold); leave?.(); }
  });
}

/**
 * Entrée INTERNE, à ouvrir sur 127.0.0.1 seulement. Après un envoi de formulaire, Next.js demande lui-même la page suivante :
 * sans cette entrée, il passerait par l'adresse publique, reprendrait une place dans la file et pourrait bloquer les autres.
 */
export function createInternalServer(o: Pick<Parameters<typeof createDemoServer>[0], "spaces" | "storage" | "handler" | "log"> & { siteUrl: string }): Server {
  const site = new URL(o.siteUrl);
  return createServer({ maxHeaderSize: 32_768, requestTimeout: 30_000 }, (req, res) => {
    Object.assign(req.headers, { host: site.host, "x-forwarded-host": site.host, "x-forwarded-proto": site.protocol.slice(0, -1) });
    const target = o.spaces.find(cookies(req.headers.cookie).get(COOKIE)) ?? o.spaces.common;
    o.storage.run(target, () => o.handler(req, res)).catch((e: Error) => { o.log?.("erreur_interne", { nom: e.name }); res.destroy(); });
  });
}
