import Link from "next/link";
import { ResetForm } from "@/components/auth-forms";
import { metaTitle, pageSetup } from "@/lib/page";
import { href } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.reset.title, { referrer: "no-referrer" });

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale, t } = await pageSetup(params);
  const { token, error } = await searchParams;
  const valid = typeof token === "string" && /^[A-Za-z0-9_-]{8,200}$/.test(token) && !error;
  return (
    <div className="narrow">
      <h1>{t.reset.title}</h1>
      {valid ? <ResetForm t={t} locale={locale} token={token!} /> : (
        <div className="alert alert-error" role="alert">{t.reset.bad} <Link href={href(locale, "forgot")}>{t.forgot.title}</Link></div>
      )}
    </div>
  );
}
