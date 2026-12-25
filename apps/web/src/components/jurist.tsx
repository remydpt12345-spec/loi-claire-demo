import Link from "next/link";
import {
  AMENDMENT_KINDS, EVIDENCE_LEVELS, OBSERVATION_SECTIONS, SEVERITIES,
  type Amendment, type Observation, type OpeningReport, type PolicyKey, type Provision, type SuspensionState, type ValidationRecord,
} from "@loi-claire/editorial";
import {
  addObservationAction, addProvisionAction, answerObservationAction, closeProvisionAction, confirmAmendmentAction, liftSuspensionAction, reportAmendmentAction, resolveObservationAction,
  reviewAmendmentAction, setPolicyAction, setSourceIdentityAction, suspendContentAction, updateAmendmentAction, verifyProvisionAction, withdrawAmendmentAction,
} from "@/app/[locale]/(espace)/atelier/actions";
import { juristMessages, networkMessages, workshopMessages, type JuristMessages, type Locale, type StudioMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { fill } from "@/lib/studio";
import { Back, dateTime, day } from "./studio";

/** Écrans du poste de travail du juriste (composants serveur). Chaque droit est revérifié par le service et la base. */
interface Common { locale: Locale; s: StudioMessages; here: string }

export function sectionLabel(k: string, s: StudioMessages, j: JuristMessages): string {
  return (s.version.sections as Record<string, string>)[k] ?? (j.obs.sections as Record<string, string>)[k] ?? (s.version.fields as Record<string, string>)[k] ?? k;
}
function Confirm({ id, text }: { id: string; text: string }) {
  return <div className="check"><input type="checkbox" id={id} name="confirm" value="1" required /><label htmlFor={id}>{text}</label></div>;
}
const Text = ({ id, name, label, rows = 2, min, max = 5000, value }: { id: string; name: string; label: string; rows?: number; min?: number; max?: number; value?: string }) => (
  <div className="field"><label htmlFor={id}>{label}</label><textarea id={id} name={name} rows={rows} minLength={min} maxLength={max} required={!!min} defaultValue={value} /></div>
);

// ------------------------------------------------------------------ Observations
export function Observations({ locale, s, here, versionId, list, canRaise, canAnswer }: Common & { versionId: string; list: Observation[]; canRaise: boolean; canAnswer: boolean }) {
  const j = juristMessages(locale); const o = j.obs;
  return (
    <section aria-labelledby="observations" data-testid="observations">
      <h2 id="observations">{o.title}</h2>
      <p className="hint">{o.intro}</p>
      {list.length ? (
        <ul className="note-list">{list.map((x) => (
          <li key={x.id}>
            <span className={`st ${x.resolvedAt ? "st-archived" : x.severity === "blocking" ? "st-blocking" : "st-in_review"}`}>{o.severities[x.severity]}</span>{" "}
            <span className="st st-secondary">{x.resolvedAt ? o.closed : x.responseKind ? o.answered : o.open}</span>{" "}
            <span className="muted">{sectionLabel(x.section, s, j)} · {o.by} {x.raisedBy}, {dateTime(x.raisedAt, locale)}</span>
            <p className="pre">{x.body}</p>
            {x.suggestion ? <blockquote className="pre">{o.suggestion.replace(/ \(.*\)$/, "")} : {x.suggestion}</blockquote> : null}
            {x.responseKind ? <p className="pre"><strong>{o.kinds[x.responseKind]}</strong> ({x.respondedBy}, {dateTime(x.respondedAt, locale)}) : {x.response}</p> : null}
            {x.resolvedAt ? <p className="pre"><strong>{o.resolution}</strong> ({x.resolvedBy}, {dateTime(x.resolvedAt, locale)}) : {x.resolution}</p> : null}
            {!x.resolvedAt && !x.responseKind && canAnswer ? (
              <details><summary>{o.answer}</summary><form action={answerObservationAction} className="form form-wide">
                <Back locale={locale} path={here} /><input type="hidden" name="observationId" value={x.id} />
                <div className="field"><label htmlFor={`ak-${x.id}`}>{o.answerKind}</label><select id={`ak-${x.id}`} name="responseKind"><option value="corrected">{o.kinds.corrected}</option><option value="declined">{o.kinds.declined}</option></select></div>
                <Text id={`ar-${x.id}`} name="response" label={o.response} min={5} />
                <button type="submit" className="btn btn-secondary btn-sm">{o.answer}</button>
              </form></details>
            ) : null}
            {!x.resolvedAt && canRaise ? (
              <details><summary>{o.resolve}</summary><form action={resolveObservationAction} className="form form-wide">
                <Back locale={locale} path={here} /><input type="hidden" name="observationId" value={x.id} />
                <Text id={`rs-${x.id}`} name="resolution" label={o.resolution} min={5} />
                <button type="submit" className="btn btn-secondary btn-sm">{o.resolve}</button>
              </form></details>
            ) : null}
          </li>
        ))}</ul>
      ) : <p className="muted">{o.none}</p>}
      {canRaise ? (
        <details className="panel"><summary>{o.add}</summary><form action={addObservationAction} className="form form-wide">
          <Back locale={locale} path={here} /><input type="hidden" name="versionId" value={versionId} />
          <div className="field-row">
            <div className="field"><label htmlFor="ob-sec">{o.section}</label><select id="ob-sec" name="section" defaultValue="rule">{OBSERVATION_SECTIONS.map((k) => <option key={k} value={k}>{sectionLabel(k, s, j)}</option>)}</select></div>
            <div className="field"><label htmlFor="ob-sev">{o.severity}</label><select id="ob-sev" name="severity" defaultValue="major">{SEVERITIES.map((k) => <option key={k} value={k}>{o.severities[k]}</option>)}</select></div>
          </div>
          <Text id="ob-body" name="body" label={o.body} rows={3} min={5} />
          <Text id="ob-sug" name="suggestion" label={o.suggestion} />
          <button type="submit" className="btn btn-primary btn-sm">{o.add}</button>
        </form></details>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------------ Dossier de validation
export function ValidationDossier({ locale, s, list }: Omit<Common, "here"> & { list: ValidationRecord[] }) {
  const j = juristMessages(locale); const r = j.review; const n = networkMessages(locale);
  return (
    <section aria-labelledby="dossier" data-testid="dossier-validation">
      <h2 id="dossier">{r.record}</h2>
      <p className="hint">{r.recordHint}</p>
      {list.length ? list.map((x) => (
        <details key={x.id} className="dossier">
          <summary>{s.version.kinds[x.kind as "legal_review"] ?? x.kind} — {s.version.decisions[x.decision]} · {[x.firstName, x.lastName].filter(Boolean).join(" ") || "—"} · {dateTime(x.at, locale)}</summary>
          <p><span className={`st ${x.current ? "st-validated" : "st-in_review"}`}>{x.current ? r.current : r.outdated}</span></p>
          <dl className="dossier-meta">
            <div><dt>{r.capacity}</dt><dd>{x.profession ? n.profession[x.profession as "jurist"] ?? x.profession : "—"} · {x.verification === "verified" ? `${n.vstatus.verified}, ${n.cred.until} ${day(x.verifiedUntil, locale)}` : r.unverified}</dd></div>
            <div><dt>{r.register}</dt><dd>{x.registerReference ?? "—"}</dd></div>
            <div><dt>{r.languages}</dt><dd>{x.languages.map((l) => l.toUpperCase()).join(", ") || "—"}</dd></div>
            <div><dt>{r.version}</dt><dd>{x.language?.toUpperCase() ?? "—"} v{x.versionNo ?? "?"}</dd></div>
            <div><dt>{r.fingerprint}</dt><dd><code>{x.fingerprint.slice(0, 16)}…</code></dd></div>
            <div><dt>{r.reservations}</dt><dd className="pre">{x.reservations || r.noneF}</dd></div>
            <div><dt>{r.sources}</dt><dd>{x.sources.length ? <ul>{x.sources.map((c, i) => <li key={i}>{c.source}, {c.pinpoint} · {c.version} ({c.inForceTo ? fill(s.version.inForce, { from: day(c.inForceFrom, locale), to: day(c.inForceTo, locale) }) : fill(s.version.inForceOpen, { from: day(c.inForceFrom, locale) })}) · {c.official ? s.version.official : s.version.secondary}</li>)}</ul> : r.noneF}</dd></div>
            <div><dt>{r.observations}</dt><dd>{x.observations.length ? <ul>{x.observations.map((o, i) => <li key={i}>{j.obs.severities[o.severity as "minor"]} · {sectionLabel(o.section, s, j)} : {o.body}{o.resolution ? ` → ${o.resolution}` : ""}</li>)}</ul> : r.noneF}</dd></div>
          </dl>
        </details>
      )) : <p className="muted">{r.empty}</p>}
    </section>
  );
}

// ------------------------------------------------------------------ Suspension
export function Suspension({ locale, here, contentId, state }: Omit<Common, "s"> & { contentId: string; state: SuspensionState }) {
  const x = juristMessages(locale).susp; const w = workshopMessages(locale);
  const can = state.suspended ? state.canLift : state.canSuspend;
  return (
    <section aria-labelledby="suspension" data-testid="suspension" className="panel">
      <h2 id="suspension">{x.title}</h2>
      {state.suspended ? <p className="alert alert-error" role="note">{x.on}</p> : <p className="muted">{x.off}</p>}
      {state.suspended ? <p className="hint">{x.liftHint}</p> : null}
      {can ? (
        <details><summary>{state.suspended ? x.lift : x.suspend}</summary>
          <form action={state.suspended ? liftSuspensionAction : suspendContentAction} className="form form-wide">
            <Back locale={locale} path={here} /><input type="hidden" name="contentId" value={contentId} />
            <Text id="su-r" name="reason" label={x.reason} min={5} max={2000} />
            <Confirm id="su-c" text={w.confirm} />
            <button type="submit" className={`btn btn-sm ${state.suspended ? "btn-primary" : "btn-danger"}`}>{state.suspended ? x.lift : x.suspend}</button>
          </form></details>
      ) : null}
      {state.history.length ? <ol className="history">{state.history.map((h, i) => <li key={i}><strong>{h.action === "suspend" ? x.suspended : x.lifted}</strong> · {h.actorName}, {dateTime(h.at, locale)}<span className="cell-sub">{h.reason}</span></li>)}</ol> : null}
    </section>
  );
}

// ------------------------------------------------------------------ Source : identité et articles
export function SourceIdentity({ locale, here, sourceId, authority, actDate, identifier, canManage }: Omit<Common, "s"> & { sourceId: string; authority: string; actDate: string | null; identifier: string; canManage: boolean }) {
  const x = juristMessages(locale).source;
  return (
    <section aria-labelledby="identite" className="panel">
      <h2 id="identite">{x.identity}</h2>
      <dl className="meta"><dt>{x.authority}</dt><dd>{authority || "—"}</dd><dt>{x.actDate}</dt><dd>{day(actDate, locale)}</dd><dt>{x.identifier}</dt><dd>{identifier || "—"}</dd></dl>
      {canManage ? (
        <details><summary>{x.save}</summary><form action={setSourceIdentityAction} className="form form-wide">
          <Back locale={locale} path={here} /><input type="hidden" name="sourceId" value={sourceId} />
          <div className="field"><label htmlFor="si-a">{x.authority}</label><input id="si-a" name="authority" required minLength={2} maxLength={200} defaultValue={authority} /></div>
          <div className="field-row">
            <div className="field"><label htmlFor="si-d">{x.actDate}</label><input id="si-d" name="actDate" type="date" defaultValue={actDate ?? ""} /></div>
            <div className="field"><label htmlFor="si-i">{x.identifier}</label><input id="si-i" name="identifier" maxLength={200} defaultValue={identifier} /></div>
          </div>
          <button type="submit" className="btn btn-secondary btn-sm">{x.save}</button>
        </form></details>
      ) : null}
    </section>
  );
}

export function Provisions({ locale, s, here, list, on, versions, canManage, canVerify }: Common & { list: Provision[]; on: string | null; versions: { id: string; label: string }[]; canManage: boolean; canVerify: boolean }) {
  const x = juristMessages(locale).source; const w = workshopMessages(locale);
  return (
    <section aria-labelledby="articles" data-testid="articles">
      <h2 id="articles">{x.provisions}</h2>
      <p className="hint">{x.provisionsHint}</p>
      <form method="get" action={`${here}#articles`} className="inline-form">
        <label htmlFor="pv-on">{x.on}</label><input id="pv-on" name="date" type="date" defaultValue={on ?? ""} />
        <button type="submit" className="btn btn-secondary btn-sm">{x.show}</button>
        {on ? <Link href={`${here}#articles`} className="text-link">{x.all}</Link> : null}
      </form>
      {list.length ? (
        <ul className="citation-list">{list.map((p) => (
          <li key={p.id}>
            <p><strong>{s.version.pinpoint.split(",")[0]} {p.article}</strong>{p.heading ? ` — ${p.heading}` : ""} · {p.inForceTo ? fill(s.version.inForce, { from: day(p.inForceFrom, locale), to: day(p.inForceTo, locale) }) : fill(s.version.inForceOpen, { from: day(p.inForceFrom, locale) })}{" "}
              <span className={`st st-v-${p.verified ? "verified" : "unverified"}`}>{p.verified ? x.verified : x.unverified}</span>
              {p.repealedOn ? <> <span className="st st-blocking">{x.repealedOn} {day(p.repealedOn, locale)}</span></> : null}</p>
            <blockquote>{p.body}</blockquote>
            <p className="muted">{p.versionLabel}{p.verified ? ` · ${p.verifierName ?? "—"}, ${dateTime(p.verifiedAt, locale)}` : ""}{p.repealedBy ? ` · ${p.repealedBy}` : ""}</p>
            {p.transitionalNote ? <p><strong>{x.transitional}</strong> : {p.transitionalNote}</p> : null}
            {!p.verified && canVerify ? p.mine ? <p className="hint">{x.mine}</p> : (
              <form action={verifyProvisionAction} className="form form-wide"><Back locale={locale} path={here} /><input type="hidden" name="provisionId" value={p.id} />
                <Confirm id={`pc-${p.id}`} text={x.verify} /><button type="submit" className="btn btn-secondary btn-sm">{s.sources.verify}</button></form>
            ) : null}
            {canManage && !p.inForceTo ? (
              <details><summary>{x.end}</summary><form action={closeProvisionAction} className="form form-wide"><Back locale={locale} path={here} /><input type="hidden" name="provisionId" value={p.id} />
                <div className="field"><label htmlFor={`pe-${p.id}`}>{x.to.replace(/ \(.*\)$/, "")}</label><input id={`pe-${p.id}`} name="inForceTo" type="date" required /></div>
                <div className="check"><input type="checkbox" id={`pr-${p.id}`} name="repealed" value="1" /><label htmlFor={`pr-${p.id}`}>{x.repealed}</label></div>
                <div className="field"><label htmlFor={`pb-${p.id}`}>{x.repealedBy}</label><input id={`pb-${p.id}`} name="repealedBy" maxLength={300} /></div>
                <Text id={`pt-${p.id}`} name="transitionalNote" label={x.transitional} max={4000} />
                <Confirm id={`px-${p.id}`} text={w.confirm} /><button type="submit" className="btn btn-danger btn-sm">{x.end}</button></form></details>
            ) : null}
          </li>
        ))}</ul>
      ) : <p className="alert alert-info">{on ? x.noneOn : x.none}</p>}
      {canManage && versions.length ? (
        <details className="panel"><summary>{x.add}</summary><form action={addProvisionAction} className="form form-wide">
          <Back locale={locale} path={here} />
          <div className="field"><label htmlFor="pa-v">{x.version}</label><select id="pa-v" name="sourceVersionId">{versions.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select></div>
          <div className="field-row">
            <div className="field"><label htmlFor="pa-a">{x.article}</label><input id="pa-a" name="article" required maxLength={60} /></div>
            <div className="field"><label htmlFor="pa-h">{x.heading}</label><input id="pa-h" name="heading" maxLength={300} /></div>
          </div>
          <Text id="pa-b" name="body" label={x.body} rows={6} min={10} max={50000} />
          <div className="field-row">
            <div className="field"><label htmlFor="pa-f">{x.from}</label><input id="pa-f" name="inForceFrom" type="date" required /></div>
            <div className="field"><label htmlFor="pa-t">{x.to}</label><input id="pa-t" name="inForceTo" type="date" /></div>
          </div>
          <Text id="pa-n" name="transitionalNote" label={x.transitional} max={4000} />
          <div className="check"><input type="checkbox" id="pa-c" name="closePrevious" value="1" /><label htmlFor="pa-c">{x.closePrevious}</label></div>
          <button type="submit" className="btn btn-secondary btn-sm">{x.add}</button>
        </form></details>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------------ Modifications législatives
function EvidenceFields({ id, a, locale }: { id: string; a?: Amendment; locale: Locale }) {
  const x = juristMessages(locale).amend; const src = juristMessages(locale).source;
  return (<>
    <div className="field"><label htmlFor={`${id}-r`}>{x.reference}</label><input id={`${id}-r`} name="reference" maxLength={300} defaultValue={a?.reference} /></div>
    <div className="field"><label htmlFor={`${id}-u`}>{x.url}</label><input id={`${id}-u`} name="url" type="url" pattern="https://.*" maxLength={500} defaultValue={a?.url ?? ""} /></div>
    <div className="field"><label htmlFor={`${id}-e`}>{x.evidence}</label><select id={`${id}-e`} name="evidence" defaultValue={a?.evidence ?? "secondary"}>{EVIDENCE_LEVELS.map((k) => <option key={k} value={k}>{x.evidences[k]}</option>)}</select></div>
    <div className="field-row">
      <div className="field"><label htmlFor={`${id}-p`}>{x.published}</label><input id={`${id}-p`} name="publishedOn" type="date" defaultValue={a?.publishedOn ?? ""} /></div>
      <div className="field"><label htmlFor={`${id}-f`}>{x.effective}</label><input id={`${id}-f`} name="effectiveOn" type="date" defaultValue={a?.effectiveOn ?? ""} /></div>
    </div>
    <Text id={`${id}-t`} name="transitionalNote" label={src.transitional} max={4000} value={a?.transitionalNote} />
  </>);
}

function AmendmentHead({ a, locale }: { a: Amendment; locale: Locale }) {
  const x = juristMessages(locale).amend; const src = juristMessages(locale).source;
  return (<>
    <p><strong>{a.title}</strong> <span className={`st ${a.state === "confirmed" ? "st-blocking" : a.state === "reported" ? "st-in_review" : "st-archived"}`}>{x.states[a.state]}</span></p>
    <p className="muted">{x.kinds[a.kind as "repeal"] ?? a.kind}{a.reference ? ` · ${a.reference}` : ""} · {x.evidence} : {x.evidences[a.evidence as "secondary"]} · {x.published} : {day(a.publishedOn, locale)} · {x.effective} : {day(a.effectiveOn, locale)}{a.targets.some((t) => t.article) ? ` · ${a.targets.filter((t) => t.article).map((t) => `art. ${t.article}`).join(", ")}` : ""}</p>
    {a.url ? <p><a href={a.url} rel="noopener noreferrer nofollow" target="_blank">{a.url}</a></p> : null}
    {a.transitionalNote ? <p><strong>{src.transitional}</strong> : {a.transitionalNote}</p> : null}
  </>);
}

export function SourceAmendments({ locale, here, list, countryId, sourceId, canManage, canVerify }: Omit<Common, "s"> & { list: Amendment[]; countryId: string; sourceId: string; canManage: boolean; canVerify: boolean }) {
  const x = juristMessages(locale).amend;
  return (
    <section aria-labelledby="modifications" data-testid="modifications">
      <h2 id="modifications">{x.title}</h2>
      <p className="hint">{x.intro}</p>
      {list.length ? <ul className="note-list">{list.map((a) => (
        <li key={a.id}>
          <AmendmentHead a={a} locale={locale} />
          <p>{x.impacts} : {a.impacts.length ? null : x.noImpact}</p>
          {a.impacts.length ? <ul>{a.impacts.map((i) => <li key={i.versionId}><Link href={studioHref(locale, "version", i.versionId)}>{i.title}</Link> ({i.language.toUpperCase()}) — {i.outcome ? x.outcomes[i.outcome as "no_impact"] : x.pending}</li>)}</ul> : null}
          {a.state === "reported" && canManage ? <details><summary>{x.update}</summary><form action={updateAmendmentAction} className="form form-wide"><Back locale={locale} path={here} /><input type="hidden" name="amendmentId" value={a.id} />
            <EvidenceFields id={`au-${a.id}`} a={a} locale={locale} /><button type="submit" className="btn btn-secondary btn-sm">{x.save}</button></form></details> : null}
          {a.state === "reported" && canVerify && !a.mine ? <form action={confirmAmendmentAction} className="form form-wide"><Back locale={locale} path={here} /><input type="hidden" name="amendmentId" value={a.id} />
            <Confirm id={`ac-${a.id}`} text={juristMessages(locale).source.verify} /><button type="submit" className="btn btn-primary btn-sm">{x.confirm}</button></form> : null}
          {a.state === "reported" && (canManage || canVerify) ? <details><summary>{x.withdraw}</summary><form action={withdrawAmendmentAction} className="form form-wide"><Back locale={locale} path={here} /><input type="hidden" name="amendmentId" value={a.id} />
            <Text id={`aw-${a.id}`} name="reason" label={x.reason} min={5} max={2000} /><button type="submit" className="btn btn-secondary btn-sm">{x.withdraw}</button></form></details> : null}
        </li>
      ))}</ul> : <p className="muted">{x.none}</p>}
      {canManage ? (
        <details className="panel"><summary>{x.report}</summary><form action={reportAmendmentAction} className="form form-wide">
          <Back locale={locale} path={here} /><input type="hidden" name="countryId" value={countryId} /><input type="hidden" name="sourceId" value={sourceId} />
          <div className="field"><label htmlFor="am-k">{x.kind}</label><select id="am-k" name="kind">{AMENDMENT_KINDS.map((k) => <option key={k} value={k}>{x.kinds[k]}</option>)}</select></div>
          <div className="field"><label htmlFor="am-n">{x.name}</label><input id="am-n" name="title" required minLength={5} maxLength={500} /></div>
          <div className="field"><label htmlFor="am-a">{x.article}</label><input id="am-a" name="article" maxLength={60} /></div>
          <EvidenceFields id="am" locale={locale} />
          <button type="submit" className="btn btn-secondary btn-sm">{x.report}</button>
        </form></details>
      ) : null}
    </section>
  );
}

export function VersionAmendments({ locale, here, versionId, list, canReview }: Omit<Common, "s"> & { versionId: string; list: Amendment[]; canReview: boolean }) {
  const x = juristMessages(locale).amend;
  const live = list.filter((a) => a.state !== "withdrawn");
  if (!live.length) return null;
  return (
    <section aria-labelledby="modifs" data-testid="modifications-version">
      <h2 id="modifs">{x.onVersion}</h2>
      <ul className="note-list">{live.map((a) => {
        const outcome = a.impacts.find((i) => i.versionId === versionId)?.outcome ?? null;
        return (
          <li key={a.id}>
            <AmendmentHead a={a} locale={locale} />
            <p><strong>{x.outcome}</strong> : {outcome ? x.outcomes[outcome as "no_impact"] : x.pending}</p>
            {canReview && outcome !== "no_impact" ? <form action={reviewAmendmentAction} className="form form-wide"><Back locale={locale} path={here} /><input type="hidden" name="amendmentId" value={a.id} /><input type="hidden" name="versionId" value={versionId} />
              <div className="field"><label htmlFor={`ao-${a.id}`}>{x.outcome}</label><select id={`ao-${a.id}`} name="outcome" defaultValue="needs_revision"><option value="needs_revision">{x.outcomes.needs_revision}</option><option value="no_impact">{x.outcomes.no_impact}</option></select></div>
              <Text id={`ax-${a.id}`} name="comment" label={x.comment} min={5} max={2000} /><button type="submit" className="btn btn-secondary btn-sm">{x.review}</button></form> : null}
          </li>
        );
      })}</ul>
    </section>
  );
}

// ------------------------------------------------------------------ Ouverture de Lawgan et exigences
export function Opening({ locale, report }: { locale: Locale; report: OpeningReport }) {
  const x = juristMessages(locale).opening;
  return (
    <section aria-labelledby="ouverture" data-testid="ouverture">
      <h2 id="ouverture">{x.title}</h2>
      <p className={`alert ${report.ready ? "alert-ok" : "alert-info"}`}>{report.ready ? x.ready : x.closed}</p>
      <p className="hint">{x.intro} {fill(x.policy, { v: report.policyVersion, s: x.statuses[report.policyStatus] })}.</p>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={x.title}><table className="data-table">
        <thead><tr><th scope="col">{x.criterion}</th><th scope="col">{x.state}</th><th scope="col">{x.measured}</th><th scope="col">{x.missing}</th></tr></thead>
        <tbody>{report.criteria.map((c) => (
          <tr key={c.key}><th scope="row">{x.criteria[c.key]}</th>
            <td><span className={`st ${c.state === "met" ? "st-validated" : c.state === "unmet" ? "st-blocking" : "st-in_review"}`}>{x.states[c.state]}</span></td>
            <td>{c.key === "policy_approved" ? x.statuses[report.policyStatus] : c.measured}</td>
            <td lang="fr">{c.missing.slice(0, 5).join(" ; ") || "—"}{c.missing.length > 5 ? ` ; ${fill(x.more, { n: c.missing.length - 5 })}` : ""}</td></tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

export function Policies({ locale, here, values, canDecide }: Omit<Common, "s"> & { values: Record<PolicyKey, boolean>; canDecide: boolean }) {
  const x = juristMessages(locale).policy; const w = workshopMessages(locale);
  return (
    <section aria-labelledby="exigences">
      <h2 id="exigences">{x.title}</h2>
      <p className="hint">{x.intro}</p>
      <ul className="note-list">{(Object.keys(values) as PolicyKey[]).map((k) => (
        <li key={k}><p>{x.keys[k]} <span className={`st ${values[k] ? "st-validated" : "st-archived"}`}>{values[k] ? x.on : x.off}</span></p>
          {canDecide ? <details><summary>{values[k] ? x.disable : x.enable}</summary><form action={setPolicyAction} className="form form-wide"><Back locale={locale} path={here} /><input type="hidden" name="key" value={k} /><input type="hidden" name="enabled" value={values[k] ? "0" : "1"} />
            <Text id={`po-${k}`} name="reason" label={x.reason} min={5} max={2000} /><Confirm id={`pk-${k}`} text={w.confirm} /><button type="submit" className="btn btn-secondary btn-sm">{values[k] ? x.disable : x.enable}</button></form></details> : null}
        </li>
      ))}</ul>
    </section>
  );
}
