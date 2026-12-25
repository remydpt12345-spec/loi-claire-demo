import Link from "next/link";
import { siteMessages } from "@/i18n";
import { PageIntro, Section } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { href } from "@/lib/routes";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("about", (t) => ({ title: t.about.title, description: t.about.metaDescription }));

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  const A = t.about;
  return (
    <>
      <PageIntro eyebrow={A.missionTitle} title={A.title} lead={A.mission} />
      <Section id="engagements" title={A.commitmentsTitle} tone="white" narrow>
        <ul className="check-list">{A.commitments.map((x) => <li key={x}>{x}</li>)}</ul>
      </Section>
      <Section id="etape" title={A.stageTitle} narrow>
        <p>{A.stage}</p>
        <h3>{A.notTitle}</h3>
        <p>{A.not}</p>
        <p><Link href={href(locale, "method")} className="text-link">{t.method.title} <span aria-hidden="true">→</span></Link></p>
      </Section>
    </>
  );
}
