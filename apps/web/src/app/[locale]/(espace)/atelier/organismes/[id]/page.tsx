import Link from "next/link";
import { notFound } from "next/navigation";
import { EditorialError, resourceDetail } from "@loi-claire/editorial";
import { Back, Flash, Guard, StudioNav, dateTime, day } from "@/components/studio";
import { ResourceFields, StateBadge, resourceFromDraft } from "@/components/resource-form";
import { readDraft } from "@/lib/form-draft";
import { workshopMessages } from "@/i18n";
import { resourcePlaces } from "@/lib/organisms";
import { studioHref } from "@/lib/routes";
import { dateIn, fill, label, studioMeta, studioSetup } from "@/lib/studio";
import {
  publishResourceAction, resumeResourceAction, submitResourceAction, suspendResourceAction, unverifyResourceAction, updateResourceAction,
  verifyResourceAction, withdrawResourceAction,
} from "../../actions";

export const generateMetadata = studioMeta((s) => s.title);

const STEP_OF = { draft: 0, candidate: 1, verified: 2, published: 3, suspended: 2, withdrawn: -1 } as const;

/**
 * Fiche d'un organisme : état et étapes, aperçu public, actions permises (revérifiées par le serveur et la base),
 * modification, historique. Les coordonnées affichées sont celles de l'organisme, visibles de l'équipe habilitée seulement.
 */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["organismes", id]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const w = workshopMessages(locale);
  const o = w.org;
  let d: Awaited<ReturnType<typeof resourceDetail>>;
  try {
    d = await resourceDetail(ctx, id);
  } catch (e) {
    if (e instanceof EditorialError && e.code === "not_found") notFound();
    if (e instanceof EditorialError && e.code === "forbidden") {
      return (<div className="studio"><StudioNav locale={locale} s={s} current="organisms" access={access} /><h1>{o.title}</h1><div className="alert alert-error" role="alert">{s.forbidden}</div></div>);
    }
    throw e;
  }
  const { resource: r, history, actions: a, people } = d;
  const search = await searchParams;
  const here = studioHref(locale, "organismes", id);
  const draft = await readDraft(here, "organisme", search);
  const places = await resourcePlaces(ctx);
  const who = (uid: string | null) => (uid ? people[uid] ?? o.teamMember : w.none);
  const step = STEP_OF[r.state];
  const name = label(r.names, locale);
  const anyAction = a.submit || a.verify || a.publish || a.unverify || a.suspend || a.resume || a.withdraw;

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="organisms" access={access} />
      <p><Link href={studioHref(locale, "organismes")}>← {o.title}</Link></p>
      <h1>{name}</h1>
      <p><StateBadge state={r.state} w={w} /> <span className="muted">{o.stateHelp[r.state]}</span></p>
      <Flash s={s} search={search} />

      <section aria-labelledby="h-cycle">
        <h2 id="h-cycle" className="visually-hidden">{o.lifecycle}</h2>
        <ol className="lifecycle" aria-label={o.lifecycle}>
          {o.lifecycleSteps.map((label_, i) => (
            <li key={label_} data-done={step >= i ? "true" : "false"} aria-current={step === i && r.state !== "suspended" ? "step" : undefined}>{label_}</li>
          ))}
        </ol>
        <dl className="meta">
          <dt>{o.who.createdBy}</dt><dd>{who(r.createdBy)}</dd>
          <dt>{o.who.verifiedBy}</dt><dd>{who(r.verifiedBy)}{r.verifiedAt ? ` · ${dateTime(r.verifiedAt, locale)}` : ""}</dd>
          <dt>{o.who.reviewDue}</dt><dd>{r.reviewDueAt ? day(r.reviewDueAt, locale) : w.none}</dd>
          <dt>{o.who.publishedBy}</dt><dd>{who(r.publishedBy)}{r.publishedAt ? ` · ${dateTime(r.publishedAt, locale)}` : ""}</dd>
          {r.suspendedAt ? (<><dt>{o.who.suspended}</dt><dd>{dateTime(r.suspendedAt, locale)} — {o.who.reason} : {r.suspensionReason}</dd></>) : null}
        </dl>
      </section>

      <section aria-labelledby="h-actions" className="panel">
        <h2 id="h-actions">{o.actions}</h2>
        {a.fourEyes ? <div className="alert alert-warning" role="note">{a.fourEyes === "verify" ? o.fourEyesVerify : o.fourEyesPublish}</div> : null}
        {!anyAction && !a.fourEyes ? <p>{o.noAction}</p> : null}
        <div className="split-forms">
          {a.submit ? (
            <form action={submitResourceAction} className="form">
              <h3>{o.submit}</h3><p className="hint">{o.submitHelp}</p>
              <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} />
              <button type="submit" className="btn btn-primary btn-sm">{o.submit}</button>
            </form>
          ) : null}
          {a.verify ? (
            <form action={verifyResourceAction} className="form">
              <h3>{o.verify}</h3><p className="hint">{o.verifyHelp}</p>
              <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} />
              <p><a href={r.officialUrl} target="_blank" rel="noopener noreferrer">{r.officialUrl}</a></p>
              <div className="field"><label htmlFor="v-ev">{o.fields.evidenceUrl} <span className="req">({w.required})</span></label>
                <input id="v-ev" name="evidenceUrl" type="url" required pattern="https://.+" maxLength={500} defaultValue={r.officialUrl} /></div>
              <div className="field"><label htmlFor="v-due">{o.fields.reviewDueAt} <span className="req">({w.required})</span></label>
                <input id="v-due" name="reviewDueAt" type="date" required min={dateIn(1)} max={dateIn(400)} defaultValue={dateIn(365)} aria-describedby="v-due-h" />
                <p className="hint" id="v-due-h">{o.hints.reviewDueAt}</p></div>
              <label className="check"><input type="checkbox" name="confirm" value="1" required />{o.verifyConfirm}</label>
              <button type="submit" className="btn btn-primary btn-sm">{o.verify}</button>
            </form>
          ) : null}
          {a.publish ? (
            <form action={publishResourceAction} className="form">
              <h3>{o.publish}</h3><p className="hint">{o.publishHelp}</p>
              <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} />
              <label className="check"><input type="checkbox" name="confirm" value="1" required />{o.publishConfirm}</label>
              <button type="submit" className="btn btn-primary btn-sm">{o.publish}</button>
            </form>
          ) : null}
          {a.resume ? (
            <form action={resumeResourceAction} className="form">
              <h3>{o.resume}</h3>
              <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} />
              <div className="field"><label htmlFor="r-note">{o.fields.note} <span className="req">({w.required})</span></label>
                <textarea id="r-note" name="reason" rows={2} required minLength={5} maxLength={1000} /></div>
              <button type="submit" className="btn btn-secondary btn-sm">{o.resume}</button>
            </form>
          ) : null}
          {a.suspend ? (
            <form action={suspendResourceAction} className="form">
              <h3>{o.suspend}</h3><p className="hint">{o.suspendHelp}</p>
              <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} />
              <div className="field"><label htmlFor="s-reason">{o.fields.reason} <span className="req">({w.required})</span></label>
                <textarea id="s-reason" name="reason" rows={2} required minLength={5} maxLength={1000} /></div>
              <button type="submit" className="btn btn-secondary btn-sm">{o.suspend}</button>
            </form>
          ) : null}
          {a.unverify ? (
            <form action={unverifyResourceAction} className="form">
              <h3>{o.unverify}</h3><p className="hint">{o.unverifyHelp}</p>
              <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} />
              <div className="field"><label htmlFor="u-reason">{o.fields.reason} <span className="req">({w.required})</span></label>
                <textarea id="u-reason" name="reason" rows={2} required minLength={5} maxLength={1000} /></div>
              <button type="submit" className="btn btn-secondary btn-sm">{o.unverify}</button>
            </form>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="h-preview">
        <h2 id="h-preview">{o.preview}</h2>
        <p className="hint">{o.previewHelp}</p>
        {r.state !== "published" ? <p className="alert alert-info" role="note">{o.previewNotLive}</p> : null}
        <div className="preview-card lawgan-resource" data-testid="apercu-organisme">
          <p><a href={r.officialUrl} target="_blank" rel="noopener noreferrer"><strong>{name}</strong></a></p>
          {r.missions ? <p>{label(r.missions, locale)}</p> : null}
          <p className="cell-sub">
            {r.phone ? <>{r.phone} · </> : null}{r.cost !== "unknown" ? <>{o.costs[r.cost as "free"]} · </> : null}
            {r.verifiedAt ? fill(o.previewVerifiedOn, { date: r.verifiedAt.slice(0, 10) }) : o.previewNotVerified}
          </p>
        </div>
      </section>

      {a.edit ? (
        <section aria-labelledby="h-edit">
          <details className="fold" open={draft ? true : undefined}>
            <summary><h2 id="h-edit">{o.edit}</h2></summary>
            {r.state !== "draft" ? <div className="alert alert-warning" role="note">{o.editWarning}</div> : null}
            <form action={updateResourceAction} className="form form-wide">
              <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} /><input type="hidden" name="_form" value="organisme" />
              <ResourceFields w={w} locale={locale} countries={null} areas={places.areas.filter((x) => x.countryId === r.countryId)} domains={places.domains} r={resourceFromDraft(draft, r)} prefix="e" />
              {r.state !== "draft"
                ? <label className="check"><input type="checkbox" name="confirm" value="1" required />{o.editConfirm}</label>
                : <input type="hidden" name="confirm" value="1" />}
              <div className="actions"><button type="submit" className="btn btn-secondary">{w.save}</button></div>
            </form>
          </details>
        </section>
      ) : null}

      <section aria-labelledby="h-hist">
        <h2 id="h-hist">{o.history}</h2>
        {history.length ? (
          <div className="table-wrap" tabIndex={0} role="region" aria-label={o.history}>
            <table className="data-table" data-testid="historique-organisme">
              <thead><tr><th scope="col">{o.when}</th><th scope="col">{o.what}</th><th scope="col">{o.byWhom}</th><th scope="col">{o.details}</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td>{dateTime(h.at, locale)}</td>
                    <td>{o.historyKinds[h.kind as "created"] ?? h.kind}</td>
                    <td>{h.actorName ?? o.teamMember}</td>
                    <td>
                      {h.note ? <span lang="fr">{h.note}</span> : null}
                      {h.changes && Object.keys(h.changes).length ? (
                        <details><summary>{o.previousValues}</summary>
                          <ul className="inline-list">{Object.entries(h.changes).map(([k, v]) => <li key={k}><code>{k}</code> : {typeof v === "string" ? v : JSON.stringify(v)}</li>)}</ul>
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>{o.historyEmpty}</p>}
      </section>

      {a.withdraw ? (
        <section aria-labelledby="h-withdraw" className="panel danger-zone">
          <h2 id="h-withdraw">{o.withdraw}</h2>
          <p className="hint">{o.withdrawHelp}</p>
          <form action={withdrawResourceAction} className="form">
            <Back locale={locale} path={here} /><input type="hidden" name="resourceId" value={id} />
            <div className="field"><label htmlFor="w-reason">{o.fields.reason} <span className="req">({w.required})</span></label>
              <textarea id="w-reason" name="reason" rows={2} required minLength={5} maxLength={1000} /></div>
            <label className="check"><input type="checkbox" name="confirm" value="1" required />{o.withdrawConfirm}</label>
            <button type="submit" className="btn btn-danger btn-sm">{o.withdraw}</button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
