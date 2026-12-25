import { ForgotForm } from "@/components/auth-forms";
import { lc } from "@/lib/auth";
import { metaTitle, pageSetup } from "@/lib/page";

export const generateMetadata = metaTitle((t) => t.forgot.title);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  return (
    <div className="narrow">
      <h1>{t.forgot.title}</h1>
      <p>{t.forgot.intro}</p>
      {lc().emailsEnabled ? null : <div className="alert alert-info" role="note">{t.common.emailsOff}</div>}
      <ForgotForm t={t} locale={locale} />
    </div>
  );
}
