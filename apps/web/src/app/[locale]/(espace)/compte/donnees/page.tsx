import Link from "next/link";
import { currentConsents } from "@loi-claire/auth";
import { ConsentToggle, DeleteAccountForm } from "@/components/account-forms";
import { lc } from "@/lib/auth";
import { metaTitle, pageSetup, requireUser } from "@/lib/page";
import { href, accountHref } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.data.title);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  const me = await requireUser(locale, accountHref(locale, "data"));
  const consents = await currentConsents(lc().sql, me.user.id);
  return (
    <>
      <p><Link href={accountHref(locale)}>← {t.account.title}</Link></p>
      <h1>{t.data.title}</h1>
      <p>{t.data.intro} <Link href={href(locale, "privacy")}>{t.signUp.privacyLink}</Link></p>
      <section aria-labelledby="consent" className="panel">
        <h2 id="consent">{t.data.productEmails}</h2>
        <ConsentToggle t={t} locale={locale} initial={consents.product_emails?.granted ?? false} />
      </section>
      <section aria-labelledby="export" className="panel">
        <h2 id="export">{t.data.export}</h2>
        <p>{t.data.exportHelp}</p>
        <a className="btn btn-secondary" href="/api/compte/export" download>{t.data.export}</a>
      </section>
      <section aria-labelledby="suppr" className="panel danger-zone">
        <h2 id="suppr">{t.data.delete}</h2>
        <p>{t.data.deleteHelp}</p>
        <DeleteAccountForm t={t} locale={locale} />
      </section>
    </>
  );
}
