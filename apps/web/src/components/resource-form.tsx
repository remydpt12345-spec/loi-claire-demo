import { RESOURCE_COSTS, RESOURCE_KINDS, RESOURCE_LANGUAGES, type ResourceRow } from "@loi-claire/editorial";
import type { Locale, WorkshopMessages } from "@/i18n";
import { label } from "@/lib/studio";
import type { FormDraft } from "@/lib/form-draft";

/**
 * Formulaire d'un organisme, en quatre étapes courtes (création et modification). Composant serveur, sans JavaScript :
 * les champs obligatoires sont marqués et contrôlés par le navigateur, puis revérifiés par le service et par la base.
 */
export interface Place { id: string; iso2: string; names: Record<string, string> }
export interface Area { id: string; countryId: string; code: string; names: Record<string, string> }
export interface Domain { slug: string; names: Record<string, string> }

const Req = ({ w }: { w: WorkshopMessages }) => <span className="req"> ({w.required})</span>;
const Opt = ({ w }: { w: WorkshopMessages }) => <span className="opt"> ({w.optional})</span>;

export function ResourceFields({ w, locale, countries, areas, domains, r, prefix = "r" }: {
  w: WorkshopMessages; locale: Locale; countries: Place[] | null; areas: Area[]; domains: Domain[]; r?: ResourceRow; prefix?: string;
}) {
  const o = w.org;
  const id = (k: string) => `${prefix}-${k}`;
  const iso = new Map((countries ?? []).map((c) => [c.id, c.iso2]));
  return (
    <div className="form-steps">
      <fieldset>
        <legend>{o.steps.identity}</legend>
        <p className="hint">{o.steps.identityHelp}</p>
        {countries ? (
          <div className="field"><label htmlFor={id("country")}>{o.fields.country}<Req w={w} /></label>
            <select id={id("country")} name="country" required defaultValue={r?.countryId}>{countries.map((c) => <option key={c.id} value={c.id}>{label(c.names, locale)} ({c.iso2})</option>)}</select></div>
        ) : null}
        <div className="field"><label htmlFor={id("kind")}>{o.fields.kind}<Req w={w} /></label>
          <select id={id("kind")} name="kind" required defaultValue={r?.kind ?? "legal_aid_first_line"}>
            {RESOURCE_KINDS.map((k) => <option key={k} value={k}>{o.kinds[k]}</option>)}
          </select></div>
        <div className="field"><label htmlFor={id("name_fr")}>{o.fields.nameFr}<Req w={w} /></label>
          <input id={id("name_fr")} name="name_fr" required minLength={2} maxLength={200} defaultValue={r?.names.fr ?? ""} /></div>
        <div className="field-row">
          <div className="field"><label htmlFor={id("name_nl")}>{o.fields.nameNl}<Opt w={w} /></label><input id={id("name_nl")} name="name_nl" maxLength={200} defaultValue={r?.names.nl ?? ""} /></div>
          <div className="field"><label htmlFor={id("name_de")}>{o.fields.nameDe}<Opt w={w} /></label><input id={id("name_de")} name="name_de" maxLength={200} defaultValue={r?.names.de ?? ""} /></div>
          <div className="field"><label htmlFor={id("name_en")}>{o.fields.nameEn}<Opt w={w} /></label><input id={id("name_en")} name="name_en" maxLength={200} defaultValue={r?.names.en ?? ""} /></div>
        </div>
      </fieldset>

      <fieldset>
        <legend>{o.steps.missions}</legend>
        <p className="hint">{o.steps.missionsHelp}</p>
        <div className="field"><label htmlFor={id("missions_fr")}>{o.fields.missionsFr}<Req w={w} /></label>
          <textarea id={id("missions_fr")} name="missions_fr" rows={3} required minLength={10} maxLength={1000} defaultValue={r?.missions?.fr ?? ""} /></div>
        <div className="field-row">
          <div className="field"><label htmlFor={id("missions_nl")}>{o.fields.missionsNl}<Opt w={w} /></label><textarea id={id("missions_nl")} name="missions_nl" rows={2} maxLength={1000} defaultValue={r?.missions?.nl ?? ""} /></div>
          <div className="field"><label htmlFor={id("missions_en")}>{o.fields.missionsEn}<Opt w={w} /></label><textarea id={id("missions_en")} name="missions_en" rows={2} maxLength={1000} defaultValue={r?.missions?.en ?? ""} /></div>
        </div>
        <div className="field"><label htmlFor={id("description_fr")}>{o.fields.descriptionFr}<Opt w={w} /></label>
          <textarea id={id("description_fr")} name="description_fr" rows={2} maxLength={1000} defaultValue={r?.description?.fr ?? ""} /></div>
        <div className="field"><label htmlFor={id("jurisdiction")}>{o.fields.jurisdiction}<Opt w={w} /></label>
          <select id={id("jurisdiction")} name="jurisdiction" defaultValue={r?.jurisdictionId ?? ""}>
            <option value="">{o.fields.wholeCountry}</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{label(a.names, locale)}{iso.size ? ` (${iso.get(a.countryId)} · ${a.code})` : ` (${a.code})`}</option>)}
          </select></div>
        <fieldset className="field">
          <legend>{o.fields.domains}</legend>
          <p className="hint">{o.hints.domains}</p>
          <div className="check-grid">
            {domains.map((d) => (
              <label key={d.slug} className="check"><input type="checkbox" name="domains" value={d.slug} defaultChecked={r?.domains.includes(d.slug)} />{label(d.names, locale)}</label>
            ))}
          </div>
        </fieldset>
      </fieldset>

      <fieldset>
        <legend>{o.steps.contact}</legend>
        <p className="hint">{o.steps.contactHelp}</p>
        <div className="field-row">
          <div className="field"><label htmlFor={id("phone")}>{o.fields.phone}<Opt w={w} /></label>
            <input id={id("phone")} name="phone" type="tel" pattern="\+?[0-9 ./()\-]{6,30}" maxLength={30} defaultValue={r?.phone ?? ""} aria-describedby={id("phone-h")} />
            <p className="hint" id={id("phone-h")}>{o.hints.phone}</p></div>
          <div className="field"><label htmlFor={id("email")}>{o.fields.email}<Opt w={w} /></label>
            <input id={id("email")} name="email" type="email" maxLength={200} defaultValue={r?.email ?? ""} /></div>
        </div>
        <div className="field"><label htmlFor={id("postalAddress")}>{o.fields.postalAddress}<Opt w={w} /></label>
          <textarea id={id("postalAddress")} name="postalAddress" rows={2} minLength={5} maxLength={300} defaultValue={r?.postalAddress ?? ""} /></div>
        <fieldset className="field">
          <legend>{o.fields.languages}</legend>
          <div className="check-grid">
            {RESOURCE_LANGUAGES.map((l) => <label key={l} className="check"><input type="checkbox" name="languages" value={l} defaultChecked={r?.languages.includes(l)} />{o.langs[l]}</label>)}
          </div>
        </fieldset>
        <div className="field"><label htmlFor={id("cost")}>{o.fields.cost}<Req w={w} /></label>
          <select id={id("cost")} name="cost" required defaultValue={r?.cost ?? "unknown"}>{RESOURCE_COSTS.map((c) => <option key={c} value={c}>{o.costs[c]}</option>)}</select></div>
      </fieldset>

      <fieldset>
        <legend>{o.steps.source}</legend>
        <p className="hint">{o.steps.sourceHelp}</p>
        <div className="field"><label htmlFor={id("officialUrl")}>{o.fields.officialUrl}<Req w={w} /></label>
          <input id={id("officialUrl")} name="officialUrl" type="url" required pattern="https://.+" maxLength={500} defaultValue={r?.officialUrl ?? ""} aria-describedby={id("url-h")} />
          <p className="hint" id={id("url-h")}>{o.hints.officialUrl}</p></div>
      </fieldset>
    </div>
  );
}

/** Valeurs d'un formulaire refusé (brouillon) superposées aux valeurs enregistrées : rien de ce qui a été tapé n'est perdu. */
export function resourceFromDraft(d: FormDraft | null, base?: ResourceRow): ResourceRow | undefined {
  if (!d) return base;
  const i18n = (k: string) => Object.fromEntries(["fr", "nl", "de", "en"].map((l) => [l, d.get(`${k}_${l}`) ?? ""]).filter(([, v]) => v));
  return {
    ...(base ?? {}),
    countryId: d.get("country") ?? base?.countryId ?? "",
    jurisdictionId: d.get("jurisdiction") || null,
    kind: d.get("kind") ?? base?.kind ?? "legal_aid_first_line",
    names: i18n("name"), missions: i18n("missions"), description: i18n("description"),
    domains: d.all("domains"), languages: d.all("languages"),
    phone: d.get("phone") ?? "", email: d.get("email") ?? "", postalAddress: d.get("postalAddress") ?? "",
    cost: d.get("cost") ?? "unknown", officialUrl: d.get("officialUrl") ?? "",
  } as ResourceRow;
}

export function StateBadge({ state, w }: { state: ResourceRow["state"]; w: WorkshopMessages }) {
  return <span className={`st st-o-${state}`}>{w.org.states[state]}</span>;
}
