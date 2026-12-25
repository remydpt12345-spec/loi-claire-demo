import { notFound } from "next/navigation";
import { BODIES_FOR, CREDENTIAL_ACTIONS, CREDENTIAL_EVIDENCE, CREDENTIAL_KINDS, DOCUMENT_KINDS, DOCUMENT_OUTCOMES, EVIDENCE_KINDS, EditorialError, VERIFICATION_ACTIONS, profileCredentials, profileDetail } from "@loi-claire/editorial";
import { Back, Flash, Guard, StudioNav, dateTime, day } from "@/components/studio";
import { juristMessages, networkMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { dateIn, label, studioMeta, studioSetup } from "@/lib/studio";
import { addProfileJurisdictionAction, checkCredentialAction, declareCredentialAction, recordDocumentAction, recordVerificationAction, setParticipationAction } from "../../actions";

export const generateMetadata = studioMeta((s) => s.title);

const UUID = /^[0-9a-f-]{36}$/;

/** Fiche d'un professionnel : déclaration, pièces vues, historique des contrôles, et formulaire de vérification. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["professionnels", id]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const n = networkMessages(locale);
  const search = await searchParams;
  let d;
  try { d = await profileDetail(ctx, id); } catch (e) {
    if (e instanceof EditorialError) return <><StudioNav locale={locale} s={s} current="professionals" access={access} /><div className="alert alert-error" role="alert">{s.notFound}</div></>;
    throw e;
  }
  const here = studioHref(locale, "professionnels", id);
  const creds = await profileCredentials(ctx, id);
  const C = n.cred;
  const T = juristMessages(locale).titles;
  const [title] = await ctx.sql<{ label_key: string; register_url: string | null }[]>`select label_key, register_url from private.v_professional_titles where profile_id = ${id}`;
  const sql = ctx.sql;
  const jurisdictions = d.canManage ? await sql<{ id: string; code: string; names: Record<string, string> }[]>`select id, code, names from content.jurisdictions where country_id = ${d.countryId} order by code` : [];
  const maxDate = dateIn(3 * 365);
  const badge = d.verifiedNow ? "verified" : d.verificationStatus === "verified" ? "expired" : d.verificationStatus;

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="professionals" access={access} />
      <h1>{d.firstName} {d.lastName}</h1>
      <Flash s={s} search={search} />
      <dl className="meta">
        <div><dt>{n.list.function}</dt><dd>{n.fn[d.function]}</dd></div>
        <div><dt>{n.profile.profession}</dt><dd>{n.profession[d.profession as "jurist"] ?? d.profession}</dd></div>
        <div><dt>{n.profile.status}</dt><dd><span className={`st st-pv-${badge}`} data-testid="statut-verification">{n.vstatus[badge as "verified"]}</span></dd></div>
        <div><dt>{T.label}</dt><dd data-testid="titre-affichable">{T.keys[title?.label_key as "other_declared"] ?? "—"}{title?.register_url ? <span className="cell-sub">{T.registerPage} : <a href={title.register_url} rel="noopener noreferrer nofollow" target="_blank">{title.register_url}</a></span> : null}</dd></div>
        <div><dt>{n.profile.expires}</dt><dd>{day(d.verificationExpiresOn, locale)}</dd></div>
        <div><dt>{n.detail.verifiedBy}</dt><dd>{d.verifiedByName ? `${d.verifiedByName} ${n.detail.on} ${day(d.verifiedAt, locale)}` : "—"}</dd></div>
        <div><dt>{n.profile.lastCheck}</dt><dd>{day(d.lastCheckedAt, locale)}</dd></div>
        <div><dt>{n.list.jurisdictions}</dt><dd>{d.jurisdictions.map((j) => label(j.names, locale)).join(", ") || "—"}</dd></div>
        <div><dt>{n.list.languages}</dt><dd>{d.workLanguages.map((l) => l.toUpperCase()).join(", ") || "—"}</dd></div>
        <div><dt>{n.detail.participation}</dt><dd>{n.participation[d.accountStatus]}</dd></div>
      </dl>

      <section className="panel" aria-labelledby="declaration">
        <h2 id="declaration">{n.detail.declared}</h2>
        <dl className="meta">
          <div><dt>{n.detail.qualifications}</dt><dd className="prewrap">{d.declaredQualifications || "—"}</dd></div>
          <div><dt>{n.detail.register}</dt><dd>{d.registerReference || "—"}</dd></div>
          <div><dt>{n.detail.organisation}</dt><dd>{d.organisation || "—"}</dd></div>
          <div><dt>{n.detail.specialties}</dt><dd>{d.specialties.join(", ") || "—"}</dd></div>
          <div><dt>{n.detail.contacts}</dt><dd>{[d.professionalEmail, d.professionalPhone].filter(Boolean).join(" · ") || "—"}</dd></div>
        </dl>
      </section>

      <section aria-labelledby="qualifications" data-testid="qualifications">
        <h2 id="qualifications">{C.title}</h2>
        <p className="hint">{C.help}</p>
        {creds.length ? (
          <ul className="history">{creds.map((c) => (
            <li key={c.id}>
              <strong data-testid="qualification-libelle">{C.label[c.labelKey as keyof typeof C.label] ?? c.labelKey}</strong>
              <span className="cell-sub">{C.body[c.recognitionBody]}{c.specialty ? ` · ${C.specialty} : ${c.specialty}` : ""}{c.territoryNote ? ` · ${C.territory} : ${c.territoryNote}` : ""}{c.registerReference ? ` · ${C.reference} : ${c.registerReference}` : ""}</span>
              {c.verifiedAt ? <span className="cell-sub">{C.verifiedOn} {day(c.verifiedAt, locale)}{c.verifiedByName ? ` (${c.verifiedByName})` : ""} · {C.until} {day(c.validUntil, locale)}{c.evidenceKind ? ` · ${C.evidence[c.evidenceKind as "other"]} : ${c.evidenceReference}` : ""}</span> : null}
              {c.events.length ? <ol>{c.events.map((e, i) => <li key={i}>{C.action[e.action as "note"]} — {e.byName}, {dateTime(e.at, locale)}{e.comment ? ` · ${e.comment}` : ""}</li>)}</ol> : null}
              {d.canVerify ? (
                <form action={checkCredentialAction} className="form form-wide panel">
                  <Back locale={locale} path={here} /><input type="hidden" name="credentialId" value={c.id} />
                  <div className="field"><label htmlFor={`ca-${c.id}`}>{C.check}</label>
                    <select id={`ca-${c.id}`} name="action">{CREDENTIAL_ACTIONS.map((k) => <option key={k} value={k}>{C.action[k]}</option>)}</select></div>
                  <div className="field"><label htmlFor={`ce-${c.id}`}>{n.detail.evidenceKind}</label>
                    <select id={`ce-${c.id}`} name="evidenceKind"><option value="">—</option>{CREDENTIAL_EVIDENCE.map((k) => <option key={k} value={k}>{C.evidence[k]}</option>)}</select></div>
                  <div className="field"><label htmlFor={`cr-${c.id}`}>{n.detail.evidenceRef}</label><input id={`cr-${c.id}`} name="evidenceReference" maxLength={500} /></div>
                  <div className="field"><label htmlFor={`cu-${c.id}`}>{n.detail.registerUrl}</label><input id={`cu-${c.id}`} name="registerUrl" type="url" pattern="https://.*" maxLength={500} /></div>
                  <div className="field"><label htmlFor={`cv-${c.id}`}>{n.detail.validUntil}</label><input id={`cv-${c.id}`} name="validUntil" type="date" max={maxDate} /></div>
                  <div className="field"><label htmlFor={`cc-${c.id}`}>{n.detail.comment}</label><textarea id={`cc-${c.id}`} name="comment" rows={2} maxLength={2000} /></div>
                  <button type="submit" className="btn btn-secondary btn-sm">{C.check}</button>
                </form>
              ) : null}
            </li>
          ))}</ul>
        ) : <p>{C.none}</p>}
        {d.isSelf || d.canManage ? (
          <form action={declareCredentialAction} className="form form-wide panel">
            <h3>{C.declare}</h3>
            <Back locale={locale} path={here} /><input type="hidden" name="profileId" value={d.id} />
            <div className="field"><label htmlFor="cd-kind">{n.detail.kind}</label>
              <select id="cd-kind" name="kind">{CREDENTIAL_KINDS.map((k) => <option key={k} value={k}>{C.kind[k]}</option>)}</select></div>
            <div className="field"><label htmlFor="cd-body">{C.bodyLabel}</label>
              <select id="cd-body" name="recognitionBody">{[...new Set(CREDENTIAL_KINDS.flatMap((k) => BODIES_FOR[k]))].map((b) => <option key={b} value={b}>{C.body[b]}</option>)}</select></div>
            <div className="field"><label htmlFor="cd-spec">{C.specialty}</label><input id="cd-spec" name="specialty" maxLength={200} /></div>
            <div className="field"><label htmlFor="cd-ter">{C.territory}</label><input id="cd-ter" name="territoryNote" maxLength={200} /></div>
            <div className="field"><label htmlFor="cd-ref">{C.reference}</label><input id="cd-ref" name="registerReference" maxLength={300} /></div>
            <div className="field"><label htmlFor="cd-note">{C.note}</label><textarea id="cd-note" name="declaredNote" rows={2} maxLength={2000} /></div>
            <button type="submit" className="btn btn-secondary btn-sm">{C.declare}</button>
          </form>
        ) : null}
      </section>

      <section aria-labelledby="pieces">
        <h2 id="pieces">{n.detail.documents}</h2>
        <p className="hint">{n.detail.required} : {d.requiredEvidence.map((k) => n.doc[k as "identity"]).join(", ")}. {n.detail.requiredHelp}</p>
        {d.documents.length ? (
          <ul>{d.documents.map((x, i) => <li key={i}>{n.doc[x.kind as "identity"]} — {n.docOutcome[x.outcome as "conform"]}{x.description ? ` (${x.description})` : ""} · {n.detail.seenBy} {x.seenByName}, {dateTime(x.seenAt, locale)}</li>)}</ul>
        ) : <p>{n.detail.noDocuments}</p>}
        {d.canVerify ? (
          <form action={recordDocumentAction} className="form form-wide panel">
            <h3>{n.detail.recordDocument}</h3>
            <Back locale={locale} path={here} /><input type="hidden" name="profileId" value={d.id} />
            <div className="field"><label htmlFor="d-kind">{n.detail.kind}</label>
              <select id="d-kind" name="kind">{DOCUMENT_KINDS.map((k) => <option key={k} value={k}>{n.doc[k]}</option>)}</select></div>
            <div className="field"><label htmlFor="d-out">{n.detail.outcome}</label>
              <select id="d-out" name="outcome">{DOCUMENT_OUTCOMES.map((k) => <option key={k} value={k}>{n.docOutcome[k]}</option>)}</select></div>
            <div className="field"><label htmlFor="d-desc">{n.detail.description}</label><input id="d-desc" name="description" maxLength={500} /></div>
            <button type="submit" className="btn btn-secondary btn-sm">{n.detail.recordDocument}</button>
          </form>
        ) : null}
      </section>

      <section aria-labelledby="historique">
        <h2 id="historique">{n.detail.history}</h2>
        {d.events.length ? (
          <ol className="history">{d.events.map((e, i) => (
            <li key={i}><strong>{n.action[e.action as "verify"]}</strong> — {e.byName}, {dateTime(e.at, locale)}
              {e.evidenceKind ? <> · {n.evidence[e.evidenceKind as "other"]} : {e.evidenceReference}</> : null}
              {e.registerUrl ? <> · <a href={e.registerUrl} rel="noopener noreferrer" target="_blank">{e.registerUrl}</a></> : null}
              {e.validUntil ? <> · {n.profile.expires} {day(e.validUntil, locale)}</> : null}
              {e.comment ? <span className="cell-sub">{e.comment}</span> : null}</li>
          ))}</ol>
        ) : <p>{n.detail.noHistory}</p>}
        {d.isSelf ? <p className="alert alert-info">{n.detail.self}</p> : null}
        {d.canVerify ? (
          <form action={recordVerificationAction} className="form form-wide panel">
            <h3>{n.detail.record}</h3>
            <p className="hint">{T.hint}</p>
            <Back locale={locale} path={here} /><input type="hidden" name="profileId" value={d.id} />
            <div className="field"><label htmlFor="v-action">{n.detail.record}</label>
              <select id="v-action" name="action">{VERIFICATION_ACTIONS.map((k) => <option key={k} value={k}>{n.action[k]}</option>)}</select></div>
            <div className="field"><label htmlFor="v-ek">{n.detail.evidenceKind}</label>
              <select id="v-ek" name="evidenceKind"><option value="">—</option>{EVIDENCE_KINDS.map((k) => <option key={k} value={k}>{n.evidence[k]}</option>)}</select></div>
            <div className="field"><label htmlFor="v-ref">{n.detail.evidenceRef}</label><input id="v-ref" name="evidenceReference" maxLength={500} /></div>
            <div className="field"><label htmlFor="v-url">{n.detail.registerUrl}</label><input id="v-url" name="registerUrl" type="url" pattern="https://.*" maxLength={500} /></div>
            <div className="field"><label htmlFor="v-until">{n.detail.validUntil}</label><input id="v-until" name="validUntil" type="date" max={maxDate} /></div>
            <div className="field"><label htmlFor="v-com">{n.detail.comment}</label><textarea id="v-com" name="comment" rows={2} maxLength={2000} /></div>
            <button type="submit" className="btn btn-primary btn-sm">{n.detail.record}</button>
          </form>
        ) : null}
      </section>

      {d.canManage ? (
        <section aria-labelledby="gestion">
          <h2 id="gestion">{n.profile.jurisdictions} · {n.detail.participation}</h2>
          <form action={addProfileJurisdictionAction} className="form inline-form">
            <Back locale={locale} path={here} /><input type="hidden" name="profileId" value={d.id} />
            <label htmlFor="m-j">{n.profile.addJurisdiction}</label>
            <select id="m-j" name="jurisdiction">{jurisdictions.filter((j) => !d.jurisdictions.some((x) => x.id === j.id)).map((j) => <option key={j.id} value={j.id}>{label(j.names, locale)}</option>)}</select>
            <button type="submit" className="btn btn-secondary btn-sm">{n.profile.add}</button>
          </form>
          <form action={setParticipationAction} className="form inline-form">
            <Back locale={locale} path={here} /><input type="hidden" name="profileId" value={d.id} />
            <label htmlFor="m-p">{n.detail.participation}</label>
            <select id="m-p" name="status" defaultValue={d.accountStatus}>{(["active", "paused", "left"] as const).map((x) => <option key={x} value={x}>{n.participation[x]}</option>)}</select>
            <button type="submit" className="btn btn-secondary btn-sm">{n.detail.setParticipation}</button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
