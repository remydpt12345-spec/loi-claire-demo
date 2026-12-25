import Link from "next/link";
import { auditJournal } from "@loi-claire/editorial";
import { Guard, StudioNav, dateTime } from "@/components/studio";
import { workshopMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { studioMeta, studioSetup } from "@/lib/studio";

export const generateMetadata = studioMeta((s) => s.title);

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/**
 * Journal d'audit en lecture seule. Réservé à audit.read sur tout le périmètre (vérifié ici ET dans le service) ;
 * aucune adresse IP ni e-mail : le journal ne les contient qu'en empreinte, qui n'est pas affichée.
 */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["journal"]);
  const w = workshopMessages(locale);
  if (!access.audit) {
    if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
    return (<div className="studio"><StudioNav locale={locale} s={s} current="audit" access={access} /><h1>{w.audit.title}</h1><div className="alert alert-error" role="alert">{w.audit.forbidden}</div></div>);
  }
  const search = await searchParams;
  const f = {
    action: one(search.action)?.slice(0, 80) || undefined, targetType: one(search.cible)?.slice(0, 60) || undefined,
    targetId: one(search.id)?.slice(0, 80) || undefined, before: Number(one(search.avant)) || undefined, limit: 100,
  };
  const rows = await auditJournal(ctx, f);
  const here = studioHref(locale, "journal");
  const older = rows.length === 100 ? `${here}?${new URLSearchParams({ ...(f.action ? { action: f.action } : {}), ...(f.targetType ? { cible: f.targetType } : {}), ...(f.targetId ? { id: f.targetId } : {}), avant: String(rows.at(-1)!.id) })}` : null;
  const a = w.audit;
  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="audit" access={access} />
      <h1>{a.title}</h1>
      <p className="lead">{a.intro}</p>
      <form method="get" action={here} className="filters" role="search">
        <fieldset>
          <legend>{a.filters.legend}</legend>
          <div className="filter-grid">
            <div className="field"><label htmlFor="j-a">{a.filters.action}</label><input id="j-a" name="action" defaultValue={f.action ?? ""} pattern="[a-z_.]*" /></div>
            <div className="field"><label htmlFor="j-c">{a.filters.target}</label><input id="j-c" name="cible" defaultValue={f.targetType ?? ""} /></div>
            <div className="field"><label htmlFor="j-i">{a.filters.targetId}</label><input id="j-i" name="id" defaultValue={f.targetId ?? ""} /></div>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary btn-sm">{a.filters.apply}</button></div>
        </fieldset>
      </form>
      {rows.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={a.title}>
          <table className="data-table" data-testid="journal-audit">
            <thead><tr><th scope="col">{a.when}</th><th scope="col">{a.action}</th><th scope="col">{a.actor}</th><th scope="col">{a.target}</th><th scope="col">{a.details}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{dateTime(r.at, locale)}</td>
                  <td><code>{r.action}</code></td>
                  <td>{r.actorName ?? (r.actorRole ? r.actorRole : a.system)}</td>
                  <td>{r.targetType ? <><code>{r.targetType}</code>{r.targetId ? <span className="cell-sub">{r.targetId}</span> : null}</> : "—"}</td>
                  <td>{Object.keys(r.metadata).length ? <code>{JSON.stringify(r.metadata)}</code> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty-state">{a.empty}</p>}
      {older ? <p><Link href={older}>{a.older}</Link></p> : null}
    </div>
  );
}
