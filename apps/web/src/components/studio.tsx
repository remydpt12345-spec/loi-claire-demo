import Link from "next/link";
import type { ReactNode } from "react";
import type { Status } from "@loi-claire/editorial";
import { juristMessages, networkMessages, workshopMessages, type Locale, type StudioMessages } from "@/i18n";
import { accountHref, studioHref } from "@/lib/routes";

/** Briques d'affichage de l'atelier (composants serveur, sans JavaScript côté navigateur). */

export type NavKey = "dashboard" | "sources" | "new" | "profile" | "files" | "professionals" | "assignments" | "pilot" | "lawgan" | "organisms" | "audit" | "revise" | "other";
export interface NavAccess { editorial: boolean; read: boolean; assign: boolean; lawgan?: boolean; organisms?: boolean; audit?: boolean }

export function StudioNav({ locale, s, current, access }: { locale: Locale; s: StudioMessages; current: NavKey; access?: NavAccess }) {
  const n = networkMessages(locale);
  const w = workshopMessages(locale);
  const a = access ?? { editorial: true, read: false, assign: false };
  const items: [NavKey, string, string, boolean][] = [
    ["dashboard", studioHref(locale), s.nav.dashboard, a.editorial],
    ["files", studioHref(locale, "dossiers"), n.nav.files, a.editorial],
    ["revise", studioHref(locale, "a-revoir"), juristMessages(locale).nav.toReview, a.editorial],
    ["sources", studioHref(locale, "sources"), s.nav.sources, a.editorial],
    ["organisms", studioHref(locale, "organismes"), w.nav.organisms, a.organisms === true],
    ["new", studioHref(locale, "nouvelle"), s.nav.newContent, a.editorial],
    ["pilot", studioHref(locale, "pilotage"), n.nav.pilot, a.editorial],
    ["assignments", studioHref(locale, "affectations"), n.nav.assignments, a.assign],
    ["professionals", studioHref(locale, "professionnels"), n.nav.professionals, a.read],
    ["lawgan", studioHref(locale, "lawgan"), "Lawgan", a.lawgan === true],
    ["audit", studioHref(locale, "journal"), w.nav.audit, a.audit === true],
    ["profile", studioHref(locale, "mon-profil"), n.nav.profile, true],
  ];
  return (
    <nav className="studio-nav" aria-label={s.nav.label}>
      <ul>
        {items.filter((i) => i[3]).map(([k, h, l]) => (
          <li key={k}><Link href={h} aria-current={current === k ? "page" : undefined}>{l}</Link></li>
        ))}
      </ul>
    </nav>
  );
}

export function StatusBadge({ status, s, imported }: { status: Status; s: StudioMessages; imported?: boolean }) {
  const text = imported && status === "to_revalidate" ? s.importedStatus : s.status[status];
  return <span className={`st st-${status}`}>{text}</span>;
}

/** Retour d'une action (?ok=1 ou ?erreur=…) annoncé aux lecteurs d'écran. */
export function Flash({ s, search }: { s: StudioMessages; search: Record<string, string | string[] | undefined> }) {
  const err = typeof search.erreur === "string" ? search.erreur : null;
  if (err) return <div className="alert alert-error" role="alert">{s.error} <span lang="fr">{err}</span></div>;
  if (search.ok) return <div className="alert alert-ok save-flash" role="status">{s.done}</div>;
  return null;
}

/** Champs cachés communs à tous les formulaires d'action (langue et page de retour). */
export function Back({ locale, path }: { locale: Locale; path: string }) {
  return (<><input type="hidden" name="locale" value={locale} /><input type="hidden" name="back" value={path} /></>);
}

export function Guard({ s, state, locale, mfaLabel }: { s: StudioMessages; state: "ok" | "mfa" | "forbidden"; locale: Locale; mfaLabel: string }): ReactNode {
  if (state === "ok") return null;
  return (
    <>
      <h1>{s.title}</h1>
      <div className="alert alert-error" role="alert">
        {state === "mfa" ? <>{s.mfaFirst} <Link href={accountHref(locale, "mfa")}>{mfaLabel}</Link></> : s.forbidden}
      </div>
    </>
  );
}

export const day = (iso: string | null, locale: Locale) =>
  iso ? new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale === "nl" ? "nl-BE" : "fr-BE", { dateStyle: "medium" }).format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso)) : "—";

export const dateTime = (iso: string | null, locale: Locale) =>
  iso ? new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale === "nl" ? "nl-BE" : "fr-BE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Brussels" }).format(new Date(iso)) : "—";
