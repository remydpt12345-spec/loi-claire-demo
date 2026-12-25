import { siteMessages } from "@/i18n";
import { PageIntro, Prose } from "@/components/site/blocks";
import { pageSetup } from "@/lib/page";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("faq", (t) => ({ title: t.faq.title, description: t.faq.metaDescription }));

export default async function FaqPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  return (
    <>
      <PageIntro title={t.faq.title} />
      <Prose>
        <div className="faq">
          {t.faq.items.map((it) => (
            <details key={it.q} className="faq-item">
              <summary><h2 className="faq-q">{it.q}</h2></summary>
              <p>{it.a}</p>
            </details>
          ))}
        </div>
      </Prose>
    </>
  );
}
