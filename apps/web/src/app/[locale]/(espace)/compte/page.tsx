import Link from "next/link";
import { mfaSetupRequired } from "@loi-claire/auth";
import { ProfileForm } from "@/components/account-forms";
import { SignOutButton } from "@/components/auth-forms";
import { metaTitle, pageSetup, requireUser } from "@/lib/page";
import { accountHref, studioHref } from "@/lib/routes";
import { studioMessages } from "@/i18n";

export const generateMetadata = metaTitle((t) => t.account.title);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  const me = await requireUser(locale, accountHref(locale));
  const roleNames = t.admin.roleNames as Record<string, string>;
  return (
    <>
      <h1>{t.account.title}</h1>
      {mfaSetupRequired(me.principal) ? (
        <div className="alert alert-error" role="alert">{t.account.mfaRequired} <Link href={accountHref(locale, "mfa")}>{t.account.mfaActivate}</Link></div>
      ) : null}
      <section aria-labelledby="infos" className="panel">
        <h2 id="infos">{t.account.info}</h2>
        <dl className="meta">
          <dt>{t.common.email}</dt><dd>{me.user.email}</dd>
          <dt>{t.account.status}</dt><dd>{t.account.active}</dd>
          <dt>{t.account.roles}</dt>
          <dd>{me.principal.grants.length ? me.principal.grants.map((g) => roleNames[g.role] ?? g.role).join(", ") : t.account.noRoles}</dd>
        </dl>
        <ProfileForm t={t} locale={locale} name={me.user.name} language={me.user.preferredLanguage} />
      </section>
      <nav aria-label={t.account.title} className="panel">
        <ul className="link-list">
          <li><Link href={accountHref(locale, "security")}>{t.account.security}</Link></li>
          <li><Link href={accountHref(locale, "sessions")}>{t.account.sessions}</Link></li>
          <li><Link href={accountHref(locale, "mfa")}>{t.account.mfa}</Link></li>
          <li><Link href={accountHref(locale, "data")}>{t.account.data}</Link></li>
          {me.principal.grants.some((g) => g.permissions.has("content.read_unpublished"))
            ? <li><Link href={studioHref(locale)}>{studioMessages(locale).title}</Link></li> : null}
        </ul>
      </nav>
      <SignOutButton t={t} locale={locale} />
    </>
  );
}
