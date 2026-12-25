import Link from "next/link";
import { listCategories } from "@loi-claire/db/library";
import { siteMessages } from "@/i18n";
import { PageIntro, Section } from "@/components/site/blocks";
import { db } from "@/lib/db";
import { count } from "@/lib/format";
import { pageSetup } from "@/lib/page";
import { href } from "@/lib/routes";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("rights", (t) => ({ title: t.rights.title, description: t.rights.metaDescription }));

export default async function RightsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  const categories = await listCategories(db(), locale);
  const lib = href(locale, "library");
  return (
    <>
      <PageIntro title={t.rights.title} lead={t.rights.lead} />
      <Section id="domaines" title={t.home.categoriesTitle}>
        <ul className="topics topics-large">
          {categories.map((c, i) => (
            <li key={c.slug}>
              <Link href={`${lib}?categorie=${c.slug}`} className="topic">
                <span className="topic-index" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="topic-name">{c.names[locale] ?? c.names.fr}</span>
                <span className="topic-count">{c.publishedCount > 0 ? count(t.rights.count, c.publishedCount) : t.rights.countZero}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="note">{t.rights.territoryNote}</p>
      </Section>
    </>
  );
}
