import Link from "next/link";
import { ResendVerification } from "@/components/auth-forms";
import { metaTitle, pageSetup } from "@/lib/page";
import { href } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.verify.title);

/** Page d'arrivée après le lien de confirmation (Better Auth y redirige, avec ?error=… si le lien est invalide). */
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale, t } = await pageSetup(params);
  const { error } = await searchParams;
  return (
    <div className="narrow">
      <h1>{t.verify.title}</h1>
      {error ? (
        <>
          <div className="alert alert-error" role="alert">{t.verify.bad}</div>
          <ResendVerification t={t} locale={locale} />
        </>
      ) : (
        <div className="alert alert-ok" role="status">{t.verify.ok} <Link href={href(locale, "signIn")}>{t.signIn.title}</Link></div>
      )}
    </div>
  );
}
