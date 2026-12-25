import Link from "next/link";
import type { Locale, Messages, SiteMessages } from "@/i18n";
import { href } from "@/lib/routes";
import { LogoMark } from "./logo";
import { LangLinks } from "./nav-links";

/** Pied de page : toutes les rubriques (aussi la navigation de secours sans JavaScript), informations légales, langues. */
export function SiteFooter({ locale, t, ui }: { locale: Locale; t: SiteMessages; ui: Messages }) {
  const col = (title: string, links: [Parameters<typeof href>[1], string][]) => (
    <div className="footer-col">
      <h2 className="footer-title">{title}</h2>
      <ul>{links.map(([k, label]) => <li key={k}><Link href={href(locale, k)}>{label}</Link></li>)}</ul>
    </div>
  );
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <p className="footer-logo"><LogoMark size={32} /> <span>{t.brand.name}</span></p>
          <p className="footer-tagline">{t.brand.tagline}</p>
          <p className="footer-disclaimer">{t.footer.disclaimer}</p>
        </div>
        <nav aria-label={t.footer.label} className="footer-nav">
          {col(t.footer.explore, [["rights", t.nav.rights], ["library", t.nav.library], ["lawgan", t.nav.lawgan], ["documents", t.nav.documents], ["professionals", t.nav.professionals]])}
          {col(t.footer.about, [["about", t.nav.about], ["method", t.method.title], ["faq", t.faq.title], ["contact", t.contact.title]])}
          {col(t.footer.legal, [["legalNotice", t.legalNotice.title], ["terms", ui.legal.termsTitle], ["privacy", ui.legal.privacyTitle]])}
        </nav>
      </div>
      <div className="container footer-bottom">
        <p>{t.footer.preview}</p>
        <LangLinks locale={locale} label={t.footer.languages} compact={false} />
      </div>
    </footer>
  );
}
