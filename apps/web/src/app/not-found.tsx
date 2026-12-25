import Link from "next/link";
import { headers } from "next/headers";
import { isLocale, siteMessages } from "@/i18n";
import { LogoMark } from "@/components/site/logo";
import { href } from "@/lib/routes";

export const metadata = { robots: { index: false, follow: false } };

/** Page introuvable, dans la langue de l'adresse demandée (déduite du chemin par le proxy). */
export default async function NotFound() {
  const h = (await headers()).get("x-lc-locale");
  const locale = isLocale(h) ? h : "fr";
  const t = siteMessages(locale);
  return (
    <main id="contenu" className="error-page" tabIndex={-1}>
      <p className="error-brand"><Link href={href(locale, "home")} aria-label={t.brand.home}><LogoMark /></Link></p>
      <p className="eyebrow">404</p>
      <h1>{t.errors.notFoundTitle}</h1>
      <p className="lead">{t.errors.notFound}</p>
      <p className="error-actions">
        <Link href={href(locale, "home")} className="btn btn-primary">{t.errors.home}</Link>
        <Link href={href(locale, "library")} className="text-link">{t.nav.library}</Link>
      </p>
    </main>
  );
}
