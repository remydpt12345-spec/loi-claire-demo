import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CHECKLIST, CITATIONS_EDITABLE, CITATION_SECTIONS, EDITABLE, EditorialError, SECTIONS, canOnContent, citableSourceVersions, listAmendments, validationRecords, contentSuspension, versionDetail, versionObservations,
} from "@loi-claire/editorial";
import { Observations, ValidationDossier, VersionAmendments } from "@/components/jurist";
import { Back, Flash, Guard, StatusBadge, StudioNav, dateTime, day } from "@/components/studio";
import { studioHref } from "@/lib/routes";
import { fill, studioMeta, studioSetup } from "@/lib/studio";
import { juristMessages, workshopMessages, type Locale, type StudioMessages } from "@/i18n";
import {
  addCitationAction, checkCitationAction, compareAction, removeCitationAction, reviewAction, transitionAction, updateVersionAction,
} from "../../actions";

export const generateMetadata = studioMeta((s) => s.table.version);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type SectionKey = keyof StudioMessages["version"]["sections"];

/**
 * Une version : texte (modifiable seulement en brouillon, rédaction ou après corrections demandées), sources citées,
 * passage d'un statut à l'autre, relectures et validation avec liste de contrôle. Tout est revérifié par le serveur.
 */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["version", id]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  let d;
  try { d = await versionDetail(ctx, id); } catch (e) {
    if (e instanceof EditorialError) return (<div className="studio"><StudioNav locale={locale} s={s} current="other" access={access} /><p className="alert alert-error" role="alert">{s.notFound}</p></div>);
    throw e;
  }
  const { content: c, version: v } = d;
  const here = studioHref(locale, "version", id);
  const imported = v.origin === "import_v1";
  const canEdit = canOnContent(ctx.principal, "content.edit", c.scope);
  const editable = canEdit && (EDITABLE as readonly string[]).includes(v.status) && !imported;
  const citationsEditable = canEdit && (CITATIONS_EDITABLE as readonly string[]).includes(v.status) && !imported;
  const canReview = !v.isAuthor && canOnContent(ctx.principal, "content.review", c.scope);
  const canValidate = !v.isAuthor && canOnContent(ctx.principal, "content.validate", c.scope);
  const citable = citationsEditable ? await citableSourceVersions(ctx.sql, c.countryId) : [];
  const vLabel = (x: { inForceFrom: string; inForceTo: string | null }) =>
    x.inForceTo ? fill(s.version.inForce, { from: day(x.inForceFrom, locale), to: day(x.inForceTo, locale) }) : fill(s.version.inForceOpen, { from: day(x.inForceFrom, locale) });
  const sectionName = (k: string) => s.version.sections[k as SectionKey] ?? k;
  const w = workshopMessages(locale);
  const j = juristMessages(locale);
  const canStudy = canReview || canValidate;
  const [observations, records, amendments, suspension] = await Promise.all([versionObservations(ctx, id), validationRecords(ctx, id), listAmendments(ctx, { versionId: id }), contentSuspension(ctx, c.id)]);
  // Comparaison proposée d'abord avec l'original (traduction) ou la version précédente de la même langue.
  const others = c.versions.filter((x) => x.id !== id).sort((a, b) => Number(b.id === v.translationOfId) - Number(a.id === v.translationOfId) || Number(b.language === v.language) - Number(a.language === v.language) || b.versionNo - a.versionNo);
  const [{ n: openFlags }] = await ctx.sql<{ n: number }[]>`select count(*)::int as n from private.knowledge_flags where version_id = ${id} and resolved_at is null` as unknown as [{ n: number }];

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="other" access={access} />
      <p><Link href={studioHref(locale, "fiche", c.id)} className="text-link">← {c.slug}</Link></p>
      <h1>{v.title}</h1>
      <p className="lead">
        {fill(s.version.title, { n: v.versionNo, lang: s.langNames[v.language as "fr"] ?? v.language })} · <StatusBadge status={v.status} s={s} imported={imported} />{" "}
        <span className="muted">{s.table.since} {dateTime(v.statusSince, locale)}</span>
      </p>
      <Flash s={s} search={search} />
      {imported ? <p className="alert alert-info">{s.version.imported}</p> : null}
      {v.isAuthor ? <p className="alert alert-info">{s.version.authorNotice}</p> : null}
      {suspension.suspended ? <p className="alert alert-error" role="note">{j.susp.on}</p> : null}
      {others.length ? (
        <form action={compareAction} className="inline-form">
          <Back locale={locale} path={here} /><input type="hidden" name="other" value={v.id} />
          <label htmlFor="cmp">{j.compare.with}</label>
          <select id="cmp" name="base">{others.map((x) => <option key={x.id} value={x.id}>{x.language.toUpperCase()} v{x.versionNo} — {x.title.slice(0, 60)}</option>)}</select>
          <button type="submit" className="btn btn-secondary btn-sm">{j.compare.go}</button>
        </form>
      ) : null}
      <VersionAmendments locale={locale} here={here} versionId={id} list={amendments} canReview={canStudy} />

      <section aria-labelledby="texte">
        <h2 id="texte">{s.content.metadata}</h2>
        {editable ? (
          <form action={updateVersionAction} className="form form-wide">
            <Back locale={locale} path={here} />
            <input type="hidden" name="versionId" value={v.id} />
            <p className="hint">{s.version.sectionsHint}</p>
            <div className="field"><label htmlFor="v-title">{s.version.fields.title}</label><input id="v-title" name="title" defaultValue={v.title} required maxLength={200} /></div>
            <div className="field"><label htmlFor="v-summary">{s.version.fields.summary}</label><textarea id="v-summary" name="summary" defaultValue={v.summary} rows={3} maxLength={1000} /></div>
            <div className="field"><label htmlFor="v-issue">{s.version.fields.legalIssue}</label><textarea id="v-issue" name="legalIssue" defaultValue={v.legalIssue} rows={2} maxLength={2000} /></div>
            {SECTIONS.map((sec) => (
              <div className="field" key={sec.key}>
                <label htmlFor={`s-${sec.key}`}>{sectionName(sec.key)}</label>
                <textarea id={`s-${sec.key}`} name={`s_${sec.key}`} rows={5} maxLength={20000}
                  defaultValue={sec.key === "rights_obligations" ? v.rightsObligations : v.sections[sec.key] ?? ""} />
              </div>
            ))}
            <div className="field">
              <label htmlFor="s-regional_variants">{sectionName("regional_variants")}</label>
              <textarea id="s-regional_variants" name="s_regional_variants" rows={3} maxLength={20000} defaultValue={v.sections.regional_variants ?? ""} />
            </div>
            <div className="field"><label htmlFor="v-kw">{s.version.fields.keywords}</label><input id="v-kw" name="keywords" defaultValue={v.keywords.join(", ")} /></div>
            <div className="field-row">
              <div className="field"><label htmlFor="v-from">{s.version.fields.validFrom}</label><input id="v-from" type="date" name="validFrom" defaultValue={v.validFrom ?? ""} /></div>
              <div className="field"><label htmlFor="v-to">{s.version.fields.validTo}</label><input id="v-to" type="date" name="validTo" defaultValue={v.validTo ?? ""} /></div>
            </div>
            <div className="field"><label htmlFor="v-change">{s.version.fields.changeSummary}</label><input id="v-change" name="changeSummary" defaultValue={v.changeSummary} maxLength={500} /></div>
            <div className="actions"><button type="submit" className="btn btn-primary">{s.version.save}</button></div>
          </form>
        ) : (
          <>
            {!imported ? <p className="hint">{s.version.readonly}</p> : null}
            <dl className="meta">
              <dt>{s.version.fields.summary}</dt><dd>{v.summary || "—"}</dd>
              <dt>{s.version.fields.legalIssue}</dt><dd>{v.legalIssue || "—"}</dd>
              <dt>{s.version.fields.validFrom}</dt><dd>{day(v.validFrom, locale)}</dd>
              <dt>{s.version.fields.validTo}</dt><dd>{day(v.validTo, locale)}</dd>
              {v.changeSummary ? <><dt>{s.version.fields.changeSummary}</dt><dd>{v.changeSummary}</dd></> : null}
            </dl>
            <div className="prose">
              {SECTIONS.map((sec) => {
                const text = sec.key === "rights_obligations" ? v.rightsObligations : v.sections[sec.key];
                return text ? <div key={sec.key}><h3>{sectionName(sec.key)}</h3><p className="pre">{text}</p></div> : null;
              })}
              {v.sections.regional_variants ? <div><h3>{sectionName("regional_variants")}</h3><p className="pre">{v.sections.regional_variants}</p></div> : null}
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="sources">
        <h2 id="sources">{s.version.citations}</h2>
        {d.citations.length ? (
          <ul className="citation-list">
            {d.citations.map((x) => (
              <li key={`${x.sourceVersionId}-${x.rawSection}-${x.pinpoint}`}>
                <p>
                  <strong>{sectionName(x.section)}</strong> — <Link href={studioHref(locale, "sources", x.sourceId)}>{x.title}</Link>
                  {x.reference ? ` (${x.reference})` : ""}, {x.pinpoint} · {x.versionLabel}, {vLabel(x)}{" "}
                  <span className={`st ${x.isOfficial ? "st-official" : "st-secondary"}`}>{x.isOfficial ? s.version.official : s.version.secondary}</span>{" "}
                  <span className={`st st-v-${x.verification}`}>{s.sources.verifications[x.verification as "verified"] ?? x.verification}</span>
                  {x.sourceStatus !== "active" ? <> <span className="st st-blocking">{s.sources.statuses[x.sourceStatus as "active"] ?? x.sourceStatus}</span></> : null}
                </p>
                <blockquote>{x.excerpt}</blockquote>
                {x.myCheck ? <p className="muted">{fill(s.version.myCheck, { v: s.version.verdicts[x.myCheck as "confirmed"] ?? x.myCheck })}</p> : null}
                {citationsEditable ? (
                  <form action={removeCitationAction} className="inline-form">
                    <Back locale={locale} path={here} />
                    <input type="hidden" name="versionId" value={v.id} /><input type="hidden" name="sourceVersionId" value={x.sourceVersionId} />
                    <input type="hidden" name="section" value={x.rawSection} /><input type="hidden" name="pinpoint" value={x.pinpoint} />
                    <button type="submit" className="btn btn-link btn-sm">{s.version.remove}</button>
                  </form>
                ) : null}
                {v.status === "in_review" && canValidate ? (
                  <form action={checkCitationAction} className="inline-form">
                    <Back locale={locale} path={here} />
                    <input type="hidden" name="versionId" value={v.id} /><input type="hidden" name="sourceVersionId" value={x.sourceVersionId} />
                    <input type="hidden" name="section" value={x.rawSection} /><input type="hidden" name="pinpoint" value={x.pinpoint} />
                    <label htmlFor={`ck-${x.sourceVersionId}-${x.rawSection}-${x.pinpoint}`}>{s.version.checkVerdict}</label>
                    <select id={`ck-${x.sourceVersionId}-${x.rawSection}-${x.pinpoint}`} name="verdict">
                      {(["confirmed", "not_supported", "outdated", "contradiction"] as const).map((k) => <option key={k} value={k}>{s.version.verdicts[k]}</option>)}
                    </select>
                    <input name="comment" maxLength={1000} aria-label={s.version.comment} placeholder={s.version.comment} />
                    <button type="submit" className="btn btn-secondary btn-sm">{s.version.check}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="muted">{s.version.citationsEmpty}</p>}

        {citationsEditable ? (
          citable.length ? (
            <form action={addCitationAction} className="form form-wide panel">
              <h3>{s.version.addCitation}</h3>
              <Back locale={locale} path={here} />
              <input type="hidden" name="versionId" value={v.id} />
              <div className="field">
                <label htmlFor="ci-sv">{s.version.sourceVersion}</label>
                <select id="ci-sv" name="sourceVersionId" required>
                  {citable.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.is_official ? "" : `[${s.version.secondary}] `}{x.title} — {x.label} ({s.sources.verifications[x.verification_status as "verified"] ?? x.verification_status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="ci-sec">{s.version.section}</label>
                <select id="ci-sec" name="section" defaultValue="rule">{CITATION_SECTIONS.map((k) => <option key={k} value={k}>{sectionName(k)}</option>)}</select>
              </div>
              <div className="field"><label htmlFor="ci-pin">{s.version.pinpoint}</label><input id="ci-pin" name="pinpoint" required maxLength={200} /></div>
              <div className="field"><label htmlFor="ci-ex">{s.version.excerpt}</label><textarea id="ci-ex" name="excerpt" required minLength={10} maxLength={4000} rows={4} /></div>
              <button type="submit" className="btn btn-secondary btn-sm">{s.version.cite}</button>
            </form>
          ) : <p className="alert alert-info">{s.version.noSourceVersion} <Link href={studioHref(locale, "sources")}>{s.nav.sources}</Link></p>
        ) : null}

        {d.legacy.length ? (
          <>
            <h3>{s.version.legacy}</h3>
            <ul className="link-list">
              {d.legacy.map((l) => (
                <li key={l.sourceId}>
                  <Link href={studioHref(locale, "sources", l.sourceId)}>{l.title}</Link>{" "}
                  <span className="muted">({s.version.legacyLabel[l.label as "info"] ?? l.label} · {s.sources.kinds[l.kind as "secondary"] ?? l.kind})</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section aria-labelledby="regles">
        <h2 id="regles">{w.nav.rules}</h2>
        <p className="hint">{w.rules.intro}</p>
        {openFlags ? <p className="alert alert-warning" role="note">{w.flags.title} : {openFlags} ({w.flags.open})</p> : null}
        <p><Link className="btn btn-secondary btn-sm" href={studioHref(locale, "regles", id)}>{w.nav.rules}</Link></p>
      </section>

      {!imported ? <Observations locale={locale} s={s} here={here} versionId={id} list={observations} canAnswer={canEdit}
        canRaise={canStudy && !["draft", "writing", "archived"].includes(v.status)} /> : null}

      <section aria-labelledby="etapes" className="panel">
        <h2 id="etapes">{s.version.actions}</h2>
        {v.nextActions.length ? (
          <form action={transitionAction} className="form form-wide">
            <Back locale={locale} path={here} />
            <input type="hidden" name="versionId" value={v.id} />
            <div className="field"><label htmlFor="tr-note">{s.transitionNote}</label><input id="tr-note" name="note" maxLength={500} /></div>
            {v.nextActions.some((to) => to === "published" || to === "archived")
              ? <div className="check"><input type="checkbox" id="tr-confirm" name="confirm" value="1" /><label htmlFor="tr-confirm">{s.transitionConfirm}</label></div> : null}
            <div className="actions">
              {v.nextActions.map((to) => (
                <button key={to} type="submit" name="to" value={to} className={`btn btn-sm ${to === "archived" ? "btn-danger" : to === "published" || to === "validated" ? "btn-primary" : "btn-secondary"}`}>
                  {s.transitions[to]}
                </button>
              ))}
            </div>
          </form>
        ) : <p className="muted">{s.version.noActions}</p>}
      </section>

      {v.status === "source_check" && canReview ? (
        <ReviewForm kind="source_check" title={s.version.sourceCheck} hint={s.version.sourceCheckHint} s={s} locale={locale} here={here} versionId={v.id} />
      ) : null}
      {v.status === "in_review" && canReview ? (
        <ReviewForm kind="legal_review" title={s.version.legalReview} s={s} locale={locale} here={here} versionId={v.id} />
      ) : null}
      {v.status === "in_review" && canValidate ? (
        <ReviewForm kind="legal_validation" title={s.version.legalValidation} s={s} locale={locale} here={here} versionId={v.id} translation={!!v.translationOfId} />
      ) : null}

      <section aria-labelledby="relectures">
        <h2 id="relectures">{s.version.reviews}</h2>
        {d.reviews.length ? (
          <ul className="note-list">
            {d.reviews.map((r) => (
              <li key={r.id} className={r.current ? undefined : "is-stale"}>
                <span className="muted">{dateTime(r.createdAt, locale)} · {r.reviewerName}{r.current ? "" : ` · ${s.version.stale}`}</span>
                <p><strong>{s.version.kinds[r.kind as "source_check"] ?? r.kind}</strong> : {s.version.decisions[r.decision as "approve"] ?? r.decision}</p>
                {r.comment ? <p>{r.comment}</p> : null}
                {r.reservations ? <p><strong>{j.review.reservations}</strong> : {r.reservations}</p> : null}
                {Object.keys(r.checklist ?? {}).length ? (
                  <ul className="inline-list">
                    {Object.entries(r.checklist).map(([k, val]) => <li key={k}>{s.version.checklistItems[k as "clarity"] ?? k} : {val === "ok" ? "✓" : val === "na" ? "—" : "✗"}</li>)}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="muted">{s.version.reviewsEmpty}</p>}
        {d.checks.length ? (
          <>
            <h3>{s.version.citationChecks}</h3>
            <ul className="note-list">
              {d.checks.map((k, i) => (
                <li key={i} className={k.current ? undefined : "is-stale"}>
                  <span className="muted">{dateTime(k.createdAt, locale)} · {k.checkerName}{k.current ? "" : ` · ${s.version.stale}`}</span>
                  <p>{sectionName(k.section)}, {k.pinpoint} : <strong>{s.version.verdicts[k.verdict as "confirmed"] ?? k.verdict}</strong>{k.comment ? ` — ${k.comment}` : ""}</p>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
      {!imported ? <ValidationDossier locale={locale} s={s} list={records} /> : null}
    </div>
  );
}

function ReviewForm({ kind, title, hint, s, locale, here, versionId, translation }: {
  kind: "source_check" | "legal_review" | "legal_validation"; title: string; hint?: string; s: StudioMessages; locale: Locale; here: string; versionId: string; translation?: boolean;
}) {
  return (
    <section aria-labelledby={`rv-${kind}`} className="panel">
      <h2 id={`rv-${kind}`}>{title}</h2>
      {hint ? <p className="hint">{hint}</p> : null}
      <form action={reviewAction} className="form form-wide">
        <Back locale={locale} path={here} />
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="kind" value={kind} />
        {kind === "legal_validation" ? (
          <fieldset className="field checklist">
            <legend>{s.version.checklist}</legend>
            <p className="hint">{s.version.checklistHint}</p>
            {CHECKLIST.map((k) => (
              <div className="check" key={k}>
                {k === "translation_quality" && !translation ? (
                  <><input type="checkbox" id={`c-${k}`} name={`c_${k}`} value="na" defaultChecked /><label htmlFor={`c-${k}`}>{s.version.checklistItems[k]} — {s.version.notApplicable}</label></>
                ) : (
                  <><input type="checkbox" id={`c-${k}`} name={`c_${k}`} value="ok" /><label htmlFor={`c-${k}`}>{s.version.checklistItems[k]}</label></>
                )}
              </div>
            ))}
          </fieldset>
        ) : null}
        <fieldset className="field">
          <legend>{s.version.decision}</legend>
          {(["approve", "request_changes", "reject"] as const).map((dc, i) => (
            <div className="check" key={dc}><input type="radio" id={`d-${kind}-${dc}`} name="decision" value={dc} defaultChecked={i === 0} /><label htmlFor={`d-${kind}-${dc}`}>{s.version.decisions[dc]}</label></div>
          ))}
        </fieldset>
        <div className="field"><label htmlFor={`cm-${kind}`}>{s.version.comment}</label><textarea id={`cm-${kind}`} name="comment" rows={3} maxLength={4000} /></div>
        {kind === "legal_validation" ? <div className="field"><label htmlFor="cm-res">{juristMessages(locale).review.reservations}</label><p className="hint" id="cm-res-h">{juristMessages(locale).review.reservationsHint}</p><textarea id="cm-res" name="reservations" aria-describedby="cm-res-h" rows={2} maxLength={4000} /></div> : null}
        <div className="actions"><button type="submit" className="btn btn-primary btn-sm">{s.version.record}</button></div>
      </form>
    </section>
  );
}
