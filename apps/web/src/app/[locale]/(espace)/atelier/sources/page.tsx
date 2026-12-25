import Link from "next/link";
import { SOURCE_KINDS, countriesTouched, listSources } from "@loi-claire/editorial";
import { Back, Flash, Guard, StudioNav, day } from "@/components/studio";
import { studioHref } from "@/lib/routes";
import { fill, label, studioMeta, studioSetup } from "@/lib/studio";
import { createSourceAction } from "../actions";

export const generateMetadata = studioMeta((s) => s.sources.title);

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const VERIFICATIONS = ["unverified", "verified", "to_recheck", "unreachable"] as const;

/** Registre des sources : saisie manuelle et documentée (aucune récupération automatique sur les sites officiels). */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["sources"]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  const f = { q: one(search.q)?.slice(0, 100) || undefined, country: one(search.pays) || undefined, kind: one(search.type) || undefined, verification: one(search.verification) || undefined };
  const rows = await listSources(ctx, f);
  const manage = countriesTouched(ctx.principal, "sources.manage");
  const sql = ctx.sql;
  const countries = manage === "all" || manage.length
    ? await sql<{ id: string; iso2: string; names: Record<string, string> }[]>`select id, iso2, names from content.countries where ${manage === "all" ? sql`true` : sql`id in ${sql(manage)}`} order by iso2`
    : [];
  const jurisdictions = countries.length
    ? await sql<{ id: string; country_id: string; code: string; names: Record<string, string> }[]>`select id, country_id, code, names from content.jurisdictions where country_id in ${sql(countries.map((c) => c.id))} order by code`
    : [];
  const iso = new Map(countries.map((c) => [c.id, c.iso2]));
  const here = studioHref(locale, "sources");

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="sources" access={access} />
      <h1>{s.sources.title}</h1>
      <p className="lead">{s.sources.intro}</p>
      <Flash s={s} search={search} />

      <form method="get" action={here} className="filters" role="search">
        <fieldset>
          <legend>{s.filters.legend}</legend>
          <div className="filter-grid">
            <div className="field"><label htmlFor="f-q">{s.filters.q}</label><input id="f-q" name="q" type="search" defaultValue={f.q ?? ""} /></div>
            <div className="field"><label htmlFor="f-pays">{s.sources.country}</label><input id="f-pays" name="pays" maxLength={2} defaultValue={f.country ?? ""} /></div>
            <div className="field">
              <label htmlFor="f-type">{s.sources.kind}</label>
              <select id="f-type" name="type" defaultValue={f.kind ?? ""}><option value="">{s.filters.any}</option>{SOURCE_KINDS.map((k) => <option key={k} value={k}>{s.sources.kinds[k]}</option>)}</select>
            </div>
            <div className="field">
              <label htmlFor="f-ver">{s.sources.verification}</label>
              <select id="f-ver" name="verification" defaultValue={f.verification ?? ""}><option value="">{s.filters.any}</option>{VERIFICATIONS.map((k) => <option key={k} value={k}>{s.sources.verifications[k]}</option>)}</select>
            </div>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary btn-sm">{s.filters.apply}</button></div>
        </fieldset>
      </form>

      <p role="status" className="muted">{fill(s.dashboard.results, { n: rows.length })}</p>
      {rows.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={s.sources.title}>
          <table className="data-table">
            <thead><tr>
              <th scope="col">{s.sources.title}</th><th scope="col">{s.sources.kind}</th><th scope="col">{s.sources.verification}</th>
              <th scope="col">{s.sources.status}</th><th scope="col">{s.sources.lastChecked}</th><th scope="col">{s.sources.versions}</th><th scope="col">{s.sources.citedBy}</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={studioHref(locale, "sources", r.id)}>{r.title}</Link><span className="cell-sub">{r.country}{r.jurisdiction ? ` · ${r.jurisdiction}` : ""} · {r.publisher}{r.reference ? ` · ${r.reference}` : ""}</span></td>
                  <td><span className={`st ${r.isOfficial ? "st-official" : "st-secondary"}`}>{s.sources.kinds[r.kind as "secondary"] ?? r.kind}</span></td>
                  <td><span className={`st st-v-${r.verification}`}>{s.sources.verifications[r.verification as "verified"] ?? r.verification}</span></td>
                  <td>{s.sources.statuses[r.status as "active"] ?? r.status}</td>
                  <td>{day(r.lastCheckedAt, locale)}</td>
                  <td>{r.versions}</td>
                  <td>{r.citedBy}{r.legacyCitedBy ? ` (+${r.legacyCitedBy} ${s.sources.legacyLink})` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>{s.sources.none}</p>}

      {countries.length ? (
        <form action={createSourceAction} className="form form-wide panel">
          <h2>{s.sources.add}</h2>
          <Back locale={locale} path={here} />
          <div className="field"><label htmlFor="n-country">{s.sources.country}</label>
            <select id="n-country" name="country">{countries.map((c) => <option key={c.id} value={c.id}>{label(c.names, locale)} ({c.iso2})</option>)}</select></div>
          <div className="field"><label htmlFor="n-jur">{s.sources.jurisdiction}</label>
            <select id="n-jur" name="jurisdiction"><option value="">—</option>{jurisdictions.map((j) => <option key={j.id} value={j.id}>{label(j.names, locale)} ({iso.get(j.country_id)} · {j.code})</option>)}</select></div>
          <div className="field"><label htmlFor="n-kind">{s.sources.kind}</label>
            <select id="n-kind" name="kind">{SOURCE_KINDS.map((k) => <option key={k} value={k}>{s.sources.kinds[k]}</option>)}</select></div>
          <div className="field"><label htmlFor="n-title">{s.sources.title}</label><input id="n-title" name="title" required maxLength={300} /></div>
          <div className="field"><label htmlFor="n-ref">{s.sources.reference}</label><input id="n-ref" name="reference" maxLength={300} /></div>
          <div className="field"><label htmlFor="n-pub">{s.sources.publisher}</label><input id="n-pub" name="publisher" required maxLength={200} /></div>
          <div className="field"><label htmlFor="n-url">{s.sources.url}</label><input id="n-url" name="url" type="url" required pattern="https://.*" maxLength={2000} /></div>
          <div className="field"><label htmlFor="n-lang">{s.sources.language}</label>
            <select id="n-lang" name="language">{(["fr", "nl", "en", "de"] as const).map((l) => <option key={l} value={l}>{l === "de" ? "Deutsch" : s.langNames[l]}</option>)}</select></div>
          <div className="field"><label htmlFor="n-note">{s.sources.accessNote}</label><textarea id="n-note" name="accessNote" rows={2} maxLength={2000} /></div>
          <button type="submit" className="btn btn-secondary btn-sm">{s.sources.create}</button>
        </form>
      ) : null}
    </div>
  );
}
