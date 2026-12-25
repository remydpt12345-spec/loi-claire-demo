import Link from "next/link";
import { listCategories, listJurisdictions, listRegions } from "@loi-claire/db/library";
import type { SearchDoc } from "@loi-claire/search";
import { isOnlineDemo } from "@/lib/public-demo";
import { demoMessages, isLocale, LOCALES, siteMessages, type Locale } from "@/i18n";
import { PageIntro } from "@/components/site/blocks";
import { InstantSearch } from "@/components/site/instant-search";
import { count, LANGUAGE_NAMES, longDate } from "@/lib/format";
import { pageSetup } from "@/lib/page";
import { href, libraryEntryHref } from "@/lib/routes";
import { isSuspended } from "@loi-claire/db";
import { db } from "@/lib/db";
import { opsMessages } from "@/i18n";
import { publicBrowse, publicSearch, publishedSubcategories } from "@/lib/search";
import { publicMeta } from "@/lib/seo";
import { currentTerritory, territories } from "@/lib/territory";

export const generateMetadata = publicMeta("library", (t) => ({ title: t.library.title, description: t.library.metaDescription }));

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function LibraryPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  const sp = await searchParams;
  const sql = db();

  const [categories, list] = await Promise.all([listCategories(sql, locale), territories()]);
  const active = list.filter((x) => x.state === "active");
  const [jurisdictions, regions] = await Promise.all([
    Promise.all(active.map((c) => listJurisdictions(sql, c.iso2))).then((x) => x.flat()),
    Promise.all(active.map((c) => listRegions(sql, c.iso2))).then((x) => x.flat()),
  ]);

  // Tout paramètre inconnu est ignoré : on ne filtre que sur des valeurs réellement proposées.
  const q = one(sp.q).trim().slice(0, 200);
  const category = categories.some((c) => c.slug === one(sp.categorie)) ? one(sp.categorie) : "";
  const jurisdiction = jurisdictions.some((j) => j.code === one(sp.juridiction)) ? one(sp.juridiction) : "";
  const region = regions.some((r) => r.code === one(sp.region)) ? one(sp.region) : "";
  // Sans choix explicite, la bibliothèque montre le pays choisi par le visiteur (s'il est ouvert) ; « Tous » reste possible.
  const here = sp.pays === undefined ? await currentTerritory(list) : null;
  const defaultCountry = here && active.some((c) => c.iso2 === here.iso2) ? here.iso2 : "";
  const country = sp.pays === undefined ? defaultCountry : active.some((c) => c.iso2 === one(sp.pays)) ? one(sp.pays) : "";
  const lang: Locale = isLocale(one(sp.langue)) ? (one(sp.langue) as Locale) : locale;
  const subcategories = active.length ? await publishedSubcategories({ language: lang, category: category || undefined, country: country || undefined }) : [];
  const subcategory = subcategories.includes(one(sp["sous-categorie"])) ? one(sp["sous-categorie"]) : "";
  const filtered = Boolean(q || category || jurisdiction || region || subcategory || (country && country !== defaultCountry) || lang !== locale);

  const filters = { language: lang, country, region, jurisdiction, category, subcategory };
  const searchOff = await isSuspended(db(), "search");
  const outcome = active.length && q && !searchOff ? await publicSearch(q, filters) : null;
  const results: SearchDoc[] = active.length ? (outcome ? outcome.hits.map((h) => h.doc) : await publicBrowse(filters)) : [];
  const libraryEmpty = categories.every((c) => c.publishedCount === 0) && !filtered;
  const catName = (slug: string) => categories.find((c) => c.slug === slug)?.names[locale] ?? slug;
  const jurName = (code: string) => jurisdictions.find((j) => j.code === code)?.names[locale] ?? code;
  const libraryLink = (extra: Record<string, string>) => {
    const keep = { pays: sp.pays === undefined ? undefined : country, langue: lang !== locale ? lang : undefined, region: region || undefined, juridiction: jurisdiction || undefined };
    const all = { ...keep, ...extra };
    const qs = new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => typeof e[1] === "string"));
    return `${href(locale, "library")}${qs.size ? `?${qs}` : ""}`;
  };
  const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");
  const corrected = outcome?.corrections.length
    ? outcome.corrections.reduce((acc, c) => acc.replace(new RegExp(c.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), c.to), q)
    : "";

  return (
    <>
      <PageIntro title={t.library.title} lead={t.library.lead} />
      <div className="container library">
        {isOnlineDemo() ? <p className="alert alert-warning" role="note" data-testid="avertissement-fictif">{demoMessages(locale).listNote}</p> : null}
        {searchOff ? <div className="alert alert-info" role="status">{opsMessages(locale).searchSuspended}</div> : null}
        <form className="library-search" method="get" action={href(locale, "library")} role="search" aria-label={t.library.search}>
          <div className="field library-q">
            <InstantSearch defaultValue={q} language={lang} t={{ label: t.library.search, placeholder: t.library.searchPlaceholder, instantTitle: t.library.instantTitle, instantNone: t.library.instantNone, instantHint: t.library.instantHint, didYouMean: t.library.didYouMean }} />
            <p className="note">{t.library.searchHelp}</p>
          </div>
          <fieldset className="filters">
            <legend>{t.library.filters}</legend>
            <div className="field">
              <label htmlFor="categorie">{t.library.category}</label>
              <select id="categorie" name="categorie" defaultValue={category}>
                <option value="">{t.library.all}</option>
                {categories.map((c) => <option key={c.slug} value={c.slug}>{c.names[locale] ?? c.names.fr}</option>)}
              </select>
            </div>
            {subcategories.length ? (
              <div className="field">
                <label htmlFor="sous-categorie">{t.library.subcategory}</label>
                <select id="sous-categorie" name="sous-categorie" defaultValue={subcategory}>
                  <option value="">{t.library.all}</option>
                  {subcategories.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
            ) : null}
            {active.length > 1 ? (
              <div className="field">
                <label htmlFor="pays">{t.library.country}</label>
                <select id="pays" name="pays" defaultValue={country}>
                  <option value="">{t.library.all}</option>
                  {active.map((c) => <option key={c.iso2} value={c.iso2}>{c.names[locale] ?? c.iso2}</option>)}
                </select>
              </div>
            ) : null}
            {regions.length ? (
              <div className="field">
                <label htmlFor="region">{t.library.region}</label>
                <select id="region" name="region" defaultValue={region}>
                  <option value="">{t.library.all}</option>
                  {regions.map((r) => <option key={r.code} value={r.code}>{r.names[locale] ?? r.code}</option>)}
                </select>
              </div>
            ) : null}
            {jurisdictions.length ? (
              <div className="field">
                <label htmlFor="juridiction">{t.library.jurisdiction}</label>
                <select id="juridiction" name="juridiction" defaultValue={jurisdiction}>
                  <option value="">{t.library.all}</option>
                  {jurisdictions.map((j) => <option key={j.code} value={j.code}>{j.names[locale] ?? j.code}</option>)}
                </select>
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="langue">{t.library.language}</label>
              <select id="langue" name="langue" defaultValue={lang}>
                {LOCALES.map((l) => <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l]}</option>)}
              </select>
            </div>
          </fieldset>
          <div className="library-actions">
            <button type="submit" className="btn btn-primary">{t.library.apply}</button>
            {filtered ? <Link href={href(locale, "library")} className="text-link">{t.library.reset}</Link> : null}
          </div>
        </form>

        <section className="results" aria-labelledby="resultats-titre" aria-live="polite">
          {libraryEmpty ? (
            <div className="empty-state">
              <h2 id="resultats-titre">{t.library.emptyTitle}</h2>
              <p>{t.library.empty}</p>
              <p className="note">{t.library.legacyNote}</p>
            </div>
          ) : (
            <>
              <h2 id="resultats-titre" className="results-count">{count(t.library.results, results.length)}</h2>
              {outcome && results.length ? <p className="note">{fill(t.library.sortedByRelevance, { q })}</p> : null}
              {!outcome && results.length ? <p className="note">{t.library.browseNote}</p> : null}
              {corrected && corrected.toLowerCase() !== q.toLowerCase() ? (
                <p className="search-hint">{fill(t.library.corrected, { q: corrected })}</p>
              ) : null}
              {outcome && results.length && outcome.unmatched.length ? (
                <p className="search-hint" data-testid="non-couvert">{fill(t.library.unmatched, { terms: outcome.unmatched.map((x) => `« ${x} »`).join(", ") })}</p>
              ) : null}
              {results.length === 0 ? (
                <div className="empty-state">
                  <p>{q ? fill(t.library.noResultsFor, { q }) : t.library.noResults}</p>
                  <p className="note">{t.library.noResultsHint}</p>
                </div>
              ) : (
                <ol className="entries">
                  {results.map((r) => (
                    <li key={`${r.country}-${r.slug}`} className="entry-item" lang={lang !== locale ? lang : undefined}>
                      <p className="entry-kicker">{catName(r.category)}{r.subcategory ? ` · ${r.subcategory}` : ""} · {r.jurisdictions.map(jurName).join(", ")}</p>
                      <h3 className="entry-title"><Link href={libraryEntryHref(lang, r.country, r.slug)}>{r.title}</Link></h3>
                      <p className="entry-summary">{r.summary}</p>
                      <p className="entry-dates">{t.library.verified} {longDate(locale, r.verifiedAt)} · {t.library.validFrom} {longDate(locale, r.validFrom)}{r.validTo ? ` ${t.library.validTo} ${longDate(locale, r.validTo)}` : ""}</p>
                    </li>
                  ))}
                </ol>
              )}
              {outcome && (outcome.suggestedCategories.length || outcome.alternatives.length) ? (
                <div className="search-ideas">
                  {outcome.suggestedCategories.length ? (
                    <p>{t.library.tryCategories}{" "}
                      {outcome.suggestedCategories.filter((c) => categories.some((x) => x.slug === c)).map((c, i) => (
                        <span key={c}>{i ? ", " : ""}<Link href={libraryLink({ categorie: c })}>{catName(c)}</Link></span>
                      ))}
                    </p>
                  ) : null}
                  {outcome.alternatives.length ? (
                    <p>{t.library.tryAlternatives}{" "}
                      {outcome.alternatives.map((a, i) => (
                        <span key={a}>{i ? ", " : ""}<Link href={libraryLink({ q: a, ...(category ? { categorie: category } : {}) })}>{a}</Link></span>
                      ))}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {outcome ? <p className="note search-limit">{t.library.notAdvice}</p> : null}
              <p className="note">{t.library.languageNote}</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
