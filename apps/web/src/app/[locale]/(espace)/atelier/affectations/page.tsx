import Link from "next/link";
import { assignablePeople, assignmentBoard } from "@loi-claire/editorial";
import { AssignmentTable, reassignCandidates } from "@/components/assignments";
import { Flash, Guard, StudioNav } from "@/components/studio";
import { networkMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { fill, studioMeta, studioSetup } from "@/lib/studio";

export const generateMetadata = studioMeta((s) => s.title);
const TABS = ["open", "overdue", "closed"] as const;

/** Vue d'organisation des affectations (assignments.manage), limitée au périmètre de la personne. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["affectations"]);
  if (state !== "ok" || !access.assign) return <Guard s={s} state={state === "ok" ? "forbidden" : state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const n = networkMessages(locale);
  const search = await searchParams;
  const tab = TABS.find((x) => x === search.vue) ?? "open";
  const [rows, overdue] = await Promise.all([assignmentBoard(ctx, { status: tab }), tab === "overdue" ? null : assignmentBoard(ctx, { status: "overdue" })]);
  const late = overdue ? overdue.length : rows.length;
  const people = await reassignCandidates(rows, (r) => assignablePeople(ctx, r.contentId, r.kind, r.versionId));
  const here = studioHref(locale, "affectations");
  const back = tab === "open" ? here : `${here}?vue=${tab}`;
  const tabLabel = { open: n.assign.open, overdue: n.assign.late, closed: n.assign.closed };
  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="assignments" access={access} />
      <h1>{n.assign.title}</h1>
      <p className="lead">{n.assign.intro}</p>
      <Flash s={s} search={search} />
      {late ? <div className="alert alert-warning" role="status" data-testid="alerte-retard">{fill(n.assign.overdueAlert, { n: late })}</div> : null}
      <nav aria-label={n.assign.title} className="tabs"><ul>
        {TABS.map((x) => <li key={x}><Link href={x === "open" ? here : `${here}?vue=${x}`} aria-current={x === tab ? "page" : undefined}>{tabLabel[x]}</Link></li>)}
      </ul></nav>
      <AssignmentTable rows={rows} locale={locale} back={back} mode="manage" people={people} testId="tableau-affectations" />
    </div>
  );
}
