import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { isLocale, messages, opsMessages, siteMessages } from "@/i18n";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { DemoBanner } from "@/components/site/demo-banner";
import { env } from "@loi-claire/config/env";
import { current } from "@/lib/auth";
import { isMember, privateBeta } from "@/lib/gate";
import { lawganOpen } from "@/lib/lawgan";
import { currentTerritory, territories } from "@/lib/territory";

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [me, list] = await Promise.all([current(), territories()]);
  const territory = await currentTerritory(list);
  const t = siteMessages(locale);
  const ui = messages(locale);
  // Bêta privée : une personne non admise ne voit pas le menu du site, dont les pages lui sont fermées.
  const outside = privateBeta() && !(me && (await isMember(me.user.id)));
  return (
    <>
      {env().DEMO_PREVIEW ? <DemoBanner locale={locale} me={me} /> : null}
      {privateBeta() ? <p className="demo-banner" role="note" data-testid="bandeau-beta">{opsMessages(locale).banner}</p> : null}
      <SiteHeader outside={outside} locale={locale} t={t} ui={ui} me={me} territories={list} territory={territory} lawganOpen={(await lawganOpen())} />
      <main id="contenu" className="site-main" tabIndex={-1}>{children}</main>
      <SiteFooter locale={locale} t={t} ui={ui} />
    </>
  );
}
