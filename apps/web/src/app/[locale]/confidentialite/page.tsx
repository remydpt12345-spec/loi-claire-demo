import { messages, siteMessages } from "@/i18n";
import { PageIntro, Prose, StatusTag } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("privacy", (t, ui) => ({ title: ui.legal.privacyTitle, description: ui.legal.privacy[0]! }));

/** Texte provisoire, clairement signalé comme tel (relecture par un juriste avant l'ouverture au public). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const ui = messages(locale);
  return (
    <>
      <PageIntro eyebrow={<StatusTag kind="provisional">{siteMessages(locale).provisional}</StatusTag>} title={ui.legal.privacyTitle}>
        <div className="alert alert-info" role="note">{ui.legal.draft}</div>
      </PageIntro>
      <Prose>
        {ui.legal.privacy.map((p, i) => <p key={i}>{p}</p>)}
      </Prose>
    </>
  );
}
