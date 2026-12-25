import Link from "next/link";
import { siteMessages } from "@/i18n";
import { PageIntro, Section, StatusTag } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { href } from "@/lib/routes";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("documents", (t) => ({ title: t.documents.title, description: t.documents.metaDescription }));

/** Rubrique annoncée honnêtement : aucun modèle n'est publié (lot ultérieur). */
export default async function DocumentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  return (
    <>
      <PageIntro eyebrow={<StatusTag kind="preparing">{t.documents.status}</StatusTag>} title={t.documents.title} lead={t.documents.text} />
      <Section id="prevu" title={t.home.preparing} tone="white" narrow>
        <ul className="dash-list">{t.documents.planned.map((x) => <li key={x}>{x}</li>)}</ul>
        <p><Link href={href(locale, "library")} className="btn btn-secondary">{t.documents.cta}</Link></p>
      </Section>
    </>
  );
}
