import Link from "next/link";
import { readDraft, type FormDraft } from "@/lib/form-draft";
import { notFound } from "next/navigation";
import {
  CITATIONS_EDITABLE, DEADLINE_UNITS, EditorialError, FLAG_KINDS, STATEMENT_KINDS, STATEMENT_SECTIONS, canOnContent, versionDetail, versionFlags,
  versionKnowledge, type KnowledgeStatement,
} from "@loi-claire/editorial";
import { Back, Flash, Guard, StatusBadge, StudioNav, dateTime, day } from "@/components/studio";
import { workshopMessages, type Locale, type WorkshopMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { studioMeta, studioSetup } from "@/lib/studio";
import {
  addStatementAction, citeStatementAction, raiseFlagAction, removeStatementAction, resolveFlagAction, setDeadlineAction, updateStatementAction,
} from "../../actions";

export const generateMetadata = studioMeta((s) => s.title);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
interface Cited { sourceVersionId: string; label: string }

/**
 * Règles structurées d'une version : règles, conditions, exceptions, dérogations, régimes particuliers, délais, chacune
 * rattachée à un article d'une source déjà citée ; dates juridiques ; signalements d'information manquante ou
 * contradictoire. Modifiables seulement avant la relecture juridique ; ensuite figées (nouvelle version = recopie).
 */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["regles", id]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const w = workshopMessages(locale);
  let d; let tree: KnowledgeStatement[]; let flags;
  try {
    d = await versionDetail(ctx, id);
    [tree, flags] = await Promise.all([versionKnowledge(ctx, id), versionFlags(ctx, id)]);
  } catch (e) {
    if (e instanceof EditorialError) return (<div className="studio"><StudioNav locale={locale} s={s} current="other" access={access} /><p className="alert alert-error" role="alert">{s.notFound}</p></div>);
    throw e;
  }
  const { content: c, version: v } = d;
  const search = await searchParams;
  const here = studioHref(locale, "regles", id);
  const draft = await readDraft(here, "regle-ajout", search);
  const editable = canOnContent(ctx.principal, "content.edit", c.scope) && (CITATIONS_EDITABLE as readonly string[]).includes(v.status) && v.origin !== "import_v1";
  const canFlag = (["content.flag", "content.edit", "content.review"] as const).some((p) => canOnContent(ctx.principal, p, c.scope));
  const canResolve = canOnContent(ctx.principal, "content.review", c.scope) || canOnContent(ctx.principal, "content.validate", c.scope);
  const cited: Cited[] = [...new Map(d.citations.map((x) => [x.sourceVersionId, { sourceVersionId: x.sourceVersionId, label: `${x.title} — ${x.versionLabel}` }])).values()];
  const flat: KnowledgeStatement[] = [];
  const walk = (l: KnowledgeStatement[]) => { for (const x of l) { flat.push(x); walk(x.children); } };
  walk(tree);
  const roots = flat.filter((x) => !x.parentId && x.kind !== "definition");
  const open = flags.filter((f) => !f.resolvedAt);
  const done = flags.filter((f) => f.resolvedAt);
  const ru = w.rules;

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="other" access={access} />
      <p><Link href={studioHref(locale, "version", id)} className="text-link">← {ru.back}</Link></p>
      <h1>{ru.title}</h1>
      <p className="lead">{v.title} · <StatusBadge status={v.status} s={s} /></p>
      <p className="hint">{ru.intro}</p>
      <Flash s={s} search={search} />
      {!editable ? <p className="alert alert-info" role="note">{ru.frozen}</p> : null}

      <section aria-labelledby="h-tree">
        <h2 id="h-tree">{ru.title}</h2>
        {tree.length ? (
          <ul className="rule-tree" data-testid="regles">
            {tree.map((x) => <Statement key={x.id} x={x} w={w} locale={locale} editable={editable} cited={cited} here={here} />)}
          </ul>
        ) : <p className="empty-state">{ru.empty}</p>}
      </section>

      {editable ? (
        <section aria-labelledby="h-add" className="panel">
          <h2 id="h-add">{ru.add}</h2>
          <form action={addStatementAction} className="form form-wide">
            <Back locale={locale} path={here} /><input type="hidden" name="versionId" value={id} /><input type="hidden" name="_form" value="regle-ajout" />
            <div className="form-steps">
              <fieldset>
                <legend>{ru.addSteps.kind}</legend>
                <div className="field-row">
                  <div className="field"><label htmlFor="a-kind">{ru.fields.kind} <span className="req">({w.required})</span></label>
                    <select id="a-kind" name="kind" required defaultValue={draft?.get("kind")}>{STATEMENT_KINDS.map((k) => <option key={k} value={k}>{ru.kinds[k]}</option>)}</select></div>
                  <div className="field"><label htmlFor="a-section">{ru.fields.section} <span className="req">({w.required})</span></label>
                    <select id="a-section" name="section" required defaultValue={draft?.get("section") ?? "rule"}>{STATEMENT_SECTIONS.map((k) => <option key={k} value={k}>{ru.sections[k]}</option>)}</select></div>
                </div>
                <div className="field"><label htmlFor="a-parent">{ru.fields.parent}</label>
                  <select id="a-parent" name="parentId" aria-describedby="a-parent-h" defaultValue={draft?.get("parentId") ?? ""}><option value="">{ru.fields.noParent}</option>
                    {roots.map((r) => <option key={r.id} value={r.id}>{ru.kinds[r.kind]} — {r.statement.slice(0, 80)}</option>)}</select>
                  <p className="hint" id="a-parent-h">{ru.hints.parent}</p></div>
              </fieldset>
              <fieldset>
                <legend>{ru.addSteps.text}</legend>
                <div className="field"><label htmlFor="a-text">{ru.fields.statement} <span className="req">({w.required})</span></label>
                  <textarea id="a-text" name="statement" rows={3} required minLength={5} maxLength={2000} defaultValue={draft?.get("statement") ?? ""} /></div>
                <div className="field"><label htmlFor="a-scope">{ru.fields.scopeNote} <span className="opt">({w.optional})</span></label>
                  <input id="a-scope" name="scopeNote" maxLength={500} defaultValue={draft?.get("scopeNote") ?? ""} /></div>
                <div className="field"><label htmlFor="a-pos">{ru.fields.position}</label><input id="a-pos" name="position" type="number" min={1} max={500} defaultValue={draft?.get("position") ?? flat.length + 1} /></div>
              </fieldset>
              <fieldset>
                <legend>{ru.addSteps.dates}</legend>
                <p className="hint">{ru.hints.dates}</p>
                <DateFields w={w} prefix="a" draft={draft} />
              </fieldset>
            </div>
            <div className="actions"><button type="submit" className="btn btn-primary">{w.save}</button></div>
          </form>
          {!cited.length ? <p className="alert alert-warning" role="note">{ru.hints.noSources}</p> : null}
        </section>
      ) : null}

      <section aria-labelledby="h-flags">
        <h2 id="h-flags">{w.flags.title}</h2>
        <p className="hint">{w.flags.intro}</p>
        <h3>{w.flags.open}</h3>
        {open.length ? (
          <ul className="alert-list" data-testid="signalements-ouverts">
            {open.map((f) => (
              <li key={f.id}>
                <p><span className={`st ${f.blocking ? "st-blocking" : "st-secondary"}`}>{f.blocking ? w.flags.blocking : w.flags.notBlocking}</span>{" "}
                  <strong>{w.flags.kinds[f.kind]}</strong> — {f.details}</p>
                <p className="muted">{w.flags.raisedBy} {f.raisedBy ?? w.org.teamMember} · {dateTime(f.raisedAt, locale)}
                  {f.statementId ? <> · {flat.find((x) => x.id === f.statementId)?.statement.slice(0, 80)}</> : null}</p>
                {canResolve ? (
                  <form action={resolveFlagAction} className="form">
                    <Back locale={locale} path={here} /><input type="hidden" name="flagId" value={f.id} />
                    <div className="field"><label htmlFor={`rs-${f.id}`}>{w.flags.fields.resolution} <span className="req">({w.required})</span></label>
                      <textarea id={`rs-${f.id}`} name="resolution" rows={2} required minLength={5} maxLength={2000} /></div>
                    <button type="submit" className="btn btn-secondary btn-sm">{w.flags.resolve}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p>{w.flags.none}</p>}
        {done.length ? (
          <details><summary>{w.flags.resolved} ({done.length})</summary>
            <ul className="note-list">
              {done.map((f) => <li key={f.id}><strong>{w.flags.kinds[f.kind]}</strong> — {f.details}<br /><span className="muted">{w.flags.resolvedBy} {f.resolvedBy ?? w.org.teamMember} · {dateTime(f.resolvedAt, locale)} : {f.resolution}</span></li>)}
            </ul>
          </details>
        ) : null}
        {canFlag ? (
          <form action={raiseFlagAction} className="form panel">
            <h3>{w.flags.raise}</h3>
            <Back locale={locale} path={here} /><input type="hidden" name="versionId" value={id} />
            <div className="field"><label htmlFor="f-kind">{w.flags.fields.kind} <span className="req">({w.required})</span></label>
              <select id="f-kind" name="kind" required>{FLAG_KINDS.map((k) => <option key={k} value={k}>{w.flags.kinds[k]}</option>)}</select></div>
            <div className="field"><label htmlFor="f-st">{w.flags.fields.statement}</label>
              <select id="f-st" name="statementId"><option value="">{w.flags.fields.wholeVersion}</option>{flat.map((x) => <option key={x.id} value={x.id}>{ru.kinds[x.kind]} — {x.statement.slice(0, 80)}</option>)}</select></div>
            <div className="field"><label htmlFor="f-details">{w.flags.fields.details} <span className="req">({w.required})</span></label>
              <textarea id="f-details" name="details" rows={3} required minLength={5} maxLength={2000} /></div>
            <label className="check"><input type="checkbox" name="blocking" value="1" defaultChecked />{w.flags.fields.blocking}</label>
            <button type="submit" className="btn btn-secondary btn-sm">{w.flags.raise}</button>
          </form>
        ) : null}
      </section>
    </div>
  );
}

function DateFields({ w, prefix, x, draft }: { w: WorkshopMessages; prefix: string; x?: KnowledgeStatement; draft?: FormDraft | null }) {
  const f = w.rules.fields;
  const v = (k: "validFrom" | "validTo" | "abrogatedOn" | "transitionalNote") => draft?.get(k) ?? x?.[k] ?? "";
  return (
    <>
      <div className="field-row">
        <div className="field"><label htmlFor={`${prefix}-from`}>{f.validFrom}</label><input id={`${prefix}-from`} name="validFrom" type="date" defaultValue={v("validFrom")} /></div>
        <div className="field"><label htmlFor={`${prefix}-to`}>{f.validTo}</label><input id={`${prefix}-to`} name="validTo" type="date" defaultValue={v("validTo")} /></div>
        <div className="field"><label htmlFor={`${prefix}-abr`}>{f.abrogatedOn}</label><input id={`${prefix}-abr`} name="abrogatedOn" type="date" defaultValue={v("abrogatedOn")} /></div>
      </div>
      <label className="check"><input type="checkbox" name="isTransitional" value="1" defaultChecked={draft ? draft.get("isTransitional") === "1" : x?.isTransitional} aria-describedby={`${prefix}-tr-h`} />{f.isTransitional}</label>
      <p className="hint" id={`${prefix}-tr-h`}>{w.rules.hints.transitional}</p>
      <div className="field"><label htmlFor={`${prefix}-trn`}>{f.transitionalNote}</label><textarea id={`${prefix}-trn`} name="transitionalNote" rows={2} maxLength={1000} defaultValue={v("transitionalNote")} /></div>
    </>
  );
}

function Statement({ x, w, locale, editable, cited, here }: { x: KnowledgeStatement; w: WorkshopMessages; locale: Locale; editable: boolean; cited: Cited[]; here: string }) {
  const ru = w.rules;
  return (
    <li className="rule-item" data-kind={x.kind}>
      <p><span className="st st-secondary">{ru.kinds[x.kind]}</span> {x.statement}</p>
      {x.scopeNote ? <p className="muted">{ru.fields.scopeNote} : {x.scopeNote}</p> : null}
      <p className="rule-dates">
        {x.validFrom || x.validTo ? <span>{ru.validity} : {ru.from} {day(x.validFrom, locale)} {ru.to} {day(x.validTo, locale)}</span> : null}
        {x.abrogatedOn ? <span>{ru.abrogated} {day(x.abrogatedOn, locale)}</span> : null}
        {x.isTransitional ? <span className="st st-source">{ru.transitional} — {x.transitionalNote}</span> : null}
      </p>
      {x.deadline ? <p><strong>{ru.deadline}</strong> : {x.deadline.amount} {ru.units[x.deadline.unit as "calendar_day"] ?? x.deadline.unit} — {x.deadline.startEvent}{x.deadline.consequence ? ` · ${x.deadline.consequence}` : ""}</p> : null}
      {x.sources.length ? (
        <ul className="citation-list">
          {x.sources.map((src) => (
            <li key={`${src.sourceVersionId}-${src.pinpoint}`}>
              <a href={src.url} target="_blank" rel="noopener noreferrer">{src.title}</a>, {src.pinpoint} · {src.versionLabel}
              <span className="cell-sub">
                {src.publishedOn ? <>{ru.published} {day(src.publishedOn, locale)} · </> : null}
                {ru.inForce} {ru.from} {day(src.inForceFrom, locale)}{src.inForceTo ? <> {ru.to} {day(src.inForceTo, locale)}</> : null}
              </span>
              <blockquote>{src.supportingExcerpt}</blockquote>
            </li>
          ))}
        </ul>
      ) : x.kind !== "definition" ? <p className="alert alert-warning" role="note">{ru.noSource}</p> : null}

      {editable ? (
        <>
          <details><summary>{ru.editDates}</summary>
            <form action={updateStatementAction} className="form form-wide">
              <Back locale={locale} path={here} /><input type="hidden" name="statementId" value={x.id} />
              <div className="field"><label htmlFor={`e-${x.id}-t`}>{ru.fields.statement}</label><textarea id={`e-${x.id}-t`} name="statement" rows={3} required minLength={5} maxLength={2000} defaultValue={x.statement} /></div>
              <div className="field"><label htmlFor={`e-${x.id}-s`}>{ru.fields.scopeNote}</label><input id={`e-${x.id}-s`} name="scopeNote" maxLength={500} defaultValue={x.scopeNote} /></div>
              <DateFields w={w} prefix={`e-${x.id}`} x={x} />
              <button type="submit" className="btn btn-secondary btn-sm">{w.save}</button>
            </form>
          </details>
          {cited.length ? (
            <details><summary>{ru.cite}</summary>
              <form action={citeStatementAction} className="form">
                <Back locale={locale} path={here} /><input type="hidden" name="statementId" value={x.id} />
                <div className="field"><label htmlFor={`c-${x.id}-sv`}>{ru.fields.source} <span className="req">({w.required})</span></label>
                  <select id={`c-${x.id}-sv`} name="sourceVersionId" required>{cited.map((c) => <option key={c.sourceVersionId} value={c.sourceVersionId}>{c.label}</option>)}</select></div>
                <div className="field"><label htmlFor={`c-${x.id}-p`}>{ru.fields.pinpoint} <span className="req">({w.required})</span></label><input id={`c-${x.id}-p`} name="pinpoint" required maxLength={200} /></div>
                <div className="field"><label htmlFor={`c-${x.id}-e`}>{ru.fields.excerpt} <span className="req">({w.required})</span></label><textarea id={`c-${x.id}-e`} name="supportingExcerpt" rows={3} required minLength={10} maxLength={4000} /></div>
                <button type="submit" className="btn btn-secondary btn-sm">{ru.cite}</button>
              </form>
            </details>
          ) : null}
          {x.kind === "deadline" ? (
            <details><summary>{ru.deadline}</summary>
              <form action={setDeadlineAction} className="form">
                <Back locale={locale} path={here} /><input type="hidden" name="statementId" value={x.id} />
                <div className="field-row">
                  <div className="field"><label htmlFor={`d-${x.id}-a`}>{ru.fields.amount} <span className="req">({w.required})</span></label><input id={`d-${x.id}-a`} name="amount" type="number" min={1} max={3650} required defaultValue={x.deadline?.amount ?? ""} /></div>
                  <div className="field"><label htmlFor={`d-${x.id}-u`}>{ru.fields.unit}</label>
                    <select id={`d-${x.id}-u`} name="unit" defaultValue={x.deadline?.unit ?? "calendar_day"}>{DEADLINE_UNITS.map((u) => <option key={u} value={u}>{ru.units[u]}</option>)}</select></div>
                </div>
                <div className="field"><label htmlFor={`d-${x.id}-s`}>{ru.fields.startEvent} <span className="req">({w.required})</span></label><input id={`d-${x.id}-s`} name="startEvent" required minLength={5} maxLength={300} defaultValue={x.deadline?.startEvent ?? ""} /></div>
                <div className="field"><label htmlFor={`d-${x.id}-c`}>{ru.fields.consequence}</label><input id={`d-${x.id}-c`} name="consequence" maxLength={500} defaultValue={x.deadline?.consequence ?? ""} /></div>
                <label className="check"><input type="checkbox" name="extendable" value="1" defaultChecked={x.deadline?.extendable} />{ru.fields.extendable}</label>
                <button type="submit" className="btn btn-secondary btn-sm">{ru.setDeadline}</button>
              </form>
            </details>
          ) : null}
          <details><summary>{ru.remove}</summary>
            <form action={removeStatementAction} className="form">
              <Back locale={locale} path={here} /><input type="hidden" name="statementId" value={x.id} />
              <label className="check"><input type="checkbox" name="confirm" value="1" required />{ru.removeConfirm}</label>
              <button type="submit" className="btn btn-danger btn-sm">{ru.remove}</button>
            </form>
          </details>
        </>
      ) : null}
      {x.children.length ? <ul>{x.children.map((ch) => <Statement key={ch.id} x={ch} w={w} locale={locale} editable={editable} cited={cited} here={here} />)}</ul> : null}
    </li>
  );
}
