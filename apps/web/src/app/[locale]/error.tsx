"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { isLocale, siteMessages } from "@/i18n";
import { href } from "@/lib/routes";

/** Erreur inattendue : message traduit, aucun détail technique affiché (le détail reste dans les journaux du serveur). */
export default function LocaleError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const p = useParams<{ locale: string }>();
  const locale = isLocale(p?.locale) ? p.locale : "fr";
  const t = siteMessages(locale);
  return (
    <div className="container reading error-inline" role="alert">
      <h1>{t.errors.errorTitle}</h1>
      <p className="lead">{t.errors.error}</p>
      <p className="error-actions">
        <button type="button" className="btn btn-primary" onClick={reset}>{t.errors.retry}</button>
        <Link href={href(locale, "home")} className="text-link">{t.errors.home}</Link>
      </p>
    </div>
  );
}
