import { toInternal } from "./routes";

/**
 * Bêta privée : ce que chacun peut ouvrir. Tout ce qui n'est pas listé ici est réservé aux personnes admises ;
 * une page ajoutée plus tard est donc fermée par défaut.
 */
export type Need = "open" | "signed_in" | "member";

const OPEN_PAGES = new Set(["connexion", "inscription", "verifier-email", "mot-de-passe-oublie", "reinitialiser", "conditions", "confidentialite", "mentions-legales", "acces-reserve"]);

export function needFor(pathname: string): Need {
  if (pathname === "/api/health" || pathname === "/api/health/taches" || /^\/api\/auth\/[a-z0-9/-]+$/.test(pathname)) return "open";
  // Une personne dont l'accès a pris fin garde la main sur son compte : consulter, exporter, supprimer ses données.
  if (/^\/api\/compte(\/[a-z0-9-]+)*$/.test(pathname)) return "signed_in";
  const parts = (toInternal(pathname) ?? pathname).split("/");
  if (!["fr", "nl", "en"].includes(parts[1] ?? "")) return "member";
  if (parts.length === 3 && OPEN_PAGES.has(parts[2]!)) return "open";
  if (parts[2] === "compte") return "signed_in";
  return "member";
}
