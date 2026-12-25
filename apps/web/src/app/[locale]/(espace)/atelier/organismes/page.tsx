import Link from "next/link";
import { RESOURCE_KINDS, RESOURCE_LANGUAGES, RESOURCE_STATES, listResources } from "@loi-claire/editorial";
import { Flash, Guard, StudioNav, dateTime } from "@/components/studio";
import { StateBadge } from "@/components/resource-form";
import { workshopMessages } from "@/i18n";
import { resourcePlaces } from "@/lib/organisms";
import { studioHref } from "@/lib/routes";
import { fill, label, studioMeta, studioSetup } from "@/lib/studio";

export const generateMetadata = studioMeta((s) => s.title);

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** Registre des organismes de préorientation : tous les états, filtrés côté serveur par le périmètre de la personne. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["organismes"]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const w = workshopMessages(locale);
  const o = w.org;
  if (!access.organisms) {
    return (<div className="studio"><StudioNav locale={locale} s={s} current="organisms" access={access} /><h1>{o.title}</h1><div className="alert alert-error" role="alert">{s.forbidden}</div></div>);
  }
  const search = await searchParams;
  const f = {
    state: RESOURCE_STATES.find((x) => x === one(search.etat)), kind: RESOURCE_KINDS.find((x) => x === one(search.type)),
    domain: one(search.matiere)?.slice(0, 40) || undefined, language: RESOURCE_LANGUAGES.find((x) => x === one(search.langue)),
    q: one(search.q)?.slice(0, 100) || undefined,
  };
  const [all, rows, places] = await Promise.all([listResources(ctx), listResources(ctx, f), resourcePlaces(ctx)]);
  const here = studioHref(locale, "organismes");
  const counts = Object.fromEntries(RESOURCE_STATES.map((st) => [st, all.filter((r) => r.state === st).length]));

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="organisms" access={access} />
      <h1>{o.title}</h1>
      <p className="lead">{o.intro}</p>
      <Flash s={s} search={search} />
      {places.countries.length ? <p><Link className="btn btn-primary" href={studioHref(locale, "organismes", "nouveau")}>{o.add}</Link></p> : null}

      <ul className="stat-grid" aria-label={o.filters.state}>
        {RESOURCE_STATES.map((st) => (
          <li key={st}><Link className="stat" href={`${here}?etat=${st}`} aria-current={f.state === st ? "true" : undefined}>
            <span className="stat-value">{counts[st]}</span><span className="stat-label">{o.states[st]}</span></Link></li>
        ))}
      </ul>

      <form method="get" action={here} className="filters" role="search">
        <fieldset>
          <legend>{o.filters.legend}</legend>
          <div className="filter-grid">
            <div className="field"><label htmlFor="o-q">{o.filters.q}</label><input id="o-q" name="q" type="search" defaultValue={f.q ?? ""} /></div>
            <div className="field"><label htmlFor="o-etat">{o.filters.state}</label>
              <select id="o-etat" name="etat" defaultValue={f.state ?? ""}><option value="">{o.filters.any}</option>{RESOURCE_STATES.map((x) => <option key={x} value={x}>{o.states[x]}</option>)}</select></div>
            <div className="field"><label htmlFor="o-type">{o.filters.kind}</label>
              <select id="o-type" name="type" defaultValue={f.kind ?? ""}><option value="">{o.filters.any}</option>{RESOURCE_KINDS.map((x) => <option key={x} value={x}>{o.kinds[x]}</option>)}</select></div>
            <div className="field"><label htmlFor="o-mat">{o.filters.domain}</label>
              <select id="o-mat" name="matiere" defaultValue={f.domain ?? ""}><option value="">{o.filters.any}</option>{places.domains.map((d) => <option key={d.slug} value={d.slug}>{label(d.names, locale)}</option>)}</select></div>
            <div className="field"><label htmlFor="o-lang">{o.filters.language}</label>
              <select id="o-lang" name="langue" defaultValue={f.language ?? ""}><option value="">{o.filters.any}</option>{RESOURCE_LANGUAGES.map((x) => <option key={x} value={x}>{o.langs[x]}</option>)}</select></div>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary btn-sm">{o.filters.apply}</button></div>
        </fieldset>
      </form>

      <p role="status" className="muted">{fill(o.results, { n: rows.length })}</p>
      {rows.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={o.list}>
          <table className="data-table">
            <thead><tr>
              <th scope="col">{o.fields.nameFr}</th><th scope="col">{o.filters.state}</th><th scope="col">{o.fields.kind}</th>
              <th scope="col">{o.fields.domains}</th><th scope="col">{o.who.reviewDue}</th><th scope="col">{o.when}</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={studioHref(locale, "organismes", r.id)}>{label(r.names, locale)}</Link><span className="cell-sub">{r.officialUrl}</span></td>
                  <td><StateBadge state={r.state} w={w} /></td>
                  <td>{o.kinds[r.kind as "other"] ?? r.kind}</td>
                  <td>{r.domains.map((d) => label(places.domains.find((x) => x.slug === d)?.names, locale) || d).join(", ") || w.none}</td>
                  <td>{r.reviewDueAt ?? w.none}</td>
                  <td>{dateTime(r.updatedAt, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty-state">{o.emptyList}</p>}
      <p className="hint">{w.synthetic}</p>
    </div>
  );
}
