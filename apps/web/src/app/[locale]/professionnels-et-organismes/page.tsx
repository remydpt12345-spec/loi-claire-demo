import { isOnlineDemo } from "@/lib/public-demo";
import { siteMessages, workshopMessages } from "@/i18n";
import { PageIntro, Section, StatusTag } from "@/components/site/blocks";
import { env } from "@loi-claire/config/env";
import { db } from "@/lib/db";
import { pageSetup } from "@/lib/page";
import { publicMeta } from "@/lib/seo";

export const generateMetadata = publicMeta("professionals", (t) => ({ title: t.professionals.title, description: t.professionals.metaDescription }));

interface Row { id: string; kind: string; names: Record<string, string>; official_url: string; phone: string | null; cost: string; verified_on: Date | string }

/**
 * Organismes de préorientation : uniquement la vue publique (vérifiés à quatre yeux, publiés, révision non dépassée).
 * Aucun profil de professionnel n'est affiché tant que le réseau n'est pas vérifié ; aucune disponibilité annoncée.
 */
export default async function ProfessionalsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await pageSetup(params);
  const t = siteMessages(locale);
  const w = workshopMessages(locale);
  const rows = await db()<Row[]>`
    select id, kind, names, official_url, phone, cost, verified_on
    from content.v_orientation_resources where country = 'BE' order by kind, names->>'fr'`;
  const date = (d: Date | string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "Europe/Brussels" }).format(new Date(d));
  return (
    <>
      <PageIntro eyebrow={<StatusTag kind="preparing">{t.professionals.status}</StatusTag>} title={t.professionals.title} lead={t.professionals.text} />
      <Section id="organismes" title={t.professionals.listTitle} lead={t.professionals.listLead} tone="white">
        {env().DEMO_PREVIEW && rows.length > 0 ? <p className="alert alert-warning" role="note" data-testid="avertissement-fictif">{t.professionals.demoNote}</p> : null}
        {rows.length === 0 ? (
          <div className="empty-state"><p>{t.professionals.listEmpty}</p></div>
        ) : (
          <ul className="org-cards">
            {rows.map((r) => (
              <li key={r.id} className="org-card">
                <p className="org-kind">{w.org.kinds[r.kind as keyof typeof w.org.kinds] ?? r.kind}</p>
                <h3 className="org-name">{r.names[locale] ?? r.names.fr}</h3>
                <p className="org-meta"><StatusTag kind="available">{w.org.costs[r.cost as keyof typeof w.org.costs] ?? r.cost}</StatusTag></p>
                <p className="org-verified">{t.professionals.verifiedOn.replace("{date}", date(r.verified_on))}</p>
                {isOnlineDemo() ? null : <p className="org-links">
                  <a href={r.official_url} className="text-link" rel="noopener noreferrer" target="_blank">{t.professionals.officialSite} <span aria-hidden="true">↗</span></a>
                  {r.phone ? <span> · {t.professionals.phone} : {r.phone}</span> : null}
                </p>}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section id="methode-organismes" title={t.professionals.methodTitle}>
        <ol className="steps">
          {t.professionals.method.map((s, i) => (
            <li key={s.title} className="step">
              <span className="step-no" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="step-title">{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
        <div className="empty-state"><p>{t.professionals.noFake}</p></div>
      </Section>
    </>
  );
}
