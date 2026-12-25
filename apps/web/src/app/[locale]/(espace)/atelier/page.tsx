import Link from "next/link";
import { STATUS_GROUPS, assignmentBoard, listSources, myAssignments, workspace, type WorkItem } from "@loi-claire/editorial";
import { networkMessages, workshopMessages } from "@/i18n";
import { Back, Flash, Guard, StatusBadge, StudioNav, dateTime, day } from "@/components/studio";
import { studioHref } from "@/lib/routes";
import { fill, label, studioMeta, studioSetup } from "@/lib/studio";
import type { Locale, StudioMessages } from "@/i18n";
import { refreshAlertsAction } from "./actions";

export const generateMetadata = studioMeta((s) => s.title);

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** Tableau de bord éditorial : vue d'ensemble, file de travail, alertes, retards, répartitions, recherche. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Search> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  const filters = {
    q: one(search.q)?.slice(0, 100) || undefined, country: one(search.pays) || undefined, language: one(search.langue) || undefined,
    category: one(search.categorie) || undefined, jurisdiction: one(search.juridiction) || undefined, status: one(search.statut) || undefined,
    priority: Number(one(search.priorite)) || undefined, alerts: one(search.alertes) === "1",
    source: /^[0-9a-f-]{36}$/.test(one(search.source) ?? "") ? one(search.source) : undefined,
  };
  const ws = await workspace(ctx, filters);
  const n = networkMessages(locale);
  const [mine, board] = await Promise.all([myAssignments(ctx), access.assign ? assignmentBoard(ctx, { status: "overdue" }) : []]);
  const myLate = mine.filter((r) => r.overdue).length;
  const [categories, jurisdictions] = await Promise.all([
    ctx.sql<{ slug: string; names: Record<string, string> }[]>`select slug, names from content.legal_categories order by position`,
    ctx.sql<{ code: string; names: Record<string, string> }[]>`select code, names from content.jurisdictions order by code`,
  ]);
  const cited = await listSources(ctx);
  const w = workshopMessages(locale);
  const catName = new Map(categories.map((c) => [c.slug, label(c.names, locale)]));
  const canRefresh = ctx.principal.grants.some((g) => g.permissions.has("content.review") || g.permissions.has("content.validate"));
  const here = studioHref(locale);
  const filtered = Object.values(filters).some((v) => v);

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="dashboard" access={access} />
      <h1>{s.title}</h1>
      <p className="lead">{s.intro}</p>
      <p className="alert alert-info">{s.human}</p>
      <Flash s={s} search={search} />
      {myLate ? <p className="alert alert-warning" role="status" data-testid="retard-mes-dossiers"><Link href={studioHref(locale, "dossiers")}>{n.files.title}</Link> — {fill(n.assign.overdueAlert, { n: myLate })}</p> : null}
      {board.length ? <p className="alert alert-warning" role="status"><Link href={`${studioHref(locale, "affectations")}?vue=overdue`}>{n.assign.title}</Link> — {fill(n.assign.overdueAlert, { n: board.length })}</p> : null}

      <section aria-labelledby="vue">
        <h2 id="vue">{s.dashboard.overview}</h2>
        <ul className="stat-grid">
          {Object.keys(STATUS_GROUPS).map((g) => (
            <li key={g}>
              <Link className="stat" href={`${here}?statut=${g}#fiches`}>
                <span className="stat-value">{ws.counts[g] ?? 0}</span>
                <span className="stat-label">{s.groups[g as keyof StudioMessages["groups"]]}</span>
              </Link>
            </li>
          ))}
          <li>
            <a className="stat stat-warn" href="#alertes">
              <span className="stat-value">{ws.sourceAlerts}</span>
              <span className="stat-label">{s.sourceAlerts}</span>
            </a>
          </li>
        </ul>
      </section>

      <section aria-labelledby="file">
        <h2 id="file">{s.dashboard.queue}</h2>
        {ws.queue.length ? <Items items={ws.queue.slice(0, 25)} s={s} locale={locale} catName={catName} next /> : <p className="muted">{s.dashboard.queueEmpty}</p>}
      </section>

      <section aria-labelledby="alertes">
        <h2 id="alertes">{s.dashboard.alerts}</h2>
        {canRefresh ? (
          <form action={refreshAlertsAction} className="inline-form">
            <Back locale={locale} path={here} />
            <button type="submit" className="btn btn-secondary btn-sm">{s.dashboard.refreshAlerts}</button>
            <span className="hint">{s.dashboard.refreshHint}</span>
          </form>
        ) : null}
        {ws.alerts.length ? (
          <ul className="alert-list">
            {ws.alerts.slice(0, 40).map((a) => (
              <li key={a.id} className={a.blocking ? "is-blocking" : undefined}>
                <strong>{s.alertKinds[a.kind as keyof StudioMessages["alertKinds"]] ?? a.kind}</strong>
                {a.blocking ? <span className="st st-blocking">{s.table.blocking}</span> : null}{" "}
                <Link href={studioHref(locale, "fiche", a.contentId)}>{a.title ?? a.slug}</Link>{" "}
                <span className="muted">{a.country} · {a.details} · {day(a.raisedAt, locale)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="muted">{s.dashboard.alertsEmpty}</p>}
      </section>

      <section aria-labelledby="retards">
        <h2 id="retards">{s.dashboard.delays}</h2>
        {ws.delays.length ? <Items items={ws.delays} s={s} locale={locale} catName={catName} /> : <p className="muted">{s.dashboard.delaysEmpty}</p>}
      </section>

      <section aria-labelledby="fiches">
        <h2 id="fiches">{s.dashboard.all}</h2>
        <form method="get" action={`${here}#fiches`} className="filters" role="search">
          <fieldset>
            <legend>{s.filters.legend}</legend>
            <div className="filter-grid">
              <div className="field"><label htmlFor="f-q">{s.filters.q}</label><input id="f-q" name="q" type="search" defaultValue={filters.q ?? ""} /></div>
              <Select id="f-pays" name="pays" label={s.filters.country} value={filters.country} any={s.filters.any}
                options={Object.keys(ws.byCountry).sort().map((c) => [c, c])} />
              <Select id="f-langue" name="langue" label={s.filters.language} value={filters.language} any={s.filters.any}
                options={(["fr", "nl", "en"] as const).map((l) => [l, s.langNames[l]])} />
              <Select id="f-cat" name="categorie" label={s.filters.category} value={filters.category} any={s.filters.any}
                options={categories.map((c) => [c.slug, label(c.names, locale)])} />
              <Select id="f-jur" name="juridiction" label={s.filters.jurisdiction} value={filters.jurisdiction} any={s.filters.any}
                options={jurisdictions.map((j) => [j.code, `${label(j.names, locale)} (${j.code})`])} />
              <Select id="f-statut" name="statut" label={s.filters.status} value={filters.status} any={s.filters.any}
                options={[...Object.keys(STATUS_GROUPS).map((g) => [g, s.groups[g as keyof StudioMessages["groups"]]] as [string, string])]} />
              <Select id="f-prio" name="priorite" label={s.filters.priority} value={filters.priority ? String(filters.priority) : undefined} any={s.filters.any}
                options={(["1", "2", "3", "4"] as const).map((p) => [p, s.priorities[p]])} />
              <Select id="f-source" name="source" label={w.sourceFilter} value={filters.source} any={s.filters.any}
                options={cited.filter((x) => x.citedBy > 0).map((x) => [x.id, `${x.title}${x.reference ? ` (${x.reference})` : ""}`])} />
              <div className="check"><input id="f-alertes" type="checkbox" name="alertes" value="1" defaultChecked={filters.alerts} /><label htmlFor="f-alertes">{s.filters.alerts}</label></div>
            </div>
            <div className="actions">
              <button type="submit" className="btn btn-primary btn-sm">{s.filters.apply}</button>
              {filtered ? <Link href={`${here}#fiches`} className="text-link">{s.filters.reset}</Link> : null}
            </div>
          </fieldset>
        </form>
        <p role="status" className="muted">{fill(s.dashboard.results, { n: ws.items.length })}</p>
        {ws.items.length ? <Items items={ws.items} s={s} locale={locale} catName={catName} /> : <p>{s.dashboard.none}</p>}
      </section>

      <section aria-labelledby="repartition">
        <h2 id="repartition">{s.dashboard.breakdown}</h2>
        <div className="breakdown">
          <Tally title={s.dashboard.byCountry} data={ws.byCountry} />
          <Tally title={s.dashboard.byLanguage} data={ws.byLanguage} names={s.langNames} />
          <Tally title={s.dashboard.byCategory} data={ws.byCategory} names={Object.fromEntries(catName)} />
          <Tally title={s.dashboard.byJurisdiction} data={ws.byJurisdiction} />
        </div>
        <h3>{s.dashboard.activity}</h3>
        {ws.activity.length ? (
          <ul className="inline-list">
            {ws.activity.map((a) => <li key={`${a.name}-${a.role}`}>{a.name} — {s.dashboard.roles[a.role]} : {a.count}</li>)}
          </ul>
        ) : <p className="muted">{s.dashboard.activityEmpty}</p>}
      </section>
    </div>
  );
}

function Select({ id, name, label: text, value, any, options }: { id: string; name: string; label: string; value?: string; any: string; options: [string, string][] }) {
  return (
    <div className="field">
      <label htmlFor={id}>{text}</label>
      <select id={id} name={name} defaultValue={value ?? ""}>
        <option value="">{any}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function Tally({ title, data, names }: { title: string; data: Record<string, number>; names?: Record<string, string> }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <table className="data-table tally">
      <caption>{title}</caption>
      <tbody>{rows.map(([k, n]) => <tr key={k}><th scope="row">{names?.[k] ?? k}</th><td>{n}</td></tr>)}</tbody>
    </table>
  );
}

function Items({ items, s, locale, catName, next }: { items: WorkItem[]; s: StudioMessages; locale: Locale; catName: Map<string, string>; next?: boolean }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={s.dashboard.all}>
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">{s.table.fiche}</th><th scope="col">{s.table.language}</th><th scope="col">{s.table.status}</th>
            <th scope="col">{s.table.priority}</th><th scope="col">{s.table.since}</th><th scope="col">{s.table.author}</th>
            <th scope="col">{s.table.alerts}</th>{next ? <th scope="col">{s.table.next}</th> : null}
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.versionId}>
              <td>
                <Link href={studioHref(locale, "version", i.versionId)}>{i.title}</Link>
                <span className="cell-sub">{i.country} · {catName.get(i.category) ?? i.category}{i.subcategory ? ` · ${i.subcategory}` : ""} · v{i.versionNo}{i.jurisdictions.length ? ` · ${i.jurisdictions.join(", ")}` : ""}</span>
              </td>
              <td>{i.language.toUpperCase()}</td>
              <td><StatusBadge status={i.status} s={s} imported={i.origin === "import_v1"} /></td>
              <td>{s.priorities[String(i.priority) as "1"]}</td>
              <td>{dateTime(i.statusSince, locale)}</td>
              <td>{i.authorName ?? "—"}</td>
              <td>{i.openAlerts ? `${i.openAlerts}${i.blockingAlerts ? ` (${i.blockingAlerts} ${s.table.blocking})` : ""}` : "—"}</td>
              {next ? <td>{i.nextActions.filter((a) => a !== "archived").map((a) => s.transitions[a]).join(" · ") || "—"}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
