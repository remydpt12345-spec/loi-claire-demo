import Link from "next/link";
import { SessionsList } from "@/components/account-forms";
import { metaTitle, pageSetup, requireUser } from "@/lib/page";
import { accountHref } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.sessions.title);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  await requireUser(locale, accountHref(locale, "sessions"));
  return (
    <>
      <p><Link href={accountHref(locale)}>← {t.account.title}</Link></p>
      <h1>{t.sessions.title}</h1>
      <p>{t.sessions.intro}</p>
      <SessionsList t={t} locale={locale} />
    </>
  );
}
