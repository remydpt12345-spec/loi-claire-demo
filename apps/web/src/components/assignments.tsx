import Link from "next/link";
import type { AssignmentRow } from "@loi-claire/editorial";
import { networkMessages, type Locale } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { reassignAction, updateAssignmentAction } from "@/app/[locale]/(espace)/atelier/actions";
import { Back, day } from "./studio";

type Person = { userId: string; name: string; verified: boolean };

/**
 * Tableau d'affectations commun à « Mes dossiers », « Affectations » et la page d'une fiche.
 * Les boutons ne sont qu'une commodité : chaque action est revérifiée côté serveur (périmètre, rôle, auto-validation).
 */
export function AssignmentTable({ rows, locale, back, mode, people, testId }: {
  rows: AssignmentRow[]; locale: Locale; back: string; mode: "mine" | "manage"; people?: Map<string, Person[]>; testId?: string;
}) {
  const n = networkMessages(locale);
  const a = n.assign;
  if (!rows.length) return <p>{a.none}</p>;
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={a.title} data-testid={testId}>
      <table className="data-table">
        <thead><tr>
          <th scope="col">{a.fiche}</th><th scope="col">{a.work}</th>{mode === "manage" ? <th scope="col">{a.assignee}</th> : <th scope="col">{a.by}</th>}
          <th scope="col">{a.priority}</th><th scope="col">{a.due}</th><th scope="col">{a.status}</th><th scope="col"><span className="visually-hidden">{a.change}</span></th>
        </tr></thead>
        <tbody>
          {rows.map((r) => {
            const open = r.status === "open" || r.status === "in_progress";
            const candidates = (people?.get(r.id) ?? []).filter((p) => p.userId !== r.assigneeId);
            return (
              <tr key={r.id} className={r.overdue ? "st-late-row" : undefined}>
                <td><Link href={studioHref(locale, "fiche", r.contentId)}>{r.title ?? r.contentSlug}</Link>
                  <span className="cell-sub">{r.countryIso2}{r.versionNo ? ` · ${r.language?.toUpperCase()} v${r.versionNo}` : ` · ${a.noVersion}`}</span>
                  {r.instructions ? <span className="cell-sub prewrap">{r.instructions}</span> : null}</td>
                <td>{a.kinds[r.kind]}</td>
                <td>{mode === "manage" ? r.assigneeName : r.assignedByName}</td>
                <td><span className={`st st-a-p${r.priority}`}>{a.priorities[String(r.priority) as "1"]}</span></td>
                <td>{day(r.dueOn, locale)}{r.overdue ? <> <span className="st st-late">{a.overdue}</span></> : null}</td>
                <td><span className={`st st-a-${r.status}`}>{a.statuses[r.status]}</span></td>
                <td className="actions-cell">
                  {open && mode === "mine" ? (
                    <form action={updateAssignmentAction} className="inline-form">
                      <Back locale={locale} path={back} /><input type="hidden" name="assignmentId" value={r.id} />
                      {r.status === "open" ? <button name="status" value="in_progress" className="btn btn-secondary btn-sm">{a.start}</button> : null}
                      <button name="status" value="done" className="btn btn-primary btn-sm">{a.done}</button>
                    </form>
                  ) : null}
                  {open && mode === "manage" ? (
                    <details className="row-actions">
                      <summary>{a.change}</summary>
                      <form action={updateAssignmentAction} className="form">
                        <Back locale={locale} path={back} /><input type="hidden" name="assignmentId" value={r.id} />
                        <div className="field"><label htmlFor={`pr-${r.id}`}>{a.priority}</label>
                          <select id={`pr-${r.id}`} name="priority" defaultValue={String(r.priority)}>{(["1", "2", "3"] as const).map((p) => <option key={p} value={p}>{a.priorities[p]}</option>)}</select></div>
                        <div className="field"><label htmlFor={`du-${r.id}`}>{a.due}</label><input id={`du-${r.id}`} name="dueOn" type="date" defaultValue={r.dueOn ?? ""} /></div>
                        <button type="submit" className="btn btn-secondary btn-sm">{a.change}</button>
                      </form>
                      {candidates.length ? (
                        <form action={reassignAction} className="form">
                          <Back locale={locale} path={back} /><input type="hidden" name="assignmentId" value={r.id} />
                          <div className="field"><label htmlFor={`ra-${r.id}`}>{a.reassign}</label>
                            <select id={`ra-${r.id}`} name="assignee">{candidates.map((p) => <option key={p.userId} value={p.userId}>{p.name}{p.verified ? ` (${a.verified})` : ""}</option>)}</select></div>
                          <button type="submit" className="btn btn-secondary btn-sm">{a.reassignBtn}</button>
                        </form>
                      ) : null}
                      <form action={updateAssignmentAction}>
                        <Back locale={locale} path={back} /><input type="hidden" name="assignmentId" value={r.id} />
                        <button name="status" value="cancelled" className="btn btn-ghost btn-sm">{a.cancel}</button>
                      </form>
                    </details>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Personnes à qui chaque affectation ouverte peut être réaffectée (mêmes règles que pour une nouvelle affectation). */
export async function reassignCandidates(rows: AssignmentRow[], find: (r: AssignmentRow) => Promise<Person[]>): Promise<Map<string, Person[]>> {
  const open = rows.filter((r) => r.status === "open" || r.status === "in_progress");
  return new Map(await Promise.all(open.map(async (r) => [r.id, await find(r)] as const)));
}
