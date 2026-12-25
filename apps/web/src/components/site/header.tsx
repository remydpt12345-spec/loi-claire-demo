import Link from "next/link";
import { studioMessages, type Locale, type Messages, type SiteMessages } from "@/i18n";
import type { Current } from "@/lib/auth";
import { isPublicDemo } from "@/lib/public-demo";
import { accountHref, href, studioHref } from "@/lib/routes";
import type { Territory } from "@/lib/territory";
import { LogoMark } from "./logo";
import { MobileMenu } from "./mobile-menu";
import { LangLinks, NavLinks, type NavItem } from "./nav-links";
import { TerritoryPicker } from "./territory-picker";

/** `lawganOpen` : Lawgan réellement ouvert sur ce serveur (décidé côté serveur) ; sinon il reste annoncé « bientôt ». */
export function navItems(t: SiteMessages, lawganOpen = false): NavItem[] {
  return [
    { key: "home", label: t.nav.home },
    { key: "rights", label: t.nav.rights },
    { key: "library", label: t.nav.library },
    lawganOpen ? { key: "lawgan", label: t.nav.lawgan } : { key: "lawgan", label: t.nav.lawgan, soon: t.nav.soon },
    { key: "documents", label: t.nav.documents, soon: t.nav.soon },
    { key: "professionals", label: t.nav.professionals, soon: t.nav.soon },
    { key: "about", label: t.nav.about },
  ];
}

export function SiteHeader(props: { locale: Locale; t: SiteMessages; ui: Messages; me: Current | null; territories: Territory[]; territory: Territory | null; lawganOpen?: boolean; outside?: boolean }) {
  const { locale, t, ui, me } = props;
  const isAdmin = me?.principal.grants.some((g) => g.permissions.has("admin.access")) ?? false;
  const isEditor = me?.principal.grants.some((g) => g.permissions.has("content.read_unpublished")) ?? false;
  return (
    <header className="site-header">
      <div className="masthead">
        <Link href={href(locale, "home")} className="brand">
          <LogoMark />
          <span className="brand-text">
            <span className="brand-name">{t.brand.name}</span>
            <span className="brand-tagline">{t.brand.tagline}</span>
          </span>
        </Link>
        <MobileMenu openLabel={t.nav.menu} closeLabel={t.nav.close}>
          {props.outside ? null : <NavLinks locale={locale} items={navItems(t, props.lawganOpen)} label={t.nav.label} />}
          <div className="tools">
            {props.outside ? null : <TerritoryPicker locale={locale} t={t} list={props.territories} current={props.territory} readOnly={isPublicDemo()} />}
            <LangLinks locale={locale} label={ui.nav.language} />
            {isPublicDemo() ? null : <ul className="account-links">
              {me ? (
                <>
                  <li><Link href={accountHref(locale)}>{ui.nav.account}</Link></li>
                  {isEditor ? <li><Link href={studioHref(locale)}>{studioMessages(locale).nav.label}</Link></li> : null}
                  {isAdmin ? <li><Link href={href(locale, "admin")}>{ui.nav.admin}</Link></li> : null}
                </>
              ) : (
                <>
                  <li><Link href={href(locale, "signIn")}>{ui.nav.signIn}</Link></li>
                  <li><Link href={href(locale, "signUp")} className="btn btn-primary btn-sm">{ui.nav.signUp}</Link></li>
                </>
              )}
            </ul>}
          </div>
        </MobileMenu>
      </div>
    </header>
  );
}
