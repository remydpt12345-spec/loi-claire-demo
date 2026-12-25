import { notFound } from "next/navigation";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@loi-claire/auth/demo-accounts";
import { interactiveMessages } from "@/i18n";
import { PageIntro, Section } from "@/components/site/blocks";
import { current } from "@/lib/auth";
import { demoCodes, simulatedInbox } from "@/lib/interactive-demo";
import { pageSetup } from "@/lib/page";
import { href } from "@/lib/routes";
import { isInteractiveDemo, sandbox } from "@/lib/scope";
import { publicMeta } from "@/lib/seo";
import { fill } from "@/lib/studio";

export const generateMetadata = async (p: { params: Promise<{ locale: string }> }) => {
  if (!isInteractiveDemo()) return {};
  const { locale } = await p.params;
  const t = interactiveMessages(locale === "nl" || locale === "en" ? locale : "fr").page;
  return publicMeta("demo", () => ({ title: t.title, description: t.description }))(p);
};

/** Point d'entrée de la démonstration interactive. Introuvable partout ailleurs (service réel compris). */
export default async function DemoPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!isInteractiveDemo()) notFound();
  const { locale } = await pageSetup(params);
  const t = interactiveMessages(locale).page;
  const { etat } = await searchParams;
  const space = sandbox();
  const [me, codes, mails] = await Promise.all([current(), demoCodes(), simulatedInbox()]);
  const time = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : `${locale}-BE`, { timeStyle: "short", timeZone: "Europe/Brussels" });
  return (
    <>
      <PageIntro title={t.title} lead={t.lead}>
        {etat === "expire" ? <div className="alert alert-info" role="status" data-testid="etat">{t.expired}</div> : null}
        {etat === "neuf" ? <div className="alert alert-ok" role="status" data-testid="etat">{t.reset}</div> : null}
        {etat === "refuse" ? <div className="alert alert-error" role="alert" data-testid="etat">{t.noSignIn}</div> : null}
        <p className="alert alert-warning" role="note">{t.privacy}</p>
      </PageIntro>

      <Section id="profils" title={t.accounts.title} lead={t.accounts.lead} tone="white">
        <ul className="demo-profiles">
          {DEMO_ACCOUNTS.map((a) => {
            const x = t.accounts.list[a.key];
            const mine = me?.user.email === a.email;
            return (
              <li key={a.key} className={mine ? "demo-profile is-current" : "demo-profile"} data-testid={`profil-${a.key}`}>
                <h3>{x.role}</h3>
                {mine ? <p className="demo-current">{t.accounts.current}</p> : null}
                <p>{x.can}</p>
                <form action="/api/demonstration/connexion" method="post">
                  <input type="hidden" name="locale" value={locale} /><input type="hidden" name="profil" value={a.key} />
                  <button type="submit" className="btn btn-primary btn-sm">{fill(t.accounts.enter, { name: x.role })}</button>
                </form>
                <dl className="demo-access">
                  <div><dt>{t.accounts.address}</dt><dd><code>{a.email}</code></dd></div>
                  {a.role && space?.personal ? <div><dt>{t.accounts.code}</dt><dd><code data-testid={`code-${a.key}`}>{codes[a.key] ?? t.accounts.blocked}</code></dd></div> : null}
                </dl>
              </li>
            );
          })}
        </ul>
        <p>{t.accounts.password}{locale === "fr" ? " : " : ": "}<code>{DEMO_PASSWORD}</code></p>
        <p>{t.accounts.codeNote} <a href={`${href(locale, "demo")}#profils`} className="text-link">{t.accounts.refresh}</a></p>
      </Section>

      <Section id="visite" title={t.tour.title} lead={t.tour.lead} narrow>
        <ol className="demo-tour">{t.tour.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </Section>

      <Section id="courriels" title={t.inbox.title} lead={t.inbox.lead} tone="white" narrow>
        {mails.length === 0 ? <div className="empty-state"><p>{t.inbox.empty}</p></div> : (
          <ul className="demo-mails" data-testid="courriels">
            {mails.map((m) => (
              <li key={m.id}>
                <h3>{m.subject}</h3>
                <p className="note">{t.inbox.to} {m.to} · {time.format(m.at)}</p>
                <pre className="demo-mail-body">{m.body}</pre>
                {m.link ? <p><a href={m.link} className="btn btn-secondary btn-sm">{t.inbox.open}</a></p> : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="honnetete" title={t.honest.title} lead={t.honest.lead}>
        <div className="services services-3">
          {([[t.honest.real, t.honest.realList, "check-list"], [t.honest.simulated, t.honest.simulatedList, "dash-list"], [t.honest.absent, t.honest.absentList, "dash-list"]] as const).map(([title, list, c]) => (
            <div key={title}><h3>{title}</h3><ul className={c}>{list.map((x) => <li key={x}>{x}</li>)}</ul></div>
          ))}
        </div>
      </Section>

      <Section id="espace" title={t.space.title} tone="white" narrow>
        {space?.personal && space.expiresAt ? (
          <>
            <p data-testid="espace-ouvert">{fill(t.space.mine, { time: time.format(space.expiresAt) })}</p>
            <form action="/api/demonstration/remise-a-zero" method="post" className="form">
              <input type="hidden" name="locale" value={locale} />
              <div className="check"><input id="confirmation" type="checkbox" name="confirmation" required /><label htmlFor="confirmation">{t.space.confirm}</label></div>
              <button type="submit" className="btn btn-danger">{t.space.button}</button>
            </form>
          </>
        ) : <p>{t.space.none}</p>}
      </Section>
    </>
  );
}
