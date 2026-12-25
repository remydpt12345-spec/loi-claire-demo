import { countriesTouched } from "@loi-claire/editorial";
import { Back, Flash, Guard, StudioNav } from "@/components/studio";
import { studioHref } from "@/lib/routes";
import { label, studioMeta, studioSetup } from "@/lib/studio";
import { createContentAction } from "../actions";

export const generateMetadata = studioMeta((s) => s.create.title);

/** Création d'une fiche : pays proposés = ceux où la personne peut créer (le serveur revérifie pays et juridictions). */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["nouvelle"]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  const allowed = countriesTouched(ctx.principal, "content.create");
  const sql = ctx.sql;
  const countries = allowed === "all" || allowed.length
    ? await sql<{ id: string; iso2: string; names: Record<string, string> }[]>`
        select id, iso2, names from content.countries where ${allowed === "all" ? sql`true` : sql`id in ${sql(allowed)}`} order by iso2`
    : [];
  const ids = countries.map((c) => c.id);
  const [categories, jurisdictions, territories, languages] = ids.length ? await Promise.all([
    sql<{ id: string; names: Record<string, string> }[]>`select id, names from content.legal_categories order by position`,
    sql<{ id: string; country_id: string; code: string; names: Record<string, string> }[]>`select id, country_id, code, names from content.jurisdictions where country_id in ${sql(ids)} order by whole_country desc, code`,
    sql<{ id: string; country_id: string; code: string; names: Record<string, string> }[]>`select id, country_id, code, names from content.territories where country_id in ${sql(ids)} order by code`,
    sql<{ language_code: string }[]>`select distinct language_code from content.country_languages where country_id in ${sql(ids)} order by 1`,
  ]) : [[], [], [], []];
  const iso = new Map(countries.map((c) => [c.id, c.iso2]));
  const here = studioHref(locale, "nouvelle");

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="new" access={access} />
      <h1>{s.create.title}</h1>
      <p className="lead">{s.create.hint}</p>
      <Flash s={s} search={search} />
      {!countries.length ? <div className="alert alert-error" role="alert">{s.forbidden}</div> : (
        <form action={createContentAction} className="form form-wide">
          <Back locale={locale} path={here} />
          <div className="field">
            <label htmlFor="c-country">{s.create.country}</label>
            <select id="c-country" name="country" required>{countries.map((c) => <option key={c.id} value={c.id}>{label(c.names, locale)} ({c.iso2})</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="c-lang">{s.create.language}</label>
            <select id="c-lang" name="language" required defaultValue="fr">
              {languages.map((l) => <option key={l.language_code} value={l.language_code}>{s.langNames[l.language_code as "fr"] ?? l.language_code}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="c-title">{s.create.workTitle}</label><input id="c-title" name="title" required minLength={5} maxLength={200} /></div>
          <div className="field"><label htmlFor="c-slug">{s.create.slug}</label><input id="c-slug" name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} /></div>
          <div className="field">
            <label htmlFor="c-cat">{s.create.category}</label>
            <select id="c-cat" name="category" required>{categories.map((c) => <option key={c.id} value={c.id}>{label(c.names, locale)}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="c-sub">{s.create.subcategory}</label><input id="c-sub" name="subcategory" maxLength={80} /></div>
          <fieldset className="field">
            <legend>{s.create.jurisdictions}</legend>
            {jurisdictions.map((j) => (
              <div className="check" key={j.id}><input type="checkbox" id={`j-${j.id}`} name="jurisdictions" value={j.id} /><label htmlFor={`j-${j.id}`}>{label(j.names, locale)} ({iso.get(j.country_id)} · {j.code})</label></div>
            ))}
          </fieldset>
          {territories.length ? (
            <fieldset className="field">
              <legend>{s.create.territories}</legend>
              {territories.map((x) => (
                <div className="check" key={x.id}><input type="checkbox" id={`t-${x.id}`} name="territories" value={x.id} /><label htmlFor={`t-${x.id}`}>{label(x.names, locale)} ({iso.get(x.country_id)})</label></div>
              ))}
            </fieldset>
          ) : null}
          <div className="field">
            <label htmlFor="c-prio">{s.create.priority}</label>
            <select id="c-prio" name="priority" defaultValue="3">{(["1", "2", "3", "4"] as const).map((p) => <option key={p} value={p}>{s.priorities[p]}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="c-freq">{s.create.reviewFrequency}</label><input id="c-freq" name="reviewFrequency" type="number" min={1} max={60} defaultValue={12} /></div>
          <div className="actions"><button type="submit" className="btn btn-primary">{s.create.submit}</button></div>
        </form>
      )}
    </div>
  );
}
