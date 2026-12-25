import Link from "next/link";
import { notFound } from "next/navigation";
import { ASSIGNMENT_KINDS, EditorialError, MANUAL_ALERTS, assignablePeople, contentAssignments, contentDetail, contentSuspension, networkAccess } from "@loi-claire/editorial";
import { Suspension } from "@/components/jurist";
import { AssignmentTable, reassignCandidates } from "@/components/assignments";
import { networkMessages } from "@/i18n";
import { Back, Flash, Guard, StatusBadge, StudioNav, dateTime, day } from "@/components/studio";
import { studioHref } from "@/lib/routes";
import { dateIn, fill, label, studioMeta, studioSetup } from "@/lib/studio";
import type { StudioMessages } from "@/i18n";
import { addNoteAction, createAssignmentAction, createVersionAction, raiseAlertAction, resolveAlertAction } from "../../actions";

export const generateMetadata = studioMeta((s) => s.content.metadata);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Fiche : métadonnées, versions par langue, nouvelles versions et traductions, alertes, notes internes, historique. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["fiche", id]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  let c;
  try { c = await contentDetail(ctx, id); } catch (e) {
    if (e instanceof EditorialError) return (<div className="studio"><StudioNav locale={locale} s={s} current="other" access={access} /><p className="alert alert-error" role="alert">{s.notFound}</p></div>);
    throw e;
  }
  const [cat] = await ctx.sql<{ names: Record<string, string> }[]>`select names from content.legal_categories where id = ${c.categoryId}`;
  const languages = (await ctx.sql<{ language_code: string }[]>`select language_code from content.country_languages where country_id = ${c.countryId} order by 1`).map((l) => l.language_code);
  const here = studioHref(locale, "fiche", id);
  const byLang = new Map<string, typeof c.versions>();
  for (const v of c.versions) byLang.set(v.language, [...(byLang.get(v.language) ?? []), v]);
  const vno = new Map(c.versions.map((v) => [v.id, `${v.language.toUpperCase()} v${v.versionNo}`]));
  const reference = c.versions.filter((v) => v.language === "fr" && v.status !== "archived");
  const n = networkMessages(locale);
  const suspension = await contentSuspension(ctx, id);
  const asg = await contentAssignments(ctx, id);
  const canAssign = networkAccess(ctx).assign;
  const pool = canAssign ? await Promise.all(ASSIGNMENT_KINDS.map(async (k) => [k, await assignablePeople(ctx, id, k)] as const)) : [];
  const people = canAssign ? await reassignCandidates(asg.rows, (r) => assignablePeople(ctx, id, r.kind, r.versionId)) : undefined;
  const maxDue = dateIn(365);
  const title = c.versions.find((v) => v.status === "published")?.title ?? c.versions[0]?.title ?? c.slug;

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="other" access={access} />
      <p><Link href={studioHref(locale)} className="text-link">← {s.nav.back}</Link></p>
      <h1>{title}</h1>
      <Flash s={s} search={search} />

      <section aria-labelledby="meta" className="panel">
        <h2 id="meta">{s.content.metadata}</h2>
        <dl className="meta">
          <dt>{s.content.id}</dt><dd><code>{c.id}</code></dd>
          <dt>{s.content.slug}</dt><dd><code>{c.slug}</code></dd>
          <dt>{s.content.country}</dt><dd>{c.country}</dd>
          <dt>{s.content.category}</dt><dd>{label(cat?.names, locale)}{c.subcategory ? ` · ${c.subcategory}` : ""}</dd>
          <dt>{s.content.priority}</dt><dd>{s.priorities[String(c.priority) as "1"]}</dd>
          <dt>{s.content.jurisdictions}</dt><dd>{c.jurisdictions.map((j) => `${label(j.names, locale)} (${j.code})`).join(", ") || "—"}</dd>
          <dt>{s.content.territories}</dt><dd>{c.territories.map((x) => label(x.names, locale)).join(", ") || "—"}</dd>
          <dt>{s.content.reviewFrequency}</dt><dd>{c.reviewFrequencyMonths} {s.content.months}</dd>
          <dt>{s.content.created}</dt><dd>{day(c.createdAt, locale)}</dd>
        </dl>
      </section>

      <Suspension locale={locale} here={here} contentId={id} state={suspension} />

      <section aria-labelledby="versions">
        <h2 id="versions">{s.content.versions}</h2>
        {[...byLang.entries()].map(([lang, list]) => (
          <div key={lang} className="table-wrap" tabIndex={0} role="region" aria-label={s.langNames[lang as "fr"] ?? lang}>
            <table className="data-table">
              <caption>{s.langNames[lang as "fr"] ?? lang}</caption>
              <thead><tr>
                <th scope="col">{s.table.version}</th><th scope="col">{s.table.status}</th><th scope="col">{s.content.author}</th>
                <th scope="col">{s.content.reviewer}</th><th scope="col">{s.content.validator}</th><th scope="col">{s.content.publishedAt}</th>
                <th scope="col">{s.content.verifiedAt}</th><th scope="col">{s.content.reviewDue}</th>
              </tr></thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link href={studioHref(locale, "version", v.id)}>v{v.versionNo} — {v.title}</Link>
                      <span className="cell-sub">
                        {v.translationOfId ? fill(s.content.translationOf, { n: vno.get(v.translationOfId) ?? "?" }) : null}
                        {v.basedOnId ? fill(s.content.basedOn, { n: vno.get(v.basedOnId) ?? "?" }) : null}
                      </span>
                    </td>
                    <td><StatusBadge status={v.status} s={s} imported={v.origin === "import_v1"} /></td>
                    <td>{v.authorName ?? (v.origin === "import_v1" ? s.content.system : "—")}</td>
                    <td>{v.reviewerName ?? "—"}</td>
                    <td>{v.validatorName ? `${v.validatorName}, ${day(v.validatedAt, locale)}` : "—"}</td>
                    <td>{day(v.publishedAt, locale)}</td>
                    <td>{day(v.verifiedAt, locale)}</td>
                    <td>{day(v.reviewDueAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        {c.canCreateVersion && c.versions.length ? (
          <div className="split-forms">
            <form action={createVersionAction} className="form panel">
              <h3>{s.content.newVersion}</h3>
              <p className="hint">{s.content.newVersionHint}</p>
              <Back locale={locale} path={here} />
              <input type="hidden" name="contentId" value={c.id} />
              <input type="hidden" name="kind" value="version" />
              <div className="field">
                <label htmlFor="nv-from">{s.content.fromVersion}</label>
                <select id="nv-from" name="from">{c.versions.map((v) => <option key={v.id} value={v.id}>{vno.get(v.id)} — {s.status[v.status]}</option>)}</select>
              </div>
              <div className="field">
                <label htmlFor="nv-lang">{s.content.language}</label>
                <select id="nv-lang" name="language">{languages.map((l) => <option key={l} value={l}>{s.langNames[l as "fr"] ?? l}</option>)}</select>
              </div>
              <div className="field"><label htmlFor="nv-sum">{s.content.changeSummary}</label><input id="nv-sum" name="changeSummary" maxLength={500} /></div>
              <button type="submit" className="btn btn-secondary btn-sm">{s.content.create}</button>
            </form>
            {reference.length && languages.some((l) => l !== "fr") ? (
              <form action={createVersionAction} className="form panel">
                <h3>{s.content.newTranslation}</h3>
                <p className="hint">{s.content.translationHint}</p>
                <Back locale={locale} path={here} />
                <input type="hidden" name="contentId" value={c.id} />
                <input type="hidden" name="kind" value="translation" />
                <div className="field">
                  <label htmlFor="tr-from">{s.content.fromVersion}</label>
                  <select id="tr-from" name="from">{reference.map((v) => <option key={v.id} value={v.id}>{vno.get(v.id)} — {s.status[v.status]}</option>)}</select>
                </div>
                <div className="field">
                  <label htmlFor="tr-lang">{s.content.language}</label>
                  <select id="tr-lang" name="language">{languages.filter((l) => l !== "fr").map((l) => <option key={l} value={l}>{s.langNames[l as "fr"] ?? l}</option>)}</select>
                </div>
                <button type="submit" className="btn btn-secondary btn-sm">{s.content.create}</button>
              </form>
            ) : null}
          </div>
        ) : null}
      </section>

      <section aria-labelledby="affectations">
        <h2 id="affectations">{n.assign.title}</h2>
        <p className="hint">{n.assign.intro}</p>
        <AssignmentTable rows={asg.rows} locale={locale} back={here} mode={canAssign ? "manage" : "mine"} people={people} testId="affectations-fiche" />
        {canAssign ? (
          <form action={createAssignmentAction} className="form form-wide panel">
            <h3>{n.assign.new}</h3>
            <Back locale={locale} path={here} />
            <input type="hidden" name="contentId" value={c.id} />
            {pool.some(([, p]) => p.length) ? (
              <>
                <div className="field"><label htmlFor="as-t">{n.assign.work} · {n.assign.assignee}</label>
                  <select id="as-t" name="target" required>{pool.filter(([, p]) => p.length).map(([k, p]) => (
                    <optgroup key={k} label={n.assign.kinds[k]}>{p.map((x) => <option key={x.userId} value={`${k}:${x.userId}`}>{n.assign.kinds[k]} — {x.name}{x.verified ? ` (${n.assign.verified})` : ""}</option>)}</optgroup>
                  ))}</select></div>
                <div className="field"><label htmlFor="as-v">{n.assign.version}</label>
                  <select id="as-v" name="versionId"><option value="">{n.assign.noVersion}</option>{c.versions.filter((v) => v.status !== "archived").map((v) => <option key={v.id} value={v.id}>{vno.get(v.id)}</option>)}</select></div>
                <div className="field"><label htmlFor="as-p">{n.assign.priority}</label>
                  <select id="as-p" name="priority" defaultValue="2">{(["1", "2", "3"] as const).map((p) => <option key={p} value={p}>{n.assign.priorities[p]}</option>)}</select></div>
                <div className="field"><label htmlFor="as-d">{n.assign.due}</label><input id="as-d" name="dueOn" type="date" max={maxDue} /></div>
                <div className="field"><label htmlFor="as-i">{n.assign.instructions}</label><textarea id="as-i" name="instructions" rows={2} maxLength={2000} /></div>
                <button type="submit" className="btn btn-secondary btn-sm">{n.assign.assignBtn}</button>
              </>
            ) : <p>{n.assign.nobody}</p>}
          </form>
        ) : null}
        {asg.history.length ? (
          <details className="dossier">
            <summary>{n.assign.history}</summary>
            <ol className="history">{asg.history.map((h, i) => (
              <li key={i}><span className="muted">{dateTime(h.at, locale)}</span> <strong>{n.assign.events[h.action as "created"] ?? h.action}</strong> · {h.byName}</li>
            ))}</ol>
          </details>
        ) : null}
      </section>

      <section aria-labelledby="alertes">
        <h2 id="alertes">{s.content.alerts}</h2>
        {c.alerts.length ? (
          <ul className="alert-list">
            {c.alerts.map((a) => (
              <li key={a.id} className={a.blocking && !a.resolvedAt ? "is-blocking" : undefined}>
                <strong>{s.alertKinds[a.kind as keyof StudioMessages["alertKinds"]] ?? a.kind}</strong>
                {a.blocking ? <span className="st st-blocking">{s.table.blocking}</span> : null}{" "}
                <span>{a.details}</span>{" "}
                <span className="muted">{a.versionId ? `${vno.get(a.versionId)} · ` : ""}{day(a.raisedAt, locale)}</span>
                {a.resolvedAt ? <p className="muted">{s.content.resolved} {day(a.resolvedAt, locale)} — {a.resolution}</p>
                  : c.canResolve ? (
                    <form action={resolveAlertAction} className="inline-form">
                      <Back locale={locale} path={here} />
                      <input type="hidden" name="alertId" value={a.id} />
                      <label className="visually-hidden" htmlFor={`res-${a.id}`}>{s.content.resolution}</label>
                      <input id={`res-${a.id}`} name="resolution" required minLength={5} maxLength={1000} placeholder={s.content.resolution} />
                      <button type="submit" className="btn btn-secondary btn-sm">{s.content.resolve}</button>
                    </form>
                  ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="muted">{s.dashboard.alertsEmpty}</p>}
        {c.canFlag ? (
          <form action={raiseAlertAction} className="form panel">
            <h3>{s.content.raise}</h3>
            <Back locale={locale} path={here} />
            <input type="hidden" name="contentId" value={c.id} />
            <div className="field">
              <label htmlFor="al-kind">{s.content.alertKind}</label>
              <select id="al-kind" name="kind">{MANUAL_ALERTS.map((k) => <option key={k} value={k}>{s.alertKinds[k]}</option>)}</select>
            </div>
            <div className="field">
              <label htmlFor="al-v">{s.table.version}</label>
              <select id="al-v" name="versionId"><option value="">—</option>{c.versions.map((v) => <option key={v.id} value={v.id}>{vno.get(v.id)}</option>)}</select>
            </div>
            <div className="field"><label htmlFor="al-d">{s.content.alertDetails}</label><textarea id="al-d" name="details" required minLength={5} maxLength={2000} rows={3} /></div>
            <div className="check"><input type="checkbox" id="al-b" name="blocking" /><label htmlFor="al-b">{s.content.blocking}</label></div>
            <button type="submit" className="btn btn-secondary btn-sm">{s.content.raise}</button>
          </form>
        ) : null}
      </section>

      <section aria-labelledby="notes">
        <h2 id="notes">{s.content.notes}</h2>
        <p className="hint">{s.content.notesHint}</p>
        <form action={addNoteAction} className="form">
          <Back locale={locale} path={here} />
          <input type="hidden" name="contentId" value={c.id} />
          <div className="field"><label htmlFor="note">{s.content.noteLabel}</label><textarea id="note" name="body" required minLength={2} maxLength={5000} rows={3} /></div>
          <button type="submit" className="btn btn-secondary btn-sm">{s.content.addNote}</button>
        </form>
        {c.notes.length ? (
          <ul className="note-list">
            {c.notes.map((n) => (
              <li key={n.id}><span className="muted">{dateTime(n.createdAt, locale)} · {n.authorName ?? s.content.system}{n.versionId ? ` · ${vno.get(n.versionId)}` : ""}</span><p>{n.body}</p></li>
            ))}
          </ul>
        ) : <p className="muted">{s.content.noNotes}</p>}
      </section>

      <section aria-labelledby="hist">
        <h2 id="hist">{s.content.history}</h2>
        {c.events.length ? (
          <ol className="history">
            {c.events.map((e) => (
              <li key={e.id}>
                <span className="muted">{dateTime(e.at, locale)}</span>{" "}
                <strong>{s.events[e.kind as keyof StudioMessages["events"]] ?? e.kind}</strong>
                {e.versionId ? ` · ${vno.get(e.versionId) ?? ""}` : ""}
                {e.from && e.to ? ` · ${s.status[e.from as "draft"] ?? e.from} → ${s.status[e.to as "draft"] ?? e.to}` : e.to ? ` · ${s.status[e.to as "draft"] ?? e.to}` : ""}
                {` · ${e.actorName ?? s.content.system}`}
                {e.note ? <span className="cell-sub">« {e.note} »</span> : null}
              </li>
            ))}
          </ol>
        ) : <p className="muted">{s.content.noHistory}</p>}
      </section>
    </div>
  );
}
