import Link from "next/link";
import { headers } from "next/headers";
import { isLocale, siteMessages } from "@/i18n";
import { href } from "@/lib/routes";

/** Introuvable à l'intérieur du site (fiche non publiée, retirée, ou adresse inconnue) : en-tête et pied de page conservés. */
export default async function LocaleNotFound() {
  const h = (await headers()).get("x-lc-locale");
  const locale = isLocale(h) ? h : "fr";
  const path = (await headers()).get("x-lc-path") ?? "";
  const t = siteMessages(locale);
  const isEntry = /^\/(fr\/bibliotheque|nl\/bibliotheek|en\/library)\/[a-z]{2}\//.test(path);
  return (
    <div className="container reading error-inline">
      <p className="eyebrow">404</p>
      <h1>{t.errors.notFoundTitle}</h1>
      <p className="lead">{isEntry ? t.errors.entryNotFound : t.errors.notFound}</p>
      <p className="error-actions">
        <Link href={href(locale, "home")} className="btn btn-primary">{t.errors.home}</Link>
        <Link href={href(locale, "library")} className="text-link">{t.nav.library}</Link>
      </p>
    </div>
  );
}
