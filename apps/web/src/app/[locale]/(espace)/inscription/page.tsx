import Link from "next/link";
import { redirect } from "next/navigation";
import { randomInt } from "node:crypto";
import { SignUpForm } from "@/components/auth-forms";
import { interactiveMessages, opsMessages } from "@/i18n";
import { isInteractiveDemo } from "@/lib/scope";
import { privateBeta } from "@/lib/gate";
import { current, lc } from "@/lib/auth";
import { metaTitle, pageSetup } from "@/lib/page";
import { href, accountHref } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.signUp.title);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  if (await current()) redirect(accountHref(locale));
  const demo = isInteractiveDemo() ? { ...interactiveMessages(locale).signUp, address: `visiteur-${randomInt(1000, 9999)}@demo.invalid` } : undefined;
  return (
    <div className="narrow">
      <h1>{t.signUp.title}</h1>
      <p>{t.signUp.intro}</p>
      {privateBeta() ? <div className="alert alert-info" role="note">{opsMessages(locale).signUp.intro}</div> : null}
      {lc().emailsEnabled ? null : <div className="alert alert-info" role="note">{t.common.emailsOff}</div>}
      {demo ? <div className="alert alert-warning" role="note">{demo.notice}</div> : null}
      <SignUpForm demo={demo} t={t} locale={locale} ops={opsMessages(locale).signUp} invitation={privateBeta()} />
      <p>{t.signUp.already} <Link href={href(locale, "signIn")}>{t.nav.signIn}</Link></p>
    </div>
  );
}
