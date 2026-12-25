import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

/**
 * VERROU des essais privés. Un hébergement gratuit est toujours joignable par internet : sans code, rien d'autre que ce verrou
 * ne répond. Le code arrive par le formulaire (puis un cookie), ou par l'en-tête `x-demo-token` pour les essais automatiques.
 */
export const ACCESS_COOKIE = "lc_acces";
export const ACCESS_HEADER = "x-demo-token";
const digest = (v: string) => createHash("sha256").update(`loi-claire-acces:${v}`).digest("hex");
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export class Access {
  private readonly pass: string;
  constructor(code: string) {
    if (code.length < 16) throw new Error("Code d'essai trop court : 16 caractères au moins.");
    this.pass = digest(code);
  }
  accepts(code: string): boolean { return same(digest(code), this.pass); }
  /** Valeur du cookie : dérivée du code, donc encore valable après un redémarrage, et nulle dès que le code change. */
  get cookie(): string { return this.pass; }
  open(req: IncomingMessage, cookie: string | undefined): boolean {
    const h = req.headers[ACCESS_HEADER];
    return (typeof h === "string" && this.accepts(h)) || (cookie !== undefined && same(cookie, this.pass));
  }
}

/** Décide de l'ouverture au démarrage. En ligne, rien n'est ouvert par oubli : il faut l'écrire en toutes lettres. */
export function accessFrom(e: Record<string, string | undefined>, siteUrl: string): Access | null {
  const local = new URL(siteUrl).protocol !== "https:";
  const mode = e.DEMO_ACCES || (local ? "public" : "");
  if (mode === "public") return null;
  if (mode === "code") return new Access(e.DEMO_ACCES_CODE ?? "");
  throw new Error("DEMO_ACCES doit valoir « code » (essai privé) ou « public » (ouvert à tous).");
}
