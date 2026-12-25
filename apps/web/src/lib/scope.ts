import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Où vivent les objets « uniques » du site (connexion à la base, authentification, Lawgan, index de recherche).
 * Service réel : un seul jeu pour tout le processus. Démonstration interactive : un jeu PAR VISITEUR, posé par son serveur
 * (apps/demo-interactive) autour de chaque demande ; deux visiteurs ne partagent donc ni base, ni session, ni index.
 * Hors démonstration interactive, le contexte n'est jamais lu.
 */
export interface DemoSandbox {
  /** Espace personnel créé ; faux = base commune, en lecture seule. */
  personal: boolean;
  /** Base de ce visiteur (la commune, ou sa copie). */
  databaseUrl: string;
  /** Fin prévue si le visiteur n'agit plus (millisecondes). */
  expiresAt: number | null;
  /** Efface l'espace et en refait un neuf. */
  reset?: () => Promise<void>;
  /** Objets du site propres à ce visiteur. */
  store: Record<string, unknown>;
}

const KEY = Symbol.for("loi-claire.demo.sandbox");
type Holder = { [KEY]?: AsyncLocalStorage<DemoSandbox> };

/** Stockage partagé entre le serveur de démonstration et le site (même processus, modules différents). */
export function sandboxStorage(): AsyncLocalStorage<DemoSandbox> {
  return ((globalThis as Holder)[KEY] ??= new AsyncLocalStorage<DemoSandbox>());
}

export const isInteractiveDemo = () => process.env.APP_ENV === "interactive_demo";

export function sandbox(): DemoSandbox | null {
  return isInteractiveDemo() ? sandboxStorage().getStore() ?? null : null;
}

/** En démonstration interactive, une demande sans contexte est une erreur : jamais de repli sur une base partagée. */
export function scope<T extends object>(): T {
  if (!isInteractiveDemo()) return globalThis as unknown as T;
  const s = sandbox();
  if (!s) throw new Error("Démonstration interactive : demande sans espace visiteur (démarrer par apps/demo-interactive)");
  return s.store as T;
}
