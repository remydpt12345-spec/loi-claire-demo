"use client";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { LOCALES, type Locale } from "@/i18n";
import { href, ROUTES, switchLocale, toInternal, type RouteKey } from "@/lib/routes";

/** Rubrique de la page affichée, que l'adresse soit traduite ou interne. */
function sectionOf(pathname: string): RouteKey | null {
  const seg = (toInternal(pathname) ?? pathname).split("/")[2] ?? "";
  return (Object.keys(ROUTES) as RouteKey[]).find((k) => ROUTES[k].fr === seg) ?? null;
}

export interface NavItem { key: RouteKey; label: string; soon?: string }

/** Navigation principale : la rubrique courante est signalée (aria-current), y compris après une navigation côté client. */
export function NavLinks({ locale, items, label }: { locale: Locale; items: NavItem[]; label: string }) {
  const current = sectionOf(usePathname() ?? `/${locale}`);
  const nav = useRef<HTMLElement>(null);
  // Filet glissant sous la rubrique active (grand écran). Amélioration progressive : sans JavaScript, chaque lien actif
  // garde son propre soulignement. Position posée par script après chargement (propriétés CSS, jamais d'attribut style
  // rendu par le serveur : la CSP reste intacte). Seuls transform et opacity sont animés.
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const place = () => {
      const a = el.querySelector<HTMLElement>('a[aria-current="page"]');
      const wide = window.matchMedia("(min-width: 64rem)").matches;
      if (!a || !wide) { el.classList.remove("has-indicator"); return; }
      const box = el.getBoundingClientRect(), r = a.getBoundingClientRect();
      el.style.setProperty("--nav-x", `${r.left - box.left}px`);
      el.style.setProperty("--nav-w", `${r.width}`);
      el.classList.add("has-indicator");
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [current]);
  return (
    <nav aria-label={label} className="primary-nav" ref={nav}>
      <span className="nav-indicator" aria-hidden="true" />
      <ul>
        {items.map((it) => (
          <li key={it.key} className={it.key === "lawgan" ? "is-lawgan" : undefined}>
            <Link href={href(locale, it.key)} aria-current={(current ?? "home") === it.key ? "page" : undefined}>
              {it.label}
              {it.soon ? <span className="nav-soon">{it.soon}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const NAMES: Record<Locale, string> = { fr: "Français", nl: "Nederlands", en: "English" };
const SHORT: Record<Locale, string> = { fr: "FR", nl: "NL", en: "EN" };

/** Sélecteur de langue : même page, autre langue (l'interface change ; le droit applicable dépend du territoire). */
export function LangLinks({ locale, label, compact = true }: { locale: Locale; label: string; compact?: boolean }) {
  const path = usePathname() ?? `/${locale}`;
  return (
    <nav aria-label={label} className="lang">
      <ul>
        {LOCALES.map((l) => (
          <li key={l}>
            <Link href={switchLocale(path, l)} lang={l} hrefLang={l} aria-current={l === locale ? "true" : undefined}>
              {compact ? <>{SHORT[l]}<span className="visually-hidden"> — {NAMES[l]}</span></> : NAMES[l]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Champ caché « retour » du sélecteur de territoire (adresse affichée, sans paramètres). */
export function ReturnPath() {
  const path = usePathname() ?? "/fr";
  return <input type="hidden" name="retour" value={path} />;
}
