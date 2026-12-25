import { env } from "@loi-claire/config/env";
import { isOnlineDemo } from "@/lib/public-demo";
import { demoMessages, siteMessages } from "@/i18n";
import { PageIntro, Prose } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("contact", (t) => ({ title: t.contact.title, description: t.contact.metaDescription }));

/** Aucune adresse inventée, aucun formulaire factice : l'adresse officielle sera publiée à l'ouverture. */
export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  const demo = isOnlineDemo() ? demoMessages(locale) : null;
  const mail = demo ? env().DEMO_CONTACT_EMAIL : undefined;
  return (
    <>
      <PageIntro title={t.contact.title} lead={demo ? demo.contactLead : t.contact.text} />
      <Prose>
        {demo ? <p>{mail ? <>{demo.contact} <a href={`mailto:${mail}`}>{mail}</a></> : demo.contactMissing}</p> : null}
        <p>{t.contact.noForm}</p>
        <p>{t.contact.privacy}</p>
        <div className="alert alert-info" role="note">{t.contact.help}</div>
      </Prose>
    </>
  );
}
