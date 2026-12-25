/**
 * Limitation de débit simple, en mémoire, par clé (adresse IP) et par fenêtre fixe.
 * Suffisant pour une bêta sur une seule instance ; à remplacer par un compteur partagé si plusieurs instances.
 * Aucune adresse n'est journalisée ni conservée au-delà de la fenêtre.
 */
export class WindowLimiter {
  private hits = new Map<string, { start: number; n: number }>();
  constructor(private readonly max: number, private readonly windowMs: number, private readonly maxKeys = 50_000) {}

  /** true si la requête est admise. */
  allow(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    if (!h || now - h.start >= this.windowMs) {
      if (this.hits.size >= this.maxKeys) this.sweep(now);
      this.hits.set(key, { start: now, n: 1 });
      return true;
    }
    h.n++;
    return h.n <= this.max;
  }

  private sweep(now: number) {
    for (const [k, h] of this.hits) if (now - h.start >= this.windowMs) this.hits.delete(k);
    if (this.hits.size >= this.maxKeys) this.hits.clear();
  }
}

/** Adresse du client : en-tête écrit par le serveur web (CLIENT_IP_HEADER, vérifié au démarrage). */
export function clientIp(headers: Headers, header = process.env.CLIENT_IP_HEADER ?? "x-forwarded-for"): string {
  const raw = headers.get(header) ?? "";
  return raw.split(",")[0]?.trim() || "inconnu";
}
