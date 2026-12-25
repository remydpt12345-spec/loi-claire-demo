import { messages, siteMessages } from "@/i18n";
import { PageIntro, Prose, StatusTag } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("terms", (t, ui) => ({ title: ui.legal.termsTitle, description: ui.legal.terms[0]! }));

/** Texte provisoire, clairement signalé comme tel (relecture par un juriste avant l'ouverture au public). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const ui = messages(locale);
  return (
    <>
      <PageIntro eyebrow={<StatusTag kind="provisional">{siteMessages(locale).provisional}</StatusTag>} title={ui.legal.termsTitle}>
        <div className="alert alert-info" role="note">{ui.legal.draft}</div>
      </PageIntro>
      <Prose>
        {ui.legal.terms.map((p, i) => <p key={i}>{p}</p>)}
      </Prose>
    </>
  );
}
