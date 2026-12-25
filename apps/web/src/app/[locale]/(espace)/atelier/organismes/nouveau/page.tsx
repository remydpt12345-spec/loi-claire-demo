import { Back, Flash, Guard, StudioNav } from "@/components/studio";
import { ResourceFields, resourceFromDraft } from "@/components/resource-form";
import { readDraft } from "@/lib/form-draft";
import { workshopMessages } from "@/i18n";
import { resourcePlaces } from "@/lib/organisms";
import { studioHref } from "@/lib/routes";
import { studioMeta, studioSetup } from "@/lib/studio";
import { createResourceAction } from "../../actions";

export const generateMetadata = studioMeta((s) => s.title);

/** Saisie d'un nouvel organisme : quatre étapes courtes ; il naît brouillon, jamais visible du public. */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["organismes", "nouveau"]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const w = workshopMessages(locale);
  const places = await resourcePlaces(ctx);
  const search = await searchParams;
  const here = studioHref(locale, "organismes", "nouveau");
  const draft = resourceFromDraft(await readDraft(here, "organisme", search));
  return (
    <div className="studio">
      <StudioNav locale={locale} s={s} current="organisms" access={access} />
      <h1>{w.org.newTitle}</h1>
      <p className="lead">{w.org.newIntro}</p>
      <Flash s={s} search={search} />
      {places.countries.length ? (
        <form action={createResourceAction} className="form form-wide">
          <Back locale={locale} path={here} /><input type="hidden" name="_form" value="organisme" />
          <ResourceFields w={w} locale={locale} countries={places.countries} areas={places.areas} domains={places.domains} r={draft} prefix="n" />
          <div className="actions"><button type="submit" className="btn btn-primary">{w.org.create}</button></div>
        </form>
      ) : <div className="alert alert-error" role="alert">{s.forbidden}</div>}
    </div>
  );
}
