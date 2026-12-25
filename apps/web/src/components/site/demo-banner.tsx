import Link from "next/link";
import { DEMO_ACCOUNTS } from "@loi-claire/auth/demo-accounts";
import { demoMessages, interactiveMessages, type Locale } from "@/i18n";
import type { Current } from "@/lib/auth";
import { href } from "@/lib/routes";
import { isInteractiveDemo } from "@/lib/scope";
import { isPublicDemo } from "@/lib/public-demo";

/** Bandeau de l'aperçu de démonstration (DEMO_PREVIEW=true, jamais en préproduction ni en production). */
const TEXT: Record<Locale, string> = {
  fr: "Aperçu de démonstration : toutes les données affichées sont FICTIVES (organismes, fiches, règles). Rien n'est publié ni du droit réel.",
  nl: "Demonstratieweergave: alle getoonde gegevens zijn FICTIEF (organisaties, fiches, regels). Niets is gepubliceerd of echt recht.",
  en: "Demonstration preview: all data shown is FICTITIOUS (organisations, sheets, rules). Nothing is published or real law.",
};

export function DemoBanner({ locale, me }: { locale: Locale; me: Current | null }) {
  if (isInteractiveDemo()) {
    const { banner: b, page } = interactiveMessages(locale);
    const account = DEMO_ACCOUNTS.find((a) => a.email === me?.user.email);
    return (
      <div className="demo-banner" role="note" data-testid="bandeau-demonstration">
        <p><strong>{b.strong}</strong> {b.text}</p>
        <p className="demo-banner-tools"><span>{b.as} <strong data-testid="profil-actuel">{account ? page.accounts.list[account.key].role : me?.user.name ?? b.visitor}</strong></span> <Link href={href(locale, "demo")}>{b.change}</Link></p>
      </div>
    );
  }
  if (isPublicDemo()) {
    const d = demoMessages(locale);
    return <p className="demo-banner demo-banner-public" role="note" data-testid="bandeau-demonstration"><strong>{d.bannerStrong}</strong> {d.banner}</p>;
  }
  return <p className="demo-banner" role="note" data-testid="bandeau-apercu">{TEXT[locale]}</p>;
}
