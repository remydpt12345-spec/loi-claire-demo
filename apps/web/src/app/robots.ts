import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";
import { indexingEnabled, siteUrl } from "@/lib/seo";
import { ROUTES } from "@/lib/routes";

/**
 * robots.txt. Tant que l'indexation n'est pas activée en production : tout est interdit.
 * Ensuite : API, comptes, administration et pages de connexion restent toujours exclus.
 */
export default function robots(): MetadataRoute.Robots {
  if (!indexingEnabled()) return { rules: { userAgent: "*", disallow: "/" } };
  const priv = (["account", "admin", "studio", "signIn", "signUp", "verify", "forgot", "reset"] as const).flatMap((k) =>
    (["fr", "nl", "en"] as const).map((l) => `/${l}/${ROUTES[k][l]}`));
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", ...new Set(priv)] }, sitemap: `${siteUrl()}/sitemap.xml` };
}
