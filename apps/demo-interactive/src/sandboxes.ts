import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";

/**
 * Un ESPACE par visiteur = une base PostgreSQL recopiée depuis le modèle fictif, supprimée après usage.
 * L'isolation ne dépend d'aucun filtre dans le code du site : deux visiteurs n'ont tout simplement pas la même base.
 */
export interface Sandbox {
  personal: boolean;
  databaseUrl: string;
  expiresAt: number | null;
  /** Vrai quand la copie a trop grossi : lecture seulement, jusqu'à la remise à zéro. */
  full: boolean;
  reset?: () => Promise<void>;
  store: Record<string, unknown>;
}
interface Slot extends Sandbox { id: string; name: string; createdAt: number; lastSeen: number; active: number }

export interface SandboxConfig {
  /** Connexion du gestionnaire (peut créer des bases), sur la base `postgres`. */
  managerUrl: string;
  /** Connexion du site (ne peut ni créer de base ni devenir administrateur). */
  appUrl: string;
  template: string;
  common: string;
  prefix: string;
  max: number;
  idleMs: number;
  maxAgeMs: number;
  maxBytes: number;
  /** Silence après lequel la mémoire (pas les données) d'un espace est libérée. */
  releaseMs: number;
  /** Nombre d'espaces gardant leurs connexions ouvertes (6 par défaut). */
  warm?: number;
}

const COOKIE_VALUE = /^[A-Za-z0-9_-]{43}$/;
const NAME = /^[a-z][a-z0-9_]{2,40}$/;

export class DemoFull extends Error { constructor() { super("Tous les espaces de démonstration sont occupés"); } }

export class Sandboxes {
  private readonly slots = new Map<string, Slot>();
  private readonly admin: Sql;
  /** Connexion à part : une file de copies à créer ne doit jamais faire croire que le serveur est en panne. */
  private readonly pulse: Sql;
  private lastPulse = 0;
  private readonly cfg: SandboxConfig;
  private chain: Promise<unknown> = Promise.resolve();
  readonly common: Sandbox;

  constructor(cfg: SandboxConfig) {
    for (const n of [cfg.template, cfg.common, cfg.prefix]) if (!NAME.test(n)) throw new Error(`Nom de base inattendu : ${n}`);
    if (!cfg.template.endsWith("_demo") || !cfg.common.endsWith("_demo")) throw new Error("Le modèle et la base commune finissent par _demo");
    this.cfg = cfg;
    this.admin = postgres(cfg.managerUrl, { max: 1, idle_timeout: 60, onnotice: () => {}, connection: { application_name: "loi-claire-demo-gestion" } });
    this.pulse = postgres(cfg.managerUrl, { max: 1, idle_timeout: 0, connect_timeout: 5, onnotice: () => {}, connection: { application_name: "loi-claire-demo-sante" } });
    this.common = { personal: false, databaseUrl: this.url(cfg.common), expiresAt: null, full: false, store: {} };
  }

  private url(db: string) { const u = new URL(this.cfg.appUrl); u.pathname = `/${db}`; return u.toString(); }
  private get owner() { return decodeURIComponent(new URL(this.cfg.appUrl).username); }

  /** Une seule création ou suppression à la fois : une rafale de visiteurs fait la queue au lieu de saturer le serveur. */
  private queue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  /** Au démarrage : efface les copies d'une vie précédente et refait la base commune, en lecture seule. */
  async start() {
    const old = await this.admin<{ datname: string }[]>`select datname from pg_database where starts_with(datname, ${this.cfg.prefix + "_"}) or datname = ${this.cfg.common}`;
    for (const { datname } of old) if (datname !== this.cfg.template) await this.drop(datname);
    await this.clone(this.cfg.common);
    await this.admin.unsafe(`alter database "${this.cfg.common}" set default_transaction_read_only = on`);
    await this.beat();
  }

  private async clone(name: string) { await this.admin.unsafe(`create database "${name}" template "${this.cfg.template}" owner "${this.owner}"`); }
  private async drop(name: string) {
    if (!NAME.test(name) || name === this.cfg.template) throw new Error("Suppression refusée");
    await this.admin.unsafe(`drop database if exists "${name}" with (force)`);
  }

  get size() { return this.slots.size; }

  /** Espace correspondant au cookie, ou null s'il est inconnu, mal formé ou terminé. */
  find(cookie: string | undefined, now = Date.now()): Sandbox | null {
    if (!cookie || !COOKIE_VALUE.test(cookie)) return null;
    const s = this.slots.get(cookie);
    if (!s || this.over(s, now)) return null;
    s.lastSeen = now;
    s.expiresAt = Math.min(now + this.cfg.idleMs, s.createdAt + this.cfg.maxAgeMs);
    return s;
  }

  private over(s: Slot, now: number) { return now - s.lastSeen > this.cfg.idleMs || now - s.createdAt > this.cfg.maxAgeMs; }

  async create(): Promise<{ id: string; sandbox: Sandbox }> {
    return this.queue(async () => {
      if (this.slots.size >= this.cfg.max && !(await this.makeRoom())) throw new DemoFull();
      const id = randomBytes(32).toString("base64url");
      const name = this.newName();
      await this.clone(name);
      const now = Date.now();
      const slot: Slot = { id, name, personal: true, databaseUrl: this.url(name), createdAt: now, lastSeen: now, active: 0, full: false,
        expiresAt: now + this.cfg.idleMs, store: {}, reset: () => this.reset(id) };
      this.slots.set(id, slot);
      return { id, sandbox: slot };
    });
  }

  /** Nom sans rapport avec le cookie : il peut apparaître dans un journal technique. */
  private newName() { return `${this.cfg.prefix}_${randomBytes(8).toString("hex")}_demo`; }

  /** Serveur plein : libère l'espace inactif depuis le plus longtemps, s'il l'est depuis dix minutes au moins. */
  private async makeRoom(): Promise<boolean> {
    const idle = [...this.slots.values()].filter((s) => s.active === 0 && Date.now() - s.lastSeen > 10 * 60_000).sort((a, b) => a.lastSeen - b.lastSeen)[0];
    if (!idle) return false;
    await this.remove(idle);
    return true;
  }

  private async remove(s: Slot) { this.slots.delete(s.id); await closeStore(s.store); await this.drop(s.name); }

  /** Remise à zéro : copie neuve d'abord, puis suppression de l'ancienne. Le visiteur garde le même cookie. */
  private async reset(id: string) {
    await this.queue(async () => {
      const s = this.slots.get(id);
      if (!s) return;
      const [oldName, oldStore] = [s.name, s.store];
      const name = this.newName();
      await this.clone(name);
      Object.assign(s, { name, databaseUrl: this.url(name), store: {}, full: false, createdAt: Date.now(), lastSeen: Date.now() });
      s.expiresAt = Date.now() + this.cfg.idleMs;
      await closeStore(oldStore);
      await this.drop(oldName);
    });
  }

  /**
   * Seuls les espaces utilisés le plus récemment gardent leurs connexions à PostgreSQL ouvertes : 30 visiteurs ne doivent pas
   * demander 90 connexions. Les autres gardent toutes leurs données ; leurs connexions se rouvrent à la page suivante.
   */
  private async cool() {
    const warm = [...this.slots.values()].filter((x) => Object.keys(x.store).length);
    const extra = warm.length - (this.cfg.warm ?? 6);
    if (extra <= 0) return;
    const rest = warm.filter((x) => x.active === 0).sort((a, b) => a.lastSeen - b.lastSeen).slice(0, extra);
    await Promise.all(rest.map((x) => { const old = x.store; x.store = {}; return closeStore(old); }));
  }

  /** Une demande en cours protège son espace contre le ménage. */
  async use<T>(s: Sandbox, fn: () => Promise<T>): Promise<T> {
    const slot = s as Slot;
    if (!s.personal) return fn();
    slot.active++;
    slot.lastSeen = Math.max(slot.lastSeen, Date.now());
    await this.cool();
    try { return await fn(); } finally { slot.active--; }
  }

  /** Ménage régulier : espaces terminés supprimés, espaces trop gros mis en lecture seule. */
  async sweep(now = Date.now()): Promise<number> {
    let n = 0;
    for (const s of [...this.slots.values()]) if (s.active === 0 && this.over(s, now)) { await this.queue(() => this.remove(s)); n++; }
    // Visiteur silencieux : ses données restent, mais les objets du site qui le concernaient sont rendus (refaits à son retour).
    for (const s of this.slots.values()) if (s.active === 0 && now - s.lastSeen > this.cfg.releaseMs && Object.keys(s.store).length) {
      const old = s.store;
      s.store = {};
      await closeStore(old);
    }
    if (this.slots.size) {
      const sizes = await this.admin<{ datname: string; bytes: string }[]>`select datname, pg_database_size(oid)::text as bytes from pg_database where starts_with(datname, ${this.cfg.prefix + "_"})`;
      for (const s of this.slots.values()) s.full = Number(sizes.find((x) => x.datname === s.name)?.bytes ?? 0) > this.cfg.maxBytes;
    }
    return n;
  }

  /** À appeler régulièrement en arrière-plan. */
  async beat(): Promise<void> { try { await this.pulse`select 1`; this.lastPulse = Date.now(); } catch { /* l'âge du dernier signe de vie suffit */ } }
  /** Réponse immédiate, sans attendre la base : vrai si elle a répondu depuis moins de `maxAge` ms. */
  healthy(now = Date.now(), maxAge = 45_000): boolean { return now - this.lastPulse < maxAge; }

  async stop() {
    await this.chain;
    for (const s of [...this.slots.values()]) await this.remove(s).catch(() => undefined);
    await closeStore(this.common.store);
    await Promise.all([this.admin.end({ timeout: 2 }), this.pulse.end({ timeout: 2 })]);
  }
}

/** Ferme les connexions ouvertes par le site pour cet espace (voir apps/web/src/lib/db.ts). */
async function closeStore(store: Record<string, unknown>) {
  const sql = store.__lcSql as { end?: (o: { timeout: number }) => Promise<void> } | undefined;
  await sql?.end?.({ timeout: 1 }).catch(() => undefined);
}
