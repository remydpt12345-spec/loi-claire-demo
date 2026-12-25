import Link from "next/link";
import { isInternal } from "@loi-claire/auth";
import { MfaPanel } from "@/components/account-forms";
import { metaTitle, pageSetup, requireUser } from "@/lib/page";
import { accountHref } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.mfa.title);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  const me = await requireUser(locale, accountHref(locale, "mfa"));
  return (
    <>
      <p><Link href={accountHref(locale)}>← {t.account.title}</Link></p>
      <h1>{t.mfa.title}</h1>
      <MfaPanel t={t} locale={locale} enabled={me.user.twoFactorEnabled} internal={isInternal(me.principal)} />
    </>
  );
}
