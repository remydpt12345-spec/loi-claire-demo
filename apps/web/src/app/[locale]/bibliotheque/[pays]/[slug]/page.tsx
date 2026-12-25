import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { env } from "@loi-claire/config/env";
import { getLibraryEntry, listCategories, listJurisdictions } from "@loi-claire/db/library";
import { isOnlineDemo } from "@/lib/public-demo";
import { demoMessages, isLocale, siteMessages, type Locale } from "@/i18n";
import { StatusTag } from "@/components/site/blocks";
import { db } from "@/lib/db";
import { LANGUAGE_NAMES, longDate } from "@/lib/format";
import { pageSetup } from "@/lib/page";
import { href, libraryEntryHref } from "@/lib/routes";
import { alternates, indexingEnabled } from "@/lib/seo";

type Params = Promise<{ locale: string; pays: string; slug: string }>;

/** Ordre de lecture des sections d'une fiche ; une section inconnue n'est jamais affichée avec sa clé technique. */
const ORDER = ["summary", "situation", "rule", "conditions", "exceptions", "rights_obligations", "procedure", "deadlines", "documents_needed", "competent_bodies", "regional_variants"] as const;

const valid = (pays: string, slug: string) => /^[a-z]{2}$/.test(pays) && /^[a-z0-9-]{1,120}$/.test(slug);
const load = cache(async (pays: string, slug: string, lang: Locale) => (valid(pays, slug) ? getLibraryEntry(db(), pays, slug, lang) : null));

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, pays, slug } = await params;
  if (!isLocale(locale)) return {};
  const e = await load(pays, slug, locale);
  if (!e) return { title: siteMessages(locale).errors.notFoundTitle, robots: { index: false, follow: false } };
  const langs = [locale, ...e.otherLanguages.filter(isLocale)] as Locale[];
  const index = indexingEnabled();
  return {
    title: e.title,
    description: e.summary.slice(0, 300),
    alternates: alternates(locale, (l) => libraryEntryHref(l, e.countryIso2, e.slug), langs),
    robots: { index, follow: index },
    openGraph: { title: e.title, description: e.summary.slice(0, 300), type: "article", locale, siteName: "Loi Claire" },
  };
}

const paragraphs = (text: string) => text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export default async function EntryPage({ params }: { params: Params }) {
  const { locale } = await pageSetup(params);
  const { pays, slug } = await params;
  const e = await load(pays, slug, locale);
  if (!e) notFound();
  const t = siteMessages(locale);
  const sql = db();
  const [categories, jurisdictions] = await Promise.all([listCategories(sql, locale), listJurisdictions(sql, e.countryIso2)]);
  const catName = categories.find((c) => c.slug === e.category)?.names[locale] ?? e.category;
  const jurName = (code: string) => jurisdictions.find((j) => j.code === code)?.names[locale] ?? code;
  // La section E « Droits et obligations » est stockée à part ; elle prend sa place après « Exceptions ».
  const texts: Record<string, string> = { ...e.sections, rights_obligations: e.rightsObligations };
  const sections = ORDER.filter((k) => typeof texts[k] === "string" && texts[k]!.trim());
  const lib = href(locale, "library");

  return (
    <article className="entry">
      <header className="entry-head">
        <div className="container reading">
          <nav aria-label={t.entry.breadcrumb} className="breadcrumb">
            <ol>
              <li><Link href={lib}>{t.nav.library}</Link></li>
              <li><Link href={`${lib}?categorie=${e.category}`}>{catName}</Link></li>
              <li aria-current="page">{e.title}</li>
            </ol>
          </nav>
          <h1>{e.title}</h1>
          <p className="lead">{e.summary}</p>
          {env().DEMO_PREVIEW ? <p className="alert alert-warning" role="note" data-testid="avertissement-fictif">{t.entry.demoNote}</p> : null}
          <dl className="entry-facts">
            <div><dt>{t.entry.status}</dt><dd><StatusTag kind={isOnlineDemo() ? "provisional" : "available"}>{t.entry.statusValue}</StatusTag></dd></div>
            <div><dt>{t.entry.appliesTo}</dt><dd>{e.jurisdictions.map(jurName).join(", ")}</dd></div>
            {e.territories.length ? <div><dt>{t.entry.territory}</dt><dd>{e.territories.map((n) => n[locale] ?? n.fr).join(", ")}</dd></div> : null}
            <div><dt>{t.entry.verified}</dt><dd>{longDate(locale, e.verifiedAt)}</dd></div>
            <div><dt>{t.entry.validity}</dt><dd>{t.entry.from} {longDate(locale, e.validFrom)}{e.validTo ? `, ${t.entry.until} ${longDate(locale, e.validTo)}` : ` (${t.entry.noEnd})`}</dd></div>
            {e.reviewDueAt ? <div><dt>{t.entry.reviewDue}</dt><dd>{longDate(locale, e.reviewDueAt)}</dd></div> : null}
            <div><dt>{t.entry.version}</dt><dd>{e.versionNo}</dd></div>
          </dl>
          {e.isTranslation ? <p className="note">{t.entry.translation}</p> : null}
          {e.otherLanguages.length ? (
            <p className="entry-langs">
              {t.entry.otherLanguages}{" "}
              {e.otherLanguages.filter(isLocale).map((l, i) => (
                <span key={l}>{i > 0 ? ", " : ""}<Link href={libraryEntryHref(l, e.countryIso2, e.slug)} lang={l} hrefLang={l}>{LANGUAGE_NAMES[l]}</Link></span>
              ))}
            </p>
          ) : null}
        </div>
      </header>

      <div className="container reading entry-body">
        {e.legalIssue.trim() ? (
          <section aria-labelledby="s-legal_issue" className="entry-section">
            <h2 id="s-legal_issue">{t.entry.sections.legal_issue}</h2>
            {paragraphs(e.legalIssue).map((p, i) => <p key={i}>{p}</p>)}
          </section>
        ) : null}
        {sections.map((k) => (
          <section key={k} aria-labelledby={`s-${k}`} className="entry-section">
            <h2 id={`s-${k}`}>{t.entry.sections[k]}</h2>
            {paragraphs(texts[k]!).map((p, i) => <p key={i}>{p}</p>)}
          </section>
        ))}

        <section aria-labelledby="sources" className="entry-sources">
          <h2 id="sources">{t.entry.sources}</h2>
          <ol className="sources">
            {e.sources.map((s, i) => (
              <li key={i} className="source">
                <p className="source-kind"><span className={s.official && !isOnlineDemo() ? "status-tag status-available" : "status-tag status-provisional"}>{s.official ? t.entry.official : t.entry.secondary}</span></p>
                <p className="source-title">
                  {isOnlineDemo() ? <>{s.title} <span className="note">({demoMessages(locale).linkOff})</span></> : <a href={s.url} rel="noopener noreferrer external">{s.title}</a>}
                  {s.reference ? <span className="source-ref"> — {s.reference}</span> : null}
                </p>
                <p className="source-meta">{t.entry.pinpoint}{locale === "fr" ? " : " : ": "}{s.pinpoint} · {t.entry.publisher} {s.publisher} · {s.verified
                  ? <>{s.versionLabel}, {t.entry.inForce} {longDate(locale, s.inForceFrom)}{s.inForceTo ? ` ${t.entry.inForceUntil} ${longDate(locale, s.inForceTo)}` : ""}</>
                  : <>{t.entry.sourceVersion} {s.versionLabel}</>}</p>
                {s.supportingExcerpt ? (
                  <figure className="excerpt">
                    <blockquote>{s.supportingExcerpt}</blockquote>
                    <figcaption>{t.entry.excerpt}</figcaption>
                  </figure>
                ) : null}
              </li>
            ))}
          </ol>
        </section>

        <aside className="disclaimer" aria-labelledby="limites">
          <h2 id="limites">{t.entry.limitsTitle}</h2>
          <p>{t.entry.limits}</p>
          <p>{t.entry.disclaimer}</p>
        </aside>
        <p><Link href={lib} className="text-link"><span aria-hidden="true">←</span> {t.entry.back}</Link></p>
      </div>
    </article>
  );
}
