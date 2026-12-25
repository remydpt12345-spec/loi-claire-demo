import Link from "next/link";
import { ChangePasswordForm } from "@/components/account-forms";
import { SignOutButton } from "@/components/auth-forms";
import { metaTitle, pageSetup, requireUser } from "@/lib/page";
import { accountHref } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.security.title);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  await requireUser(locale, accountHref(locale, "security"));
  return (
    <>
      <p><Link href={accountHref(locale)}>← {t.account.title}</Link></p>
      <h1>{t.security.title}</h1>
      <section aria-labelledby="mdp" className="panel">
        <h2 id="mdp">{t.security.changePassword}</h2>
        <ChangePasswordForm t={t} locale={locale} />
      </section>
      <section aria-labelledby="partout" className="panel">
        <h2 id="partout">{t.security.everywhere}</h2>
        <p>{t.security.everywhereHelp}</p>
        <SignOutButton t={t} locale={locale} everywhere />
      </section>
      <p><Link href={accountHref(locale, "mfa")}>{t.account.mfa}</Link> · <Link href={accountHref(locale, "sessions")}>{t.account.sessions}</Link></p>
    </>
  );
}
