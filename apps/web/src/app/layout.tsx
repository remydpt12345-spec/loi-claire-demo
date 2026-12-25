import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { env } from "@loi-claire/config/env";
import { isOnlineDemo } from "@/lib/public-demo";
import { demoMessages, isLocale, messages, siteMessages } from "@/i18n";
import "./globals.css";

/** Par défaut, rien n'est indexé : seules les pages publiques l'autorisent, et seulement si SITE_INDEXING est activé en production. */
export async function generateMetadata(): Promise<Metadata> {
  const h = (await headers()).get("x-lc-locale");
  const locale = isLocale(h) ? h : "fr";
  const t = siteMessages(locale);
  const name = isOnlineDemo() ? demoMessages(locale).titleSuffix : "Loi Claire";
  return {
    metadataBase: new URL(env().PUBLIC_SITE_URL),
    title: { default: `${name} — ${t.brand.tagline}`, template: `%s · ${name}` },
    description: t.home.metaDescription,
    applicationName: "Loi Claire",
    robots: { index: false, follow: false },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = { themeColor: "#101D32", colorScheme: "light" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const h = (await headers()).get("x-lc-locale");
  const locale = isLocale(h) ? h : "fr";
  return (
    <html lang={locale}>
      <body>
        <a className="skip-link" href="#contenu">{messages(locale).meta.skip}</a>
        {children}
      </body>
    </html>
  );
}
