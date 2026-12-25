import { env } from "@loi-claire/config/env";
import { isOnlineDemo } from "@/lib/public-demo";
import { demoMessages, siteMessages } from "@/i18n";
import { PageIntro, Prose, StatusTag } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("legalNotice", (t) => ({ title: t.legalNotice.title, description: t.legalNotice.metaDescription }));

/** Uniquement des informations réelles : aucune société, adresse, numéro d'entreprise ou certification inventés. */
export default async function LegalNoticePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  const N = t.legalNotice;
  const demo = isOnlineDemo() ? demoMessages(locale) : null;
  const e = env();
  return (
    <>
      <PageIntro eyebrow={<StatusTag kind="provisional">{t.provisional}</StatusTag>} title={N.title}>
        <div className="alert alert-info" role="note">{N.draft}</div>
      </PageIntro>
      <Prose>
        <h2>{N.publisherTitle}</h2>{demo ? <p data-testid="editeur">{e.DEMO_PUBLISHER ? `${demo.publisher} ${e.DEMO_PUBLISHER}.` : demo.publisherMissing}{" "}
          {e.DEMO_CONTACT_EMAIL ? <>{demo.contact} <a href={`mailto:${e.DEMO_CONTACT_EMAIL}`}>{e.DEMO_CONTACT_EMAIL}</a></> : demo.contactMissing}</p> : null}<p>{N.publisher}</p>
        <h2>{N.hostTitle}</h2><p>{demo ? (e.DEMO_HOST ? `${demo.host} ${e.DEMO_HOST}` : demo.hostMissing) : N.host}</p>
        <h2>{N.ipTitle}</h2><p>{N.ip}</p>
        <h2>{N.liabilityTitle}</h2><p>{N.liability}</p>
      </Prose>
    </>
  );
}
