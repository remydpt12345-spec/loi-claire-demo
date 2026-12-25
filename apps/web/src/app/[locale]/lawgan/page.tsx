import Link from "next/link";
import { headers } from "next/headers";
import { store, type AssistantMessage, type StoredMessage } from "@loi-claire/lawgan";
import { demoMessages, lawganMessages, siteMessages, type Locale } from "@/i18n";
import { PageIntro, Section, StatusTag } from "@/components/site/blocks";
import { AnswerView, citeNumbers } from "@/components/lawgan/answer";
import { DeleteConversation, LawganForm, LawganSubmit, PrintButton, type SendText } from "@/components/lawgan/client";
import { anonymousAllowed, lawgan, lawganDemo, lawganOpen, who } from "@/lib/lawgan";
import { pageSetup } from "@/lib/page";
import { isPublicDemo } from "@/lib/public-demo";
import { href, libraryEntryHref } from "@/lib/routes";
import { publicMeta } from "@/lib/seo";
import { fill } from "@/lib/studio";

export const generateMetadata = publicMeta("lawgan", (t) => ({ title: t.lawgan.title, description: t.lawgan.metaDescription }));

type Search = Promise<Record<string, string | string[] | undefined>>;
const ID = /^[0-9a-f-]{36}$/i;

/**
 * Lawgan. Fermé (LAWGAN_ENABLED=false) : page de présentation seule, aucun accès à l'assistant.
 * Ouvert : conversation complète rendue côté serveur (lisible sans JavaScript), historique de la personne,
 * dossier à emporter. Le propriétaire est relu côté serveur à chaque affichage (compte ou jeton anonyme).
 */
export default async function LawganPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Search }) {
  const { locale } = await pageSetup(params);
  if (!(await lawganOpen())) return <Presentation locale={locale} />;
  return <Chat locale={locale} search={await searchParams} />;
}

function Presentation({ locale }: { locale: Locale }) {
  const t = siteMessages(locale);
  const L = t.lawgan;
  return (
    <>
      <PageIntro eyebrow={<StatusTag kind="preparing">{t.preparing}</StatusTag>} title={L.title} lead={L.subtitle}>
        <div className="alert alert-info" role="note">{L.status}</div>
      </PageIntro>
      {isPublicDemo() ? <FixedExample locale={locale} /> : null}
      <Section id="capacites" title={L.canTitle} tone="white">
        <ul className="check-list columns">{L.can.map((x) => <li key={x}>{x}</li>)}</ul>
      </Section>
      <Section id="fonctionnement" title={L.howTitle}>
        <ol className="steps steps-compact">
          {L.how.map((x, i) => (
            <li key={x} className="step"><span className="step-no" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><p>{x}</p></li>
          ))}
        </ol>
      </Section>
      <Section id="sources" title={L.sourcesTitle} tone="white" narrow>
        <p>{L.sources}</p>
        <h3>{L.traceTitle}</h3>
        <p>{L.trace}</p>
      </Section>
      <Section id="limites" title={L.limitsTitle} tone="sand">
        <div className="services">
          <ul className="dash-list">{L.limits.map((x) => <li key={x}>{x}</li>)}</ul>
          <div>
            <h3>{L.referTitle}</h3>
            <ul className="dash-list">{L.refer.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </div>
      </Section>
      <div className="container page-end"><Link href={href(locale, "library")} className="btn btn-secondary">{L.cta}</Link></div>
    </>
  );
}

/** Démonstration publique : échange FIXE, écrit à l'avance. Ni champ de saisie, ni appel au moteur, ni IA. */
function FixedExample({ locale }: { locale: Locale }) {
  const x = demoMessages(locale).lawgan;
  return (
    <Section id="apercu" title={x.title} tone="white" narrow>
      <p className="alert alert-warning" role="note">{x.note}</p>
      <figure className="hero-demo" aria-labelledby="apercu-titre" data-testid="lawgan-exemple-fixe">
        <figcaption id="apercu-titre" className="hero-demo-label">{x.label}</figcaption>
        <p className="bubble bubble-user"><span className="visually-hidden">{x.you} : </span>{x.question}</p>
        <p className="bubble bubble-lawgan"><span className="bubble-who">Lawgan</span>{x.ask}</p>
        <p className="bubble bubble-user"><span className="visually-hidden">{x.you} : </span>{x.reply}</p>
        <div className="hero-demo-answer">
          <p className="sheet-title">{x.answerTitle}</p>
          <dl className="demo-blocks">{x.blocks.map((b) => <div key={b.title}><dt>{b.title}</dt><dd>{b.text}</dd></div>)}</dl>
          <p className="hero-demo-note">{x.source}</p>
        </div>
      </figure>
      <p><Link href={libraryEntryHref(locale, "BE", "demo-lawgan-garantie-locative-wallonie")} className="text-link">{x.sheetLink} <span aria-hidden="true">→</span></Link></p>
    </Section>
  );
}

async function Chat({ locale, search }: { locale: Locale; search: Awaited<Search> }) {
  const t = lawganMessages(locale).chat;
  const site = siteMessages(locale);
  const base = href(locale, "lawgan");
  const w = await who(await headers());
  const { deps, key } = lawgan();
  const cid = typeof search.c === "string" && ID.test(search.c) ? search.c : null;
  const history = w ? await store.listConversations(deps.sql, key, w.owner) : [];
  const msgs: StoredMessage[] | null = w && cid ? await store.messages(deps.sql, key, w.owner, cid) : null;
  const notFound = cid !== null && msgs === null;
  const send: SendText = { sending: t.sending, phaseNote: t.phaseNote, generic: t.errors.generic, tooLong: t.errors.tooLong, ackRequired: t.ack.required, notFound: t.errors.notFound, phases: t.phases };
  const report = { ...t.report, generic: t.errors.generic };
  const lastAssistant = msgs ? [...msgs].reverse().find((m) => m.role === "assistant")?.id : undefined;
  const extractiveOnly = deps.providers.length === 0;

  if (msgs && cid && search.dossier === "1") return <Dossier locale={locale} t={t} msgs={msgs} back={`${base}?c=${cid}`} />;

  return (
    <div className="container lawgan" data-testid="lawgan">
      <header className="lawgan-head">
        <h1>{t.title}</h1>
        <p className="lead">{t.lead}</p>
        {lawganDemo() ? <p className="alert alert-error" role="note" data-testid="bandeau-demo"><strong>{t.demoBanner}</strong></p> : null}
        <p className="alert alert-info" role="note" data-testid="moteur">{extractiveOnly ? t.engine.extractive : t.engine.model}</p>
      </header>

      <div className="lawgan-layout">
        <aside className="lawgan-history" aria-labelledby="lawgan-historique">
          <h2 id="lawgan-historique">{t.history}</h2>
          <p><Link href={base} className="btn btn-secondary btn-sm" data-testid="nouvelle-conversation">{t.newConversation}</Link></p>
          {history.length ? (
            <ul data-testid="historique">{history.map((c) => (
              <li key={c.id}><Link href={`${base}?c=${c.id}`} aria-current={c.id === cid ? "page" : undefined}>{c.title || t.newConversation}</Link>
                <span className="cell-sub">{[c.country, c.domain ? t.domains[c.domain as keyof typeof t.domains] ?? c.domain : null].filter(Boolean).join(" · ")}</span></li>
            ))}</ul>
          ) : <p className="cell-sub">{t.historyEmpty}</p>}
          <p className="cell-sub">{w && "userId" in w.owner ? t.accountNote : t.anonymousNote}</p>
          {w && "userId" in w.owner ? <p className="cell-sub"><Link href={href(locale, "account")}>{t.export}</Link></p>
            : <p className="cell-sub"><Link href={href(locale, "signIn")}>{t.signIn}</Link></p>}
        </aside>

        <section className="lawgan-thread" aria-label={t.title}>
          {search.erreur === "1" ? <p className="alert alert-error" role="alert">{t.errors.generic}</p> : null}
          {search.avertissement === "1" ? <p className="alert alert-error" role="alert" data-testid="avertissement-requis">{t.ack.required}</p> : null}
          {notFound ? <p className="alert alert-error" role="alert">{t.errors.notFound}</p> : null}

          {msgs?.length ? (
            <ol className="lawgan-messages" data-testid="messages">
              {msgs.map((m) => (
                <li key={m.id} className={`lawgan-msg lawgan-msg-${m.role}`}>
                  <p className="lawgan-who">{m.role === "user" ? t.you : t.lawgan}</p>
                  {m.role === "user" ? <p className="lawgan-user-text">{m.text}</p>
                    : m.answer ? <AnswerView m={m.answer} id={m.id} conversationId={cid!} reported={m.reported} last={m.id === lastAssistant}
                      t={t} send={send} report={report} locale={locale} base={base} /> : null}
                </li>
              ))}
            </ol>
          ) : null}

          {!w && !anonymousAllowed() ? (
            <p className="alert alert-info"><Link href={`${href(locale, "signIn")}`}>{t.signIn}</Link></p>
          ) : (
            <LawganForm t={send} base={base} className="lawgan-composer" testId="composer">
              <input type="hidden" name="locale" value={locale} />
              {cid && msgs ? <input type="hidden" name="conversationId" value={cid} /> : null}
              <label htmlFor="lawgan-texte">{t.inputLabel}</label>
              <textarea id="lawgan-texte" name="text" required maxLength={4000} rows={4} placeholder={t.placeholder} aria-describedby="lawgan-confidentialite" />
              <p id="lawgan-confidentialite" className="cell-sub">{t.privacyNote}</p>
              {!(cid && msgs) ? (
                <label className="lawgan-ack"><input type="checkbox" name="acknowledged" required data-testid="avertissement" /> {t.ack.label}</label>
              ) : null}
              <div className="actions" id="fin">
                <LawganSubmit label={t.send} testId="envoyer" />
                {cid && msgs ? <Link href={`${base}?c=${cid}&dossier=1`} className="btn btn-secondary" data-testid="preparer-dossier">{t.dossier.button}</Link> : null}
              </div>
              <noscript><p className="cell-sub">{t.noscript}</p></noscript>
            </LawganForm>
          )}

          {cid && msgs ? <DeleteConversation id={cid} t={{ button: t.delete.button, confirm: t.delete.confirm, generic: t.errors.generic, hold: t.delete.hold }} next={base} /> : null}
          <p className="lawgan-disclaimer">{t.disclaimer}</p>
          <p className="cell-sub"><Link href={href(locale, "method")}>{site.lawgan.sourcesTitle}</Link></p>
        </section>
      </div>
    </div>
  );
}

/** Dossier à emporter : seulement ce que la personne a écrit, ce que Lawgan a retenu et les fiches citées. */
function Dossier({ locale, t, msgs, back }: { locale: Locale; t: ReturnType<typeof lawganMessages>["chat"]; msgs: StoredMessage[]; back: string }) {
  const D = t.dossier;
  const answers = msgs.filter((m) => m.role === "assistant" && m.answer).map((m) => m.answer!) as AssistantMessage[];
  const last = [...answers].reverse().find((a) => a.understanding) ?? answers.at(-1);
  const documented = [...answers].reverse().find((a) => a.kind === "answer" && a.claims.length);
  const u = last?.understanding;
  const nums = documented ? citeNumbers(documented) : new Map<string, number>();
  const today = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : `${locale}-BE`, { dateStyle: "long", timeZone: "Europe/Brussels" }).format(new Date());
  return (
    <div className="container reading lawgan-dossier" data-testid="dossier">
      <p className="no-print"><Link href={back}>← {D.back}</Link></p>
      <h1>{D.title}</h1>
      <p className="cell-sub">{fill(D.prepared, { date: today })}</p>
      <p className="lead">{D.intro}</p>
      <p className="no-print"><PrintButton label={D.print} /></p>

      <h2>{D.yourWords}</h2>
      <ul>{msgs.filter((m) => m.role === "user" && m.text && m.text !== "—").map((m) => <li key={m.id}>{m.text}</li>)}</ul>

      {u ? (
        <>
          <h2>{t.frame}</h2>
          <dl className="lawgan-frame">
            <dt>{t.frameLabels.country}</dt><dd>{u.frame.country ?? t.unknown}</dd>
            <dt>{t.frameLabels.region}</dt><dd>{u.frame.region ? t.regions[u.frame.region as keyof typeof t.regions] ?? u.frame.region : t.unknown}</dd>
            <dt>{t.frameLabels.jurisdiction}</dt><dd>{u.frame.jurisdiction ?? t.unknown}</dd>
            <dt>{t.frameLabels.domain}</dt><dd>{u.frame.domain ? t.domains[u.frame.domain as keyof typeof t.domains] ?? u.frame.domain : t.unknown}</dd>
          </dl>
        </>
      ) : null}

      <h2>{D.info}</h2>
      {documented ? (
        <>
          <ul data-testid="dossier-informations">{documented.claims.map((c, i) => (
            <li key={i}>{c.text}{c.status === "uncertain" ? ` (${t.status.uncertain})` : ""} {c.cites.filter((p) => nums.has(p)).map((p) => `[${nums.get(p)}]`).join(" ")}</li>
          ))}</ul>
          <h3>{t.sourcesTitle}</h3>
          <ol>{[...documented.citations].sort((a, b) => nums.get(a.passageId)! - nums.get(b.passageId)!).map((c) => (
            <li key={c.passageId}>{c.fiche.title} — {t.cite.version} {c.fiche.versionNo} ({c.fiche.jurisdictions.join(", ")}, <code>{c.fiche.fingerprint.slice(0, 12)}</code>)
              <ul>{c.sources.map((s) => <li key={s.sourceVersionId}>{s.title}, {s.pinpoint} ({s.versionLabel}) — {s.url}</li>)}</ul></li>
          ))}</ol>
        </>
      ) : <p>{D.noInfo}</p>}

      {u?.missing.length ? <><h2>{D.toClarify}</h2><ul>{u.missing.map((x) => <li key={x}>{x}</li>)}</ul></> : null}
      {documented?.orientation.length ? <><h2>{t.orientationTitle}</h2><ul>{documented.orientation.map((o) => <li key={o.label}>{o.label}{o.url ? ` — ${o.url}` : ""}{o.phone ? ` — ${o.phone}` : ""}{o.verifiedOn ? ` (${fill(t.resource.verifiedOn, { date: o.verifiedOn })})` : ""}</li>)}</ul></> : null}
      <h2>{D.askTitle}</h2>
      <ul>{D.ask.map((x) => <li key={x}>{x}</li>)}</ul>
      <p className="alert alert-info">{D.notice} {t.disclaimer}</p>
    </div>
  );
}
