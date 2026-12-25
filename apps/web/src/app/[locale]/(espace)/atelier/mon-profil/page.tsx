import { FUNCTIONS, PROFESSIONS, WORK_LANGUAGES, myProfiles, profileDetail } from "@loi-claire/editorial";
import { mfaSetupRequired } from "@loi-claire/auth";
import { Back, Flash, Guard, StudioNav, day } from "@/components/studio";
import { networkMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { label, studioMeta, studioSetup } from "@/lib/studio";
import { addProfileJurisdictionAction, saveOwnProfileAction, setParticipationAction } from "../actions";

export const generateMetadata = studioMeta((s) => s.title);

const LANG_NAMES: Record<string, string> = { fr: "Français", nl: "Nederlands", en: "English", de: "Deutsch" };

/**
 * Profil professionnel de la personne connectée : sa DÉCLARATION. Accessible à tout membre de l'équipe, y compris
 * à un relecteur dont le rôle attend la vérification (sinon il ne pourrait jamais la demander).
 */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, me, ctx, access } = await studioSetup(params, ["mon-profil"]);
  const n = networkMessages(locale);
  const p = me.principal;
  const team = p.grants.some((g) => g.internal) || p.awaitingVerification.length > 0;
  if (!team) return <Guard s={s} state="forbidden" locale={locale} mfaLabel={t.account.mfaActivate} />;
  if (mfaSetupRequired(p) || (p.awaitingVerification.length && !p.twoFactorEnabled)) return <Guard s={s} state="mfa" locale={locale} mfaLabel={t.account.mfaActivate} />;
  const search = await searchParams;
  const sql = ctx.sql;
  const countryIds = [...new Set([...p.grants.map((g) => g.countryId), ...p.awaitingVerification.map((a) => a.countryId)].filter((x): x is string => !!x))];
  const global = p.grants.some((g) => g.scope === "global");
  const countries = await sql<{ id: string; iso2: string; names: Record<string, string> }[]>`
    select id, iso2, names from content.countries where ${global ? sql`true` : countryIds.length ? sql`id in ${sql(countryIds)}` : sql`false`} order by iso2`;
  const profiles = await myProfiles(ctx);
  const details = await Promise.all(profiles.map((x) => profileDetail(ctx, x.id)));
  const jurisdictions = countries.length
    ? await sql<{ id: string; country_id: string; code: string; names: Record<string, string> }[]>`select id, country_id, code, names from content.jurisdictions where country_id in ${sql(countries.map((c) => c.id))} order by code`
    : [];
  const here = studioHref(locale, "mon-profil");
  const missing = countries.filter((c) => !profiles.some((x) => x.countryId === c.id));

  const form = (d: (typeof details)[number] | null, countryId: string) => (
    <form action={saveOwnProfileAction} className="form form-wide panel">
      <Back locale={locale} path={here} />
      <input type="hidden" name="country" value={countryId} />
      <div className="field"><label htmlFor={`fn-${countryId}`}>{n.profile.firstName}</label><input id={`fn-${countryId}`} name="firstName" required maxLength={100} defaultValue={d?.firstName ?? ""} autoComplete="given-name" /></div>
      <div className="field"><label htmlFor={`ln-${countryId}`}>{n.profile.lastName}</label><input id={`ln-${countryId}`} name="lastName" required maxLength={100} defaultValue={d?.lastName ?? ""} autoComplete="family-name" /></div>
      <div className="field"><label htmlFor={`f-${countryId}`}>{n.profile.function}</label>
        <select id={`f-${countryId}`} name="function" defaultValue={d?.function ?? "legal_writer"}>{FUNCTIONS.map((f) => <option key={f} value={f}>{n.fn[f]}</option>)}</select></div>
      <div className="field"><label htmlFor={`p-${countryId}`}>{n.profile.profession}</label>
        <select id={`p-${countryId}`} name="profession" defaultValue={d?.profession ?? "jurist"}>{PROFESSIONS.map((f) => <option key={f} value={f}>{n.profession[f]}</option>)}</select></div>
      <div className="field"><label htmlFor={`q-${countryId}`}>{n.profile.qualifications}</label>
        <textarea id={`q-${countryId}`} name="qualifications" rows={3} maxLength={3000} defaultValue={d?.declaredQualifications ?? ""} aria-describedby={`qh-${countryId}`} />
        <p id={`qh-${countryId}`} className="hint">{n.profile.qualificationsHelp}</p></div>
      <div className="field"><label htmlFor={`r-${countryId}`}>{n.profile.register}</label><input id={`r-${countryId}`} name="register" maxLength={300} defaultValue={d?.registerReference ?? ""} /></div>
      <div className="field"><label htmlFor={`o-${countryId}`}>{n.profile.organisation}</label><input id={`o-${countryId}`} name="organisation" maxLength={200} defaultValue={d?.organisation ?? ""} autoComplete="organization" /></div>
      <div className="field"><label htmlFor={`sp-${countryId}`}>{n.profile.specialties}</label><input id={`sp-${countryId}`} name="specialties" maxLength={1000} defaultValue={d?.specialties.join(", ") ?? ""} /></div>
      <fieldset className="field"><legend>{n.profile.languages}</legend>
        <div className="checks">{WORK_LANGUAGES.map((l) => (
          <label key={l} className="check"><input type="checkbox" name="languages" value={l} defaultChecked={d?.workLanguages.includes(l)} /> <span lang={l}>{LANG_NAMES[l]}</span></label>
        ))}</div></fieldset>
      <p className="hint">{n.profile.contactHelp}</p>
      <div className="field"><label htmlFor={`e-${countryId}`}>{n.profile.proEmail}</label><input id={`e-${countryId}`} name="proEmail" type="email" maxLength={200} defaultValue={d?.professionalEmail ?? ""} /></div>
      <div className="field"><label htmlFor={`t-${countryId}`}>{n.profile.proPhone}</label><input id={`t-${countryId}`} name="proPhone" type="tel" maxLength={25} defaultValue={d?.professionalPhone ?? ""} /></div>
      <button type="submit" className="btn btn-primary btn-sm">{n.profile.save}</button>
    </form>
  );

  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="profile" access={access} />
      <h1>{n.profile.title}</h1>
      <p className="lead">{n.profile.intro}</p>
      <Flash s={s} search={search} />
      {p.awaitingVerification.length ? (
        <div className="alert alert-warning" role="status">
          {n.profile.awaiting} {p.awaitingVerification.map((a) => `${n.fn[a.role as "legal_reviewer"] ?? a.role} (${countries.find((c) => c.id === a.countryId)?.iso2 ?? "—"})`).join(", ")}
        </div>
      ) : null}
      {!profiles.length ? <p>{n.profile.none}</p> : null}

      {details.map((d) => (
        <section key={d.id} className="panel" aria-labelledby={`h-${d.id}`}>
          <h2 id={`h-${d.id}`}>{label(countries.find((c) => c.id === d.countryId)?.names, locale) || d.countryIso2}</h2>
          <dl className="meta">
            <div><dt>{n.profile.status}</dt><dd><span className={`st st-pv-${d.verifiedNow ? "verified" : d.verificationStatus}`}>{n.vstatus[d.verificationStatus]}</span></dd></div>
            <div><dt>{n.profile.expires}</dt><dd>{day(d.verificationExpiresOn, locale)}</dd></div>
            <div><dt>{n.profile.lastCheck}</dt><dd>{day(d.lastCheckedAt, locale)}</dd></div>
            <div><dt>{n.profile.jurisdictions}</dt><dd>{d.jurisdictions.map((j) => label(j.names, locale)).join(", ") || "—"}</dd></div>
            <div><dt>{n.detail.participation}</dt><dd>{n.participation[d.accountStatus]}</dd></div>
          </dl>
          {form(d, d.countryId)}
          {d.verificationStatus === "declared" || d.verificationStatus === "under_review" ? (
            <form action={addProfileJurisdictionAction} className="form inline-form">
              <Back locale={locale} path={here} />
              <input type="hidden" name="profileId" value={d.id} />
              <div className="field"><label htmlFor={`j-${d.id}`}>{n.profile.addJurisdiction}</label>
                <select id={`j-${d.id}`} name="jurisdiction">{jurisdictions.filter((j) => j.country_id === d.countryId && !d.jurisdictions.some((x) => x.id === j.id)).map((j) => <option key={j.id} value={j.id}>{label(j.names, locale)}</option>)}</select></div>
              <button type="submit" className="btn btn-secondary btn-sm">{n.profile.add}</button>
            </form>
          ) : null}
          {d.accountStatus !== "left" ? (
            <form action={setParticipationAction} className="form inline-form">
              <Back locale={locale} path={here} />
              <input type="hidden" name="profileId" value={d.id} /><input type="hidden" name="status" value="left" />
              <button type="submit" className="btn btn-ghost btn-sm">{n.profile.leave}</button>
            </form>
          ) : null}
        </section>
      ))}

      {missing.map((c) => (
        <section key={c.id} aria-labelledby={`new-${c.id}`}>
          <h2 id={`new-${c.id}`}>{label(c.names, locale)} ({c.iso2})</h2>
          {form(null, c.id)}
        </section>
      ))}
    </div>
  );
}
