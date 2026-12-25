import Link from "next/link";
import { listCategories } from "@loi-claire/db/library";
import { isPublicDemo } from "@/lib/public-demo";
import { demoMessages, messages, siteMessages } from "@/i18n";
import { Section, StatusTag } from "@/components/site/blocks";
import { db } from "@/lib/db";
import { count } from "@/lib/format";
import { pageSetup } from "@/lib/page";
import { href } from "@/lib/routes";
import { lawganDemo, lawganOpen } from "@/lib/lawgan";
import { isInteractiveDemo } from "@/lib/scope";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("home", (t) => ({ title: t.home.title, description: t.home.metaDescription }));

export default async function Home({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  // Lawgan réellement ouvert en mode démonstration (jamais en production) : l'accueil ne le dit plus « en préparation ».
  const demoOpen = (await lawganOpen()) && lawganDemo();
  const ui = messages(locale);
  const demo = isPublicDemo() ? demoMessages(locale) : null;
  const cta = demo ? { title: demo.ctaTitle, text: demo.ctaText, main: [demo.ctaLibrary, href(locale, "library")], second: [demo.ctaLawgan, href(locale, "lawgan")] }
    : { title: t.home.ctaTitle, text: t.home.ctaText, main: [t.home.ctaButton, href(locale, isInteractiveDemo() ? "demo" : "signUp")], second: [t.home.ctaSecondary, href(locale, isInteractiveDemo() ? "lawgan" : "signIn")] };
  const sp = await searchParams;
  const categories = await listCategories(db(), locale);
  const total = categories.reduce((n, c) => n + c.publishedCount, 0);
  const libraryHref = href(locale, "library");

  return (
    <>
      {sp.compte === "supprime" ? <div className="container"><div className="alert alert-ok" role="status">{ui.data.deleted}</div></div> : null}

      <section className="hero" aria-labelledby="hero-titre">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">{t.home.eyebrow}</p>
            <h1 id="hero-titre" className="hero-title">{t.home.title}</h1>
            <p className="lead">{t.home.lead}</p>
            {isInteractiveDemo() ? <p><Link href={href(locale, "demo")} className="btn btn-primary">{t.home.ctaButton}</Link></p> : null}
            <form className="ask" action={libraryHref} method="get" role="search">
              <label htmlFor="question" className="ask-label">{t.home.searchLabel}</label>
              <div className="ask-row">
                <input id="question" name="q" type="search" placeholder={t.home.searchPlaceholder} aria-describedby="question-aide" maxLength={200} autoComplete="off" />
                <button type="submit" className="btn btn-primary">{t.home.searchButton}</button>
              </div>
              <p id="question-aide" className="ask-hint">{demoOpen ? t.home.searchHintDemo : t.home.searchHint}</p>
            </form>
          </div>
          <figure className="hero-demo" aria-labelledby="exemple-titre">
            <figcaption id="exemple-titre" className="hero-demo-label">{t.home.exampleLabel}</figcaption>
            <p className="bubble bubble-user">{t.home.exampleQuestion}</p>
            <p className="bubble bubble-lawgan"><span className="bubble-who">Lawgan</span>{t.home.exampleAsk}</p>
            <div className="hero-demo-answer">
              <p className="sheet-title">{t.home.exampleAnswerTitle}</p>
              <ol className="sheet-list">
                {t.home.exampleParts.map((item) => <li key={item}>{item}</li>)}
              </ol>
              <p className="hero-demo-note">{t.home.exampleNote}</p>
            </div>
          </figure>
        </div>
      </section>

      <Section id="probleme" title={t.home.problemTitle} lead={t.home.problemLead} tone="white">
        <ul className="problems">
          {t.home.problems.map((p) => (
            <li key={p.title} className="problem">
              <h3 className="problem-title">{p.title}</h3>
              <p>{p.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="fonctionnement" title={t.home.howTitle}>
        <ol className="steps">
          {t.home.how.map((s, i) => (
            <li key={s.title} className="step">
              <span className="step-no" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="step-title">{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="domaines" title={t.home.categoriesTitle} lead={t.home.categoriesLead} tone="white">
        <ul className="topics">
          {categories.map((c) => (
            <li key={c.slug}>
              <Link href={`${libraryHref}?categorie=${c.slug}`} className="topic">
                <span className="topic-name">{c.names[locale] ?? c.names.fr}</span>
                <span className="topic-count">{c.publishedCount > 0 ? count(t.rights.count, c.publishedCount) : t.rights.countZero}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <section className="section split" aria-labelledby="bibliotheque-titre">
        <div className="container split-grid">
          <div>
            <h2 id="bibliotheque-titre" className="section-title">{t.home.libraryTitle}</h2>
            <p>{t.home.libraryText}</p>
            <p className="library-count">{total > 0 ? count(t.home.libraryCount, total) : t.home.libraryCountZero}</p>
            <Link href={libraryHref} className="btn btn-secondary">{t.home.libraryCta}</Link>
          </div>
          <div className="lawgan-panel">
            <p className="lawgan-mark" aria-hidden="true">Lawgan</p>
            <h2 id="lawgan-titre" className="section-title">{t.home.lawganTitle}</h2>
            <p>{t.home.lawganText}</p>
            <p>{demoOpen ? <StatusTag kind="provisional">{t.home.lawganStatusDemo}</StatusTag> : <StatusTag kind="preparing">{t.home.lawganStatus}</StatusTag>}</p>
            <Link href={href(locale, "lawgan")} className="text-link">{t.home.lawganCta} <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </section>

      <Section id="fiabilite" title={t.home.trustTitle} tone="white">
        <dl className="principles">
          {t.home.trust.map((p) => (
            <div key={p.title} className="principle">
              <dt>{p.title}</dt>
              <dd>{p.text}</dd>
            </div>
          ))}
        </dl>
        <p><Link href={href(locale, "method")} className="text-link">{t.home.trustCta} <span aria-hidden="true">→</span></Link></p>
      </Section>

      <Section id="limites" title={t.home.limitsTitle} lead={t.home.limitsLead}>
        <ul className="limits">{t.home.limits.map((l) => <li key={l}>{l}</li>)}</ul>
      </Section>

      <Section id="services" title={t.home.servicesTitle} tone="white">
        <div className={demoOpen ? "services services-3" : "services"}>
          <div>
            <h3 className="services-head"><StatusTag kind="available">{t.home.available}</StatusTag></h3>
            <ul className="check-list">{t.home.servicesAvailable.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
          {demoOpen ? (
            <div>
              <h3 className="services-head"><StatusTag kind="provisional">{t.home.demoColumn}</StatusTag></h3>
              <ul className="dash-list">{t.home.servicesDemo.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          ) : null}
          <div>
            <h3 className="services-head"><StatusTag kind="preparing">{t.home.preparing}</StatusTag></h3>
            <ul className="dash-list">{(demoOpen ? t.home.servicesPreparingDemo : t.home.servicesPreparing).map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        </div>
      </Section>

      <section className="section tone-ink cta" aria-labelledby="cta-titre">
        <div className="container cta-grid">
          <div>
            <h2 id="cta-titre" className="section-title">{cta.title}</h2>
            <p>{cta.text}</p>
          </div>
          <div className="cta-actions">
            <Link href={cta.main[1]!} className="btn btn-light">{cta.main[0]}</Link>
            <Link href={cta.second[1]!} className="text-link on-dark">{cta.second[0]}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
