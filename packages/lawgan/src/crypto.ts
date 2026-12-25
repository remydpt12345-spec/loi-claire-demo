import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

/**
 * Chiffrement applicatif des conversations (AES-256-GCM). Format : `v1:` + base64(iv[12] | tag[16] | texte chiffré).
 * La clé est DATA_ENCRYPTION_KEY (32 octets, base64). Une base volée ou une sauvegarde ne livre donc aucun texte.
 */
export interface Keyring { key: Buffer }

export function keyring(base64Key: string): Keyring {
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32) throw new Error("Clé de chiffrement invalide (32 octets attendus)");
  return { key };
}

export function seal(k: Keyring, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k.key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return "v1:" + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}

export function open(k: Keyring, sealed: string): string {
  if (!sealed.startsWith("v1:")) throw new Error("Format chiffré inconnu");
  const raw = Buffer.from(sealed.slice(3), "base64");
  const d = createDecipheriv("aes-256-gcm", k.key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

export const sealJson = (k: Keyring, v: unknown) => seal(k, JSON.stringify(v));
export const openJson = <T>(k: Keyring, s: string): T => JSON.parse(open(k, s)) as T;

/** Empreinte d'une clé de conversation anonyme (le cookie porte la clé, la base seulement son empreinte). */
export function anonKeyHash(k: Keyring, anonKey: string): string {
  return createHmac("sha256", k.key).update("lawgan-anon:" + anonKey).digest("hex");
}

export const newAnonKey = () => randomBytes(24).toString("base64url");
