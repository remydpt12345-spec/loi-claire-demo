import { siteMessages } from "@/i18n";
import { PageIntro, Section } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("method", (t) => ({ title: t.method.title, description: t.method.metaDescription }));

export default async function MethodPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  const M = t.method;
  return (
    <>
      <PageIntro title={M.title} lead={M.lead} />
      <Section id="etapes" title={M.title} tone="white">
        <ol className="timeline">
          {M.steps.map((s, i) => (
            <li key={s.title}>
              <span className="step-no" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <div><h3>{s.title}</h3><p>{s.text}</p></div>
            </li>
          ))}
        </ol>
      </Section>
      <Section id="sources" title={M.sourcesTitle} narrow>
        <p>{M.sources}</p>
        <h3>{M.errorsTitle}</h3>
        <p>{M.errors}</p>
      </Section>
    </>
  );
}
