import "server-only";
import type { Metadata } from "next";
import { env } from "@loi-claire/config/env";
import { demoMessages, isLocale, LOCALES, messages, siteMessages, type Locale, type Messages, type SiteMessages } from "@/i18n";
import { isOnlineDemo } from "./public-demo";
import { href, type RouteKey } from "./routes";

/** Indexation autorisée ? Seulement en production et sur décision explicite (SITE_INDEXING=true). */
export function indexingEnabled(): boolean {
  return env().SITE_INDEXING;
}

export function siteUrl(): string {
  return env().PUBLIC_SITE_URL.replace(/\/$/, "");
}

/** Alternatives de langue (hreflang) pour une page publique, `x-default` vers la version française de référence. */
export function alternates(locale: Locale, pathFor: (l: Locale) => string, available: readonly Locale[] = LOCALES): Metadata["alternates"] {
  const languages: Record<string, string> = {};
  for (const l of available) languages[l] = pathFor(l);
  if (available.includes("fr")) languages["x-default"] = pathFor("fr");
  return { canonical: pathFor(locale), languages };
}

/**
 * Métadonnées d'une page publique : titre et description traduits, adresse canonique, alternatives hreflang.
 * Aucune donnée personnelle ni contenu interne. Indexable uniquement si l'indexation est activée en production.
 */
export function publicMeta(key: RouteKey, pick: (t: SiteMessages, ui: Messages) => { title: string; description: string }) {
  return async ({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> => {
    const { locale: raw } = await params;
    const locale: Locale = isLocale(raw) ? raw : "fr";
    const { title, description } = pick(siteMessages(locale), messages(locale));
    const index = indexingEnabled();
    const siteName = isOnlineDemo() ? demoMessages(locale).titleSuffix : "Loi Claire";
    return {
      title: key === "home" ? { absolute: `${siteName} — ${siteMessages(locale).brand.tagline}` } : title,
      description,
      alternates: alternates(locale, (l) => href(l, key)),
      robots: { index, follow: index },
      openGraph: { title, description, siteName, locale, type: "website", url: href(locale, key) },
    };
  };
}
