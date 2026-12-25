import { Flash, Guard, StudioNav } from "@/components/studio";
import { lawganMessages } from "@/i18n";
import { lawganExcludedContents, type Ctx } from "@loi-claire/editorial";
import { lawganAccess, reportsFor, usageFor } from "@/lib/lawgan-admin";
import { lawganDemo } from "@/lib/lawgan";
import { studioHref } from "@/lib/routes";
import { studioMeta, studioSetup } from "@/lib/studio";
import { day } from "@/components/studio";
import { excludeFromLawganAction, handleLawganReportAction, restoreToLawganAction } from "../actions";

export const generateMetadata = studioMeta(() => "Lawgan");

/**
 * Lawgan, côté équipe : réponses signalées (seulement la question et la réponse transmises par la personne), retrait
 * immédiat d'une fiche citée, fiches retirées, usage et coût du mois (sans aucun texte de conversation).
 * Accès : lawgan.review_flagged (par pays) et/ou lawgan.usage_read ; second facteur exigé.
 */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, me, ctx, access } = await studioSetup(params, ["lawgan"]);
  const a = lawganAccess(me.principal);
  if (a.state !== "ok") return <Guard s={s} state={a.state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const L = lawganMessages(locale);
  const A = L.admin;
  const search = await searchParams;
  const status = ["open", "in_progress", "closed"].includes(String(search.statut)) ? String(search.statut) : undefined;
  const [reports, usage, excluded] = await Promise.all([
    reportsFor(me.principal, status),
    usageFor(me.principal),
    a.flag ? lawganExcludedContents(ctx as Ctx) : Promise.resolve([]),
  ]);
  const here = studioHref(locale, "lawgan");
  const back = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="back" value={here} /></>;
  const money = (n: number) => new Intl.NumberFormat(locale === "en" ? "en-GB" : `${locale}-BE`, { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(n);
  const canReview = a.review === "all" || a.review.length > 0;

  return (
    <div className="studio" data-testid="atelier-lawgan">
      <StudioNav locale={locale} s={s} current="lawgan" access={access} />
      <h1>{A.title}</h1>
      <Flash s={s} search={search} />
      {lawganDemo() ? <p className="alert alert-info">{A.demoNote}</p> : null}

      {canReview ? (
        <section aria-labelledby="signalements">
          <h2 id="signalements">{A.reportsTitle}</h2>
          <p className="lead">{A.reportsIntro}</p>
          <nav className="tabs" aria-label={A.status}><ul>
            <li><a href={here} aria-current={!status ? "page" : undefined}>{A.filterAll}</a></li>
            {(["open", "in_progress", "closed"] as const).map((x) => <li key={x}><a href={`${here}?statut=${x}`} aria-current={status === x ? "page" : undefined}>{A.statuses[x]}</a></li>)}
          </ul></nav>
          {!reports.length ? <p>{A.noReports}</p> : reports.map((r) => (
            <article key={r.id} className="dossier" data-testid="signalement-atelier">
              <p><strong>{A.reason} :</strong> {L.chat.report.reasons[r.reason]} · <strong>{A.status} :</strong> {A.statuses[r.status as "open"] ?? r.status}
                {" · "}<strong>{A.received} :</strong> {day(r.createdAt, locale)}{r.country ? ` · ${r.country}` : ""}</p>
              <h3>{A.question}</h3>
              <p className="lawgan-user-text">{r.question}</p>
              <h3>{A.answer}</h3>
              <p>{r.answer.intro}</p>
              {r.answer.claims.length ? <ul>{r.answer.claims.map((c, i) => <li key={i}>{c.text}</li>)}</ul> : null}
              {r.comment ? <><h3>{A.comment}</h3><p>{r.comment}</p></> : null}
              {r.resolution ? <p className="cell-sub">{A.resolution} : {r.resolution}</p> : null}

              {a.flag && r.answer.citations.length ? (
                <details>
                  <summary>{A.citedFiches} ({new Set(r.answer.citations.map((c) => c.fiche.contentId)).size})</summary>
                  <p className="cell-sub">{A.excludeHelp}</p>
                  {[...new Map(r.answer.citations.map((c) => [c.fiche.contentId, c.fiche])).values()].map((f) => (
                    <form key={f.contentId} action={excludeFromLawganAction} className="form-inline">
                      {back}
                      <input type="hidden" name="contentId" value={f.contentId} />
                      <input type="hidden" name="reportId" value={r.id} />
                      <p><strong>{f.title}</strong> <span className="cell-sub">({f.slug}, {f.jurisdictions.join(", ")}, v{f.versionNo})</span></p>
                      <label>{A.excludeReason}<input name="reason" required minLength={5} maxLength={2000} /></label>
                      <button type="submit" className="btn btn-danger btn-sm" data-testid="retirer-fiche">{A.exclude}</button>
                    </form>
                  ))}
                </details>
              ) : null}

              {r.status !== "closed" ? (
                <form action={handleLawganReportAction} className="form-inline">
                  {back}
                  <input type="hidden" name="reportId" value={r.id} />
                  <label>{A.resolution}<input name="resolution" maxLength={2000} /></label>
                  {r.status === "open" ? <button type="submit" name="status" value="in_progress" className="btn btn-secondary btn-sm">{A.take}</button> : null}
                  <button type="submit" name="status" value="closed" className="btn btn-primary btn-sm" data-testid="clore-signalement">{A.close}</button>
                </form>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}

      {a.flag ? (
        <section aria-labelledby="retraits">
          <h2 id="retraits">{A.excludedTitle}</h2>
          {!excluded.length ? <p>{A.noneExcluded}</p> : (
            <ul className="dash-list" data-testid="fiches-retirees">{excluded.map((x) => (
              <li key={x.contentId}>
                <strong>{x.slug}</strong> ({x.country}) — {A.since} {day(x.since, locale)} : {x.reason}
                <form action={restoreToLawganAction} className="form-inline">
                  {back}
                  <input type="hidden" name="contentId" value={x.contentId} />
                  <label>{A.restoreReason}<input name="reason" required minLength={5} maxLength={2000} /></label>
                  <button type="submit" className="btn btn-secondary btn-sm">{A.restore}</button>
                </form>
              </li>
            ))}</ul>
          )}
        </section>
      ) : null}

      {usage ? (
        <section aria-labelledby="usage">
          <h2 id="usage">{A.usageTitle} ({usage.month})</h2>
          <p className="cell-sub">{A.usageIntro}</p>
          <dl className="lawgan-frame" data-testid="usage">
            <dt>{A.budget}</dt><dd>{money(usage.budgetUsd)}</dd>
            <dt>{A.spent}</dt><dd>{money(usage.spentUsd)}</dd>
            <dt>{A.requests}</dt><dd>{usage.requests}</dd>
            <dt>{A.paid}</dt><dd>{usage.paidRequests}</dd>
            <dt>{A.tokensIn}</dt><dd>{usage.tokensIn}</dd>
            <dt>{A.tokensOut}</dt><dd>{usage.tokensOut}</dd>
            <dt>{A.failures}</dt><dd>{usage.failures} ({Math.round(usage.failureRate * 1000) / 10} %)</dd>
            <dt>{A.noSource}</dt><dd>{usage.noSource}</dd>
            <dt>{A.refusedBudget}</dt><dd>{usage.refusedBudget}</dd>
            <dt>{A.rateLimited}</dt><dd>{usage.rateLimited}</dd>
            <dt>{A.anonymous}</dt><dd>{usage.anonymousRequests}</dd>
            <dt>{A.latency}</dt><dd>{usage.avgLatencyMs} ms</dd>
            <dt>{A.costPerAnswer}</dt><dd>{money(usage.costPerAnswerUsd)}</dd>
          </dl>
          {usage.byModel.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={A.byModel}>
              <table className="data-table"><caption>{A.byModel}</caption>
                <thead><tr><th scope="col">{A.provider}</th><th scope="col">{A.model}</th><th scope="col">{A.requests}</th><th scope="col">{A.cost}</th></tr></thead>
                <tbody>{usage.byModel.map((m) => <tr key={`${m.provider}-${m.model}`}><td>{m.provider}</td><td>{m.model}</td><td>{m.requests}</td><td>{money(m.costUsd)}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p>{A.none}</p>}
        </section>
      ) : null}
    </div>
  );
}
