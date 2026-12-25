import { ROUTES, toInternal, type RouteKey } from "./routes";

/**
 * Démonstration publique : liste FERMÉE de ce qui s'ouvre. Tout le reste répond « introuvable », y compris une page ajoutée
 * plus tard. Aucune demande d'écriture n'est acceptée, sur aucune adresse. Trois barrières se complètent : ce filtre,
 * l'absence de session (lib/auth.ts) et le rôle de base en lecture seule (vérifié au démarrage).
 */
export const DEMO_PAGES: RouteKey[] = ["home", "rights", "library", "lawgan", "documents", "professionals", "about", "method", "contact", "faq", "terms", "privacy", "legalNotice"];
const OPEN = new Set<string>(DEMO_PAGES.map((k) => ROUTES[k].fr));
const OPEN_API = new Set(["/api/health", "/api/recherche"]);

export type DemoDecision = "enter" | "not_found" | "read_only";

export function demoDecision(method: string, pathname: string): DemoDecision {
  if (method !== "GET" && method !== "HEAD") return "read_only";
  if (pathname === "/" || OPEN_API.has(pathname)) return "enter";
  if (!/^\/(fr|nl|en)(\/[a-z0-9-]+)*$/.test(pathname)) return "not_found";
  const parts = (toInternal(pathname) ?? pathname).split("/");
  // La page « fermée » s'ouvre directement (elle répond toujours « introuvable ») : la rediriger vers elle-même bouclerait.
  if (parts.length === 3 && parts[2] === "page-fermee") return "enter";
  if (parts.length <= 3) return OPEN.has(parts[2] ?? "") ? "enter" : "not_found";
  return parts[2] === ROUTES.library.fr && parts.length === 5 && /^[a-z]{2}$/.test(parts[3]!) ? "enter" : "not_found";
}

/** Lu à l'exécution, côté serveur seulement (absent du navigateur). Démonstration de CONSULTATION : lecture seule. */
export const isPublicDemo = () => process.env.APP_ENV === "public_demo";
/** L'une des deux démonstrations en ligne : le contenu est fictif et doit toujours être présenté comme tel. */
export const isOnlineDemo = () => isPublicDemo() || process.env.APP_ENV === "interactive_demo";
