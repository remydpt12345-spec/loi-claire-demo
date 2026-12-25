import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { isLocale, opsMessages } from "@/i18n";
import { current } from "@/lib/auth";
import { isMember, privateBeta } from "@/lib/gate";
import { pageSetup } from "@/lib/page";
import { accountHref, href } from "@/lib/routes";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: opsMessages(isLocale(locale) ? locale : "fr").gate.title };
}

/** Bêta privée : page montrée à une personne connectée sans accès en cours. Ne dit pas laquelle des raisons s'applique. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = opsMessages(locale).gate;
  const me = await current();
  if (!privateBeta() || (me && (await isMember(me.user.id)))) redirect(href(locale, "home"));
  return (
    <div className="narrow">
      <h1>{t.title}</h1>
      <p>{t.intro}</p>
      {me ? (<><p>{t.ended}</p><p>{t.account}</p><p><Link className="btn btn-primary" href={accountHref(locale)}>{t.toAccount}</Link></p></>)
        : <p><Link className="btn btn-primary" href={href(locale, "signIn")}>{t.signIn}</Link></p>}
    </div>
  );
}
