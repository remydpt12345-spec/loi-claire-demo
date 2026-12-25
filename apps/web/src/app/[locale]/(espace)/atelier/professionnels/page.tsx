import Link from "next/link";
import { FUNCTIONS, PROFESSIONS, VERIFICATION_STATUSES, listProfiles, networkCounts, teamMembersWithoutProfile } from "@loi-claire/editorial";
import { Back, Flash, Guard, StudioNav, day } from "@/components/studio";
import { networkMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { fill, label, studioMeta, studioSetup } from "@/lib/studio";
import { saveProfileForAction } from "../actions";

export const generateMetadata = studioMeta((s) => s.title);
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** Réseau de professionnels : visible des seules personnes habilitées (professionals.read), limité à leur périmètre. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["professionnels"]);
  if (state !== "ok" || !access.read) return <Guard s={s} state={state === "ok" ? "forbidden" : state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const n = networkMessages(locale);
  const search = await searchParams;
  const status = VERIFICATION_STATUSES.find((x) => x === one(search.statut));
  const fn = FUNCTIONS.find((x) => x === one(search.fonction));
  const [rows, counts] = await Promise.all([listProfiles(ctx, { status, fn }), networkCounts(ctx)]);
  const sql = ctx.sql;
  const countries = await sql<{ id: string; iso2: string; names: Record<string, string> }[]>`select id, iso2, names from content.countries where status = 'active' order by iso2`;
  const withoutProfile = (await Promise.all(countries.map(async (c) => (await teamMembersWithoutProfile(ctx, c.id)).map((m) => ({ ...m, country: c }))))).flat();
  const anyVerified = counts.some((c) => c.verified > 0);
  const here = studioHref(locale, "professionnels");

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="professionals" access={access} />
      <h1>{n.list.title}</h1>
      <p className="lead">{n.list.intro}</p>
      <Flash s={s} search={search} />
      {!anyVerified ? <div className="alert alert-warning" role="status" data-testid="aucun-verifie">{n.list.noneVerified}</div> : null}
      {counts.map((c) => <p key={c.countryId} className="muted">{fill(n.list.counts, { verified: c.verified, pending: c.pending, total: c.total, country: c.iso2 })}</p>)}

      <form method="get" action={here} className="filters" role="search">
        <fieldset>
          <legend>{s.filters.legend}</legend>
          <div className="filter-grid">
            <div className="field"><label htmlFor="f-st">{n.list.status}</label>
              <select id="f-st" name="statut" defaultValue={status ?? ""}><option value="">{n.list.all}</option>{VERIFICATION_STATUSES.map((x) => <option key={x} value={x}>{n.vstatus[x]}</option>)}</select></div>
            <div className="field"><label htmlFor="f-fn">{n.list.function}</label>
              <select id="f-fn" name="fonction" defaultValue={fn ?? ""}><option value="">{n.list.all}</option>{FUNCTIONS.map((x) => <option key={x} value={x}>{n.fn[x]}</option>)}</select></div>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary btn-sm">{s.filters.apply}</button></div>
        </fieldset>
      </form>

      {rows.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={n.list.title}>
          <table className="data-table">
            <thead><tr>
              <th scope="col">{n.list.name}</th><th scope="col">{n.list.function}</th><th scope="col">{n.list.status}</th>
              <th scope="col">{n.list.until}</th><th scope="col">{n.list.jurisdictions}</th><th scope="col">{n.list.languages}</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={studioHref(locale, "professionnels", r.id)}>{r.firstName} {r.lastName}</Link><span className="cell-sub">{r.countryIso2} · {n.profession[r.profession as "jurist"] ?? r.profession}</span></td>
                  <td>{n.fn[r.function]}</td>
                  <td><span className={`st st-pv-${r.verifiedNow ? "verified" : r.verificationStatus === "verified" ? "expired" : r.verificationStatus}`}>{r.verifiedNow ? n.vstatus.verified : r.verificationStatus === "verified" ? n.vstatus.expired : n.vstatus[r.verificationStatus]}</span>
                    {r.accountStatus !== "active" ? <span className="cell-sub">{n.participation[r.accountStatus]}</span> : null}</td>
                  <td>{r.verifiedNow ? day(r.verificationExpiresOn, locale) : "—"}</td>
                  <td>{r.jurisdictions.map((j) => label(j.names, locale)).join(", ") || "—"}</td>
                  <td>{r.workLanguages.map((l) => l.toUpperCase()).join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>{n.list.empty}</p>}

      {withoutProfile.length ? (
        <section aria-labelledby="sans-profil">
          <h2 id="sans-profil">{n.list.withoutProfile}</h2>
          {withoutProfile.map((m) => (
            <form key={`${m.userId}-${m.country.id}`} action={saveProfileForAction} className="form form-wide panel">
              <h3>{m.name} · {m.country.iso2}</h3>
              <Back locale={locale} path={here} />
              <input type="hidden" name="userId" value={m.userId} /><input type="hidden" name="country" value={m.country.id} />
              <div className="field"><label htmlFor={`fn-${m.userId}`}>{n.profile.firstName}</label><input id={`fn-${m.userId}`} name="firstName" required maxLength={100} /></div>
              <div className="field"><label htmlFor={`ln-${m.userId}`}>{n.profile.lastName}</label><input id={`ln-${m.userId}`} name="lastName" required maxLength={100} /></div>
              <div className="field"><label htmlFor={`f-${m.userId}`}>{n.profile.function}</label>
                <select id={`f-${m.userId}`} name="function">{FUNCTIONS.map((f) => <option key={f} value={f}>{n.fn[f]}</option>)}</select></div>
              <div className="field"><label htmlFor={`p-${m.userId}`}>{n.profile.profession}</label>
                <select id={`p-${m.userId}`} name="profession" defaultValue="jurist">{PROFESSIONS.map((f) => <option key={f} value={f}>{n.profession[f]}</option>)}</select></div>
              <button type="submit" className="btn btn-secondary btn-sm">{n.list.createFor}</button>
            </form>
          ))}
        </section>
      ) : null}
    </div>
  );
}
