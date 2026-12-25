/** Compteurs en mémoire, bornés : au plus `max` actions par clé et par période. */
export class Limiter {
  private hits = new Map<string, { n: number; until: number }>();
  private readonly max: number;
  private readonly windowMs: number;
  constructor(max: number, windowMs: number) { this.max = max; this.windowMs = windowMs; }

  take(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    if (!h || h.until <= now) {
      if (this.hits.size > 20_000) this.sweep(now);
      if (this.hits.size > 20_000) return false; // attaque répartie : on refuse plutôt que de remplir la mémoire
      this.hits.set(key, { n: 1, until: now + this.windowMs });
      return true;
    }
    h.n++;
    return h.n <= this.max;
  }
  sweep(now = Date.now()) { for (const [k, h] of this.hits) if (h.until <= now) this.hits.delete(k); }
}

/** Au plus `max` pages préparées en même temps ; les autres attendent leur tour, et au-delà de `waiting` on refuse. Borne la mémoire. */
export class Gate {
  private active = 0;
  private readonly line: (() => void)[] = [];
  private readonly max: number;
  private readonly waiting: number;
  constructor(max: number, waiting: number) { this.max = max; this.waiting = waiting; }

  /** Rend la fonction qui libère la place, ou null si la file est pleine. */
  async enter(): Promise<(() => void) | null> {
    if (this.active >= this.max) {
      if (this.line.length >= this.waiting) return null;
      await new Promise<void>((r) => this.line.push(r)); // la place est transmise directement, `active` ne change pas
    } else this.active++;
    let left = false;
    return () => { if (left) return; left = true; const next = this.line.shift(); if (next) next(); else this.active--; };
  }
}

/**
 * Adresse du visiteur. `socket` : connexion directe. `x-forwarded-for:N` : N intermédiaires de confiance ajoutent chacun une
 * adresse À DROITE ; on lit donc la N-ième en partant de la droite, jamais la gauche, que n'importe qui peut écrire.
 */
export function clientAddress(source: string, headers: Record<string, string | string[] | undefined>, socket: string | undefined): string {
  const direct = socket ?? "inconnue";
  if (source === "socket") return direct;
  if (source === "cf-connecting-ip") return String(headers["cf-connecting-ip"] ?? "").trim() || direct;
  const m = /^x-forwarded-for:([1-5])$/.exec(source);
  if (!m) throw new Error("DEMO_IP_SOURCE : socket, cf-connecting-ip ou x-forwarded-for:1 à 5");
  const chain = String(headers["x-forwarded-for"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return chain[chain.length - Number(m[1])] ?? direct;
}

/** Une même box ou un même téléphone change d'adresse IPv6 à volonté : on compte par bloc /64. */
export function limitKey(ip: string): string {
  if (!ip.includes(":") || ip.startsWith("::ffff:")) return ip;
  return ip.split(":").slice(0, 4).join(":");
}
