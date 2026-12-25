import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Empreintes à clé (HMAC-SHA-256) : permettent de relier des événements de sécurité à une même adresse e-mail
 * ou IP sans stocker cette donnée en clair dans le journal d'audit. Sans la clé, l'empreinte ne se renverse pas.
 */
export function keyedHash(secret: string, purpose: string, value: string): string {
  const key = createHmac("sha256", secret).update(`loi-claire:${purpose}`).digest();
  return createHmac("sha256", key).update(value.trim().toLowerCase()).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
