import Link from "next/link";
import { REVISION_REASONS, cardsToReview, type RevisionReason } from "@loi-claire/editorial";
import { Guard, StatusBadge, StudioNav, day } from "@/components/studio";
import { juristMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { fill, label, studioMeta, studioSetup } from "@/lib/studio";

export const generateMetadata = studioMeta((s) => s.title);

/** Recherche des fiches qui demandent une décision : obsolescence, modification de la loi, observation, échéance. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["a-revoir"]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  const x = juristMessages(locale).revise;
  const one = (k: string) => (typeof search[k] === "string" && search[k] ? (search[k] as string).slice(0, 100) : undefined);
  const f = { reason: one("raison"), language: one("langue"), category: one("categorie"), q: one("q") };
  const [rows, categories] = await Promise.all([cardsToReview(ctx, f), ctx.sql<{ slug: string; names: Record<string, string> }[]>`select slug, names from content.legal_categories order by slug`]);
  const here = studioHref(locale, "a-revoir");
  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="revise" access={access} />
      <h1>{x.title}</h1>
      <p className="lead">{x.intro}</p>
      <form method="get" action={here} className="filters" role="search"><fieldset><legend>{s.filters.legend}</legend>
        <div className="filter-grid">
          <div className="field"><label htmlFor="r-q">{s.filters.q}</label><input id="r-q" name="q" type="search" defaultValue={f.q} /></div>
          <div className="field"><label htmlFor="r-r">{x.reason}</label><select id="r-r" name="raison" defaultValue={f.reason ?? ""}><option value="">{s.filters.any}</option>{REVISION_REASONS.map((k: RevisionReason) => <option key={k} value={k}>{x.reasons[k]}</option>)}</select></div>
          <div className="field"><label htmlFor="r-l">{s.filters.language}</label><select id="r-l" name="langue" defaultValue={f.language ?? ""}><option value="">{s.filters.any}</option>{(["fr", "nl", "en"] as const).map((l) => <option key={l} value={l}>{s.langNames[l]}</option>)}</select></div>
          <div className="field"><label htmlFor="r-c">{s.filters.category}</label><select id="r-c" name="categorie" defaultValue={f.category ?? ""}><option value="">{s.filters.any}</option>{categories.map((c) => <option key={c.slug} value={c.slug}>{label(c.names, locale)}</option>)}</select></div>
        </div>
        <div className="actions"><button type="submit" className="btn btn-primary btn-sm">{s.filters.apply}</button>{Object.values(f).some(Boolean) ? <Link href={here} className="text-link">{s.filters.reset}</Link> : null}</div>
      </fieldset></form>
      <p role="status" className="muted">{fill(s.dashboard.results, { n: rows.length })}</p>
      {rows.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={x.title}><table className="data-table" data-testid="a-revoir">
          <thead><tr><th scope="col">{s.table.fiche}</th><th scope="col">{x.reason}</th><th scope="col">{s.table.status}</th><th scope="col">{x.due}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.versionId}>
              <td><Link href={studioHref(locale, "version", r.versionId)}>{r.title}</Link><span className="cell-sub">{r.country} · {r.language.toUpperCase()} · {label(categories.find((c) => c.slug === r.category)?.names, locale) || r.category}</span></td>
              <td><ul className="remaining">{r.reasons.map((k) => <li key={k}>{x.reasons[k]}</li>)}</ul></td>
              <td><StatusBadge status={r.status} s={s} /></td><td>{day(r.reviewDueAt, locale)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="alert alert-info">{x.empty}</p>}
    </div>
  );
}
