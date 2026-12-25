import Link from "next/link";
import { notFound } from "next/navigation";
import { EditorialError, listAmendments, sourceDetail, sourceProvisions } from "@loi-claire/editorial";
import { Provisions, SourceAmendments, SourceIdentity } from "@/components/jurist";
import { Back, Flash, Guard, StudioNav, dateTime, day } from "@/components/studio";
import { studioHref } from "@/lib/routes";
import { fill, studioMeta, studioSetup } from "@/lib/studio";
import { addSourceVersionAction, setSourceStatusAction, verifySourceVersionAction } from "../../actions";

export const generateMetadata = studioMeta((s) => s.sources.title);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Une source : ses versions (jamais écrasées), leur vérification à quatre yeux, son état, les fiches qui la citent. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["sources", id]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  let d;
  try { d = await sourceDetail(ctx, id); } catch (e) {
    if (e instanceof EditorialError) return (<div className="studio"><StudioNav locale={locale} s={s} current="sources" access={access} /><p className="alert alert-error" role="alert">{s.notFound}</p></div>);
    throw e;
  }
  const src = d.source;
  const here = studioHref(locale, "sources", id);
  const on = typeof search.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.date) && !Number.isNaN(Date.parse(search.date)) ? search.date : null;
  const [provisions, amendments, [country]] = await Promise.all([
    sourceProvisions(ctx, id, on), listAmendments(ctx, { sourceId: id }), ctx.sql<{ country_id: string }[]>`select country_id from content.legal_sources where id = ${id}`,
  ]);

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="sources" access={access} />
      <p><Link href={studioHref(locale, "sources")} className="text-link">← {s.sources.title}</Link></p>
      <h1>{src.title}</h1>
      <Flash s={s} search={search} />
      {!src.isOfficial ? <p className="alert alert-info">{s.version.secondary}</p> : null}

      <section className="panel" aria-labelledby="meta">
        <h2 id="meta">{s.content.metadata}</h2>
        <dl className="meta">
          <dt>{s.sources.kind}</dt><dd><span className={`st ${src.isOfficial ? "st-official" : "st-secondary"}`}>{s.sources.kinds[src.kind as "secondary"] ?? src.kind}</span></dd>
          <dt>{s.sources.publisher}</dt><dd>{src.publisher}</dd>
          <dt>{s.sources.reference}</dt><dd>{src.reference || "—"}</dd>
          <dt>{s.sources.url}</dt><dd><a href={src.url} rel="noopener noreferrer nofollow" target="_blank">{src.url}</a></dd>
          <dt>{s.sources.country}</dt><dd>{src.country}{src.jurisdiction ? ` · ${src.jurisdiction}` : ""}</dd>
          <dt>{s.sources.language}</dt><dd>{src.language}</dd>
          <dt>{s.sources.status}</dt><dd>{s.sources.statuses[src.status as "active"] ?? src.status}</dd>
          <dt>{s.sources.verification}</dt><dd><span className={`st st-v-${src.verification}`}>{s.sources.verifications[src.verification as "verified"] ?? src.verification}</span></dd>
          <dt>{s.sources.lastChecked}</dt><dd>{day(src.lastCheckedAt, locale)}</dd>
          {src.accessNote ? <><dt>{s.sources.accessNote}</dt><dd>{src.accessNote}</dd></> : null}
        </dl>
        {d.canManage ? (
          <form action={setSourceStatusAction} className="inline-form">
            <Back locale={locale} path={here} />
            <input type="hidden" name="sourceId" value={src.id} />
            <label htmlFor="st">{s.sources.changeStatus}</label>
            <select id="st" name="status" defaultValue={src.status}>
              {(["active", "broken_link", "repealed", "superseded"] as const).map((k) => <option key={k} value={k}>{s.sources.statuses[k]}</option>)}
            </select>
            <button type="submit" className="btn btn-secondary btn-sm">{s.version.record}</button>
          </form>
        ) : null}
      </section>

      <SourceIdentity locale={locale} here={here} sourceId={id} authority={src.issuingAuthority} actDate={src.actDate} identifier={src.officialIdentifier} canManage={d.canManage} />

      <section aria-labelledby="versions">
        <h2 id="versions">{s.sources.versions}</h2>
        {d.versions.length ? (
          <ul className="citation-list">
            {d.versions.map((v) => (
              <li key={v.id}>
                <p>
                  <strong>{v.label}</strong> · {v.inForceTo ? fill(s.version.inForce, { from: day(v.inForceFrom, locale), to: day(v.inForceTo, locale) }) : fill(s.version.inForceOpen, { from: day(v.inForceFrom, locale) })}
                  {v.publishedOn ? ` · ${s.sources.publishedOn} ${day(v.publishedOn, locale)}` : ""}{" "}
                  <span className={`st st-v-${v.verification}`}>{s.sources.verifications[v.verification as "verified"] ?? v.verification}</span>{" "}
                  <span className="muted">{fill(s.sources.cited, { n: v.cited })}</span>
                </p>
                {v.excerpt ? <blockquote>{v.excerpt}</blockquote> : null}
                <p className="muted">
                  {dateTime(v.retrievedAt, locale)}{v.verifiedAt ? ` · ${s.sources.verifications.verified} : ${v.verifierName ?? "—"}, ${dateTime(v.verifiedAt, locale)}` : ""}
                  {v.verificationNote ? ` — ${v.verificationNote}` : ""}
                  {v.sha256 ? <> · {s.sources.sha} <code>{v.sha256.slice(0, 12)}…</code></> : null}
                </p>
                {v.verification === "unverified" && d.canVerify ? (
                  v.retrievedByMe ? <p className="hint">{s.sources.retrievedByMe}</p> : (
                    <form action={verifySourceVersionAction} className="inline-form">
                      <Back locale={locale} path={here} />
                      <input type="hidden" name="sourceVersionId" value={v.id} />
                      <label htmlFor={`vs-${v.id}`} className="visually-hidden">{s.sources.verify}</label>
                      <select id={`vs-${v.id}`} name="status">
                        <option value="verified">{s.sources.verifyAs.verified}</option>
                        <option value="disputed">{s.sources.verifyAs.disputed}</option>
                      </select>
                      <input name="note" required minLength={5} maxLength={1000} aria-label={s.sources.verifyNote} placeholder={s.sources.verifyNote} />
                      <button type="submit" className="btn btn-secondary btn-sm">{s.sources.verify}</button>
                    </form>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="alert alert-info">{s.sources.noVersions}</p>}

        {d.canManage ? (
          <form action={addSourceVersionAction} className="form form-wide panel">
            <h3>{s.sources.addVersion}</h3>
            <Back locale={locale} path={here} />
            <input type="hidden" name="sourceId" value={src.id} />
            <div className="field"><label htmlFor="sv-label">{s.sources.versionLabel}</label><input id="sv-label" name="label" required maxLength={200} /></div>
            <div className="field-row">
              <div className="field"><label htmlFor="sv-from">{s.sources.inForceFrom}</label><input id="sv-from" name="inForceFrom" type="date" required /></div>
              <div className="field"><label htmlFor="sv-to">{s.sources.inForceTo}</label><input id="sv-to" name="inForceTo" type="date" /></div>
              <div className="field"><label htmlFor="sv-pub">{s.sources.publishedOn}</label><input id="sv-pub" name="publishedOn" type="date" /></div>
            </div>
            <div className="field"><label htmlFor="sv-ex">{s.sources.excerpt}</label><textarea id="sv-ex" name="excerpt" required minLength={10} maxLength={20000} rows={5} /></div>
            <div className="check"><input type="checkbox" id="sv-close" name="closePrevious" /><label htmlFor="sv-close">{s.sources.closePrevious}</label></div>
            <button type="submit" className="btn btn-secondary btn-sm">{s.sources.addVersion}</button>
          </form>
        ) : null}
      </section>

      <Provisions locale={locale} s={s} here={here} list={provisions} on={on} versions={d.versions} canManage={d.canManage} canVerify={d.canVerify} />
      <SourceAmendments locale={locale} here={here} list={amendments} countryId={country!.country_id} sourceId={id} canManage={d.canManage} canVerify={d.canVerify} />

      <section aria-labelledby="fiches">
        <h2 id="fiches">{s.sources.fiches}</h2>
        {d.fiches.length ? (
          <ul className="link-list">
            {d.fiches.map((f) => <li key={`${f.contentId}-${f.legacy}`}><Link href={studioHref(locale, "fiche", f.contentId)}>{f.slug}</Link>{f.legacy ? <span className="muted"> ({s.sources.legacyLink})</span> : null}</li>)}
          </ul>
        ) : <p className="muted">—</p>}
      </section>
    </div>
  );
}
