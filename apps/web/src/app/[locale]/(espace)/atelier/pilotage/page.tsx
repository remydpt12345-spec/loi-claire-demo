import Link from "next/link";
import { EditorialError, countriesTouched, editorialPolicies, openingReport, pilotTable } from "@loi-claire/editorial";
import { Opening, Policies } from "@/components/jurist";
import { Flash, Guard, StudioNav, StatusBadge } from "@/components/studio";
import { networkMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { fill, studioMeta, studioSetup } from "@/lib/studio";
import type { Status } from "@loi-claire/editorial";

export const generateMetadata = studioMeta((s) => s.title);

/** Tableau de pilotage du corpus belge : plan versionné × état réel de l'atelier. Interne, jamais public. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["pilotage"]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const n = networkMessages(locale);
  const p = n.pilot;
  const search = await searchParams;
  let data;
  try { data = await pilotTable(ctx, "be"); } catch (e) {
    if (e instanceof EditorialError) return <><StudioNav locale={locale} s={s} current="pilot" access={access} /><div className="alert alert-error" role="alert">{s.forbidden ?? s.notFound}</div></>;
    throw e;
  }
  const prio = ["1", "2", "3"].find((x) => x === search.priorite);
  const rows = prio ? data.rows.filter((r) => String(r.priority) === prio) : data.rows;
  const here = studioHref(locale, "pilotage");
  const [report, policies] = await Promise.all([openingReport(ctx.sql), editorialPolicies(ctx)]);
  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="pilot" access={access} />
      <h1>{p.title}</h1>
      <p className="lead">{p.intro}</p>
      <Flash s={s} search={search} />
      <nav aria-label={p.filter} className="tabs"><ul>
        <li><Link href={here} aria-current={!prio ? "page" : undefined}>{p.all} ({data.rows.length})</Link></li>
        {["1", "2", "3"].map((x) => <li key={x}><Link href={`${here}?priorite=${x}`} aria-current={prio === x ? "page" : undefined}>{p.filter} {x} ({data.rows.filter((r) => String(r.priority) === x).length})</Link></li>)}
      </ul></nav>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={p.title}>
        <table className="data-table" data-testid="pilotage">
          <thead><tr>
            <th scope="col">{p.subject}</th><th scope="col">{p.languages}</th><th scope="col">{p.sources}</th>
            <th scope="col">{p.writing}</th><th scope="col">{p.validation}</th><th scope="col">{p.remaining}</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slug}>
                <td>{r.contentId ? <Link href={studioHref(locale, "fiche", r.contentId)}>{r.title}</Link> : r.title}
                  <span className="cell-sub">P{r.priority} · {r.origin === "v1" ? p.legacy : p.proposal} · {r.jurisdictions.join(", ")}</span>
                  {r.openAssignments ? <span className="cell-sub">{p.assignments} : {r.openAssignments}{r.overdueAssignments ? <> · <span className="st st-late">{n.assign.overdue} : {r.overdueAssignments}</span></> : null}</span> : null}</td>
                <td>{r.languages.map((l) => <div key={l}>{l.toUpperCase()} : {r.languageStatus[l] ? <StatusBadge status={r.languageStatus[l] as Status} s={s} /> : "—"}</div>)}</td>
                <td>{r.verifiedSources ? fill(p.verifiedSources, { n: r.verifiedSources }) : <>{p.noSources}</>}
                  {r.legacySources ? <span className="cell-sub">{fill(p.legacySources, { n: r.legacySources })}</span> : null}</td>
                <td>{p.writingStates[r.writing]}</td>
                <td>{p.validationStates[r.validation]}</td>
                <td><ul className="remaining">{r.remaining.map((c) => <li key={c}>{p.remainingCodes[c as "write_fr"] ?? c}</li>)}</ul></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>{p.dossier}</h2>
      {rows.map((r) => (
        <details key={r.slug} className="dossier">
          <summary>P{r.priority} · {r.title}</summary>
          <dl className="meta">
            <div><dt>{p.problem}</dt><dd>{r.dossier.legalProblem}</dd></div>
            <div><dt>{p.questions}</dt><dd><ul>{r.dossier.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></dd></div>
            <div><dt>{p.territory}</dt><dd>{r.dossier.jurisdictionNote}</dd></div>
            <div><dt>{p.where}</dt><dd><ul>{r.dossier.searchIn.map((q, i) => <li key={i}>{q}</li>)}</ul></dd></div>
            <div><dt>{p.toFind}</dt><dd><ul>{r.sourcesToFind.map((q, i) => <li key={i}>{q}</li>)}</ul></dd></div>
            {r.documentedReferences.length ? <div><dt>{p.documented}</dt><dd><ul>{r.documentedReferences.map((q, i) => <li key={i}>{q}</li>)}</ul></dd></div> : null}
            <div><dt>{p.expertise}</dt><dd>{r.dossier.expertise.join(", ")}</dd></div>
            <div><dt>{p.uncertainties}</dt><dd><ul>{r.dossier.uncertainties.map((q, i) => <li key={i}>{q}</li>)}</ul></dd></div>
          </dl>
        </details>
      ))}
      <Opening locale={locale} report={report} />
      <Policies locale={locale} here={here} values={policies} canDecide={countriesTouched(ctx.principal, "countries.activate") === "all"} />
    </div>
  );
}
