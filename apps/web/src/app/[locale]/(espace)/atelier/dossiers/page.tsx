import Link from "next/link";
import { myAssignments, myContributions } from "@loi-claire/editorial";
import { AssignmentTable } from "@/components/assignments";
import { Flash, Guard, StudioNav, dateTime } from "@/components/studio";
import { networkMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { fill, studioMeta, studioSetup } from "@/lib/studio";

export const generateMetadata = studioMeta((s) => s.title);

/** « Mes dossiers » : les travaux confiés à la personne connectée et son historique de contributions. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["dossiers"]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const n = networkMessages(locale);
  const search = await searchParams;
  const all = search.tout === "1";
  const [rows, contributions] = await Promise.all([myAssignments(ctx, { includeClosed: all }), myContributions(ctx)]);
  const late = rows.filter((r) => r.overdue).length;
  const here = studioHref(locale, "dossiers");
  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="files" access={access} />
      <h1>{n.files.title}</h1>
      <p className="lead">{n.files.intro}</p>
      <Flash s={s} search={search} />
      {late ? <div className="alert alert-warning" role="status">{fill(n.assign.overdueAlert, { n: late })}</div> : null}
      <section aria-labelledby="travaux">
        <h2 id="travaux">{n.files.mine}</h2>
        <AssignmentTable rows={rows} locale={locale} back={all ? `${here}?tout=1` : here} mode="mine" testId="mes-affectations" />
        {!all ? <p><Link href={`${here}?tout=1`}>{n.files.closed}</Link></p> : null}
      </section>
      <section aria-labelledby="contrib">
        <h2 id="contrib">{n.files.history}</h2>
        {contributions.length ? (
          <ol className="history">{contributions.map((c, i) => (
            <li key={i}>{dateTime(c.at, locale)} — <strong>{n.files.kinds[c.kind as "status"]}</strong>{" "}
              <span className="muted">({c.detail})</span> · <Link href={studioHref(locale, "fiche", c.contentId)}>{c.title ?? "—"}</Link></li>
          ))}</ol>
        ) : <p>{n.files.noHistory}</p>}
      </section>
    </div>
  );
}
