import type { MetadataRoute } from "next";
import { listPublicPaths } from "@loi-claire/db/library";
import { LOCALES, isLocale } from "@/i18n";
import { db } from "@/lib/db";
import { href, libraryEntryHref, PUBLIC_ROUTES } from "@/lib/routes";
import { privateBeta } from "@/lib/gate";
import { isOnlineDemo } from "@/lib/public-demo";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** Plan du site : uniquement les pages réellement publiques et les fiches publiées (vue publique), dans chaque langue. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (privateBeta() || isOnlineDemo()) return []; // démonstration publique ou bêta privée : aucune adresse annoncée
  const base = siteUrl();
  const pages = PUBLIC_ROUTES.flatMap((key) =>
    LOCALES.map((l) => ({
      url: base + href(l, key),
      alternates: { languages: Object.fromEntries(LOCALES.map((x) => [x, base + href(x, key)])) },
    })));
  const entries = (await listPublicPaths(db()))
    .filter((p) => isLocale(p.lang))
    .map((p) => ({ url: base + libraryEntryHref(p.lang as (typeof LOCALES)[number], p.countryIso2, p.slug), lastModified: p.publishedAt }));
  return [...pages, ...entries];
}
