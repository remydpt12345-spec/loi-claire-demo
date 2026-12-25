import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth-forms";
import { current } from "@/lib/auth";
import { metaTitle, pageSetup, safeNext } from "@/lib/page";
import { href } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.signIn.title);

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale, t } = await pageSetup(params);
  const next = safeNext(locale, (await searchParams).suite);
  if (await current()) redirect(next);
  return (
    <div className="narrow">
      <h1>{t.signIn.title}</h1>
      <SignInForm t={t} locale={locale} next={next} />
      <p><Link href={href(locale, "forgot")}>{t.signIn.forgot}</Link></p>
      <p>{t.signIn.noAccount} <Link href={href(locale, "signUp")}>{t.nav.signUp}</Link></p>
    </div>
  );
}
