import { ANSWER_SECTIONS, TEXT, type AssistantMessage, type Citation, type ClaimSection } from "@loi-claire/lawgan";
import type { LawganMessages } from "@/i18n";
import type { Locale } from "@/lib/routes";
import { isFictiveUrl } from "@/lib/format";
import { isInteractiveDemo } from "@/lib/scope";
import { fill } from "@/lib/studio";
import { LawganForm, ReportForm, type SendText } from "./client";

type T = LawganMessages["chat"];

const date = (d: string, locale: Locale) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : `${locale}-BE`, { dateStyle: "long", timeZone: "Europe/Brussels" }).format(new Date(d));

/** Démonstration interactive : une adresse inventée reste du texte, jamais un lien mort. */
const inactive = (url: string) => isInteractiveDemo() && isFictiveUrl(url);

/** Numéro d'affichage de chaque passage cité (1, 2, 3…), dans l'ordre de lecture : première apparition dans le texte. */
export function citeNumbers(m: AssistantMessage): Map<string, number> {
  const known = new Set(m.citations.map((c) => c.passageId));
  const order: string[] = [];
  // Même ordre que l'affichage : rubriques dans l'ordre de ANSWER_SECTIONS, puis affirmations dans leur ordre.
  const shown = ANSWER_SECTIONS.flatMap((s) => m.claims.filter((c) => c.section === s));
  for (const id of [...shown.flatMap((c) => c.cites), ...m.orientation.flatMap((o) => (o.passageId ? [o.passageId] : [])), ...known]) {
    if (known.has(id) && !order.includes(id)) order.push(id);
  }
  return new Map(order.map((id, i) => [id, i + 1]));
}

export function Frame({ m, t }: { m: AssistantMessage; t: T }) {
  const u = m.understanding;
  if (!u) return null;
  const f = u.frame;
  const region = f.region ? t.regions[f.region as keyof T["regions"]] ?? f.region : null;
  const domain = f.domain ? t.domains[f.domain as keyof T["domains"]] ?? f.domain : null;
  const has = u.facts.length || f.country || u.missing.length || u.hypotheses.length;
  if (!has) return null;
  return (
    <details className="lawgan-understanding" open={m.kind === "answer"}>
      <summary>{t.sections.understanding}</summary>
      {u.facts.length ? <><h4>{t.facts}</h4><ul>{u.facts.map((x) => <li key={x}>{x}</li>)}</ul></> : null}
      <h4>{t.frame}</h4>
      <dl className="lawgan-frame" data-testid="cadre">
        <dt>{t.frameLabels.country}</dt><dd>{f.country ?? t.unknown}</dd>
        <dt>{t.frameLabels.region}</dt><dd>{region ?? t.unknown}</dd>
        <dt>{t.frameLabels.jurisdiction}</dt><dd>{f.jurisdiction ?? t.unknown}</dd>
        <dt>{t.frameLabels.domain}</dt><dd>{domain ?? t.unknown}</dd>
      </dl>
      {u.missing.length ? <><h4>{t.missing}</h4><ul data-testid="manquant">{u.missing.map((x) => <li key={x}>{x}</li>)}</ul></> : null}
      {u.hypotheses.length ? <><h4>{t.hypotheses}</h4><ul>{u.hypotheses.map((x) => <li key={x}>{x}</li>)}</ul></> : null}
    </details>
  );
}

/**
 * Sources regroupées par FICHE (version exacte) : la fiche et ses sources officielles une seule fois, puis chaque extrait
 * cité avec son numéro (cible des renvois [n] du texte). Évite de répéter dix fois la même fiche.
 */
function FicheSources({ group, nums, anchor, t, locale }: { group: Citation[]; nums: Map<string, number>; anchor: (p: string) => string; t: T; locale: Locale }) {
  const f = group[0]!.fiche;
  const sources = [...new Map(group.flatMap((c) => c.sources).map((s) => [`${s.sourceVersionId}|${s.pinpoint}`, s])).values()];
  return (
    <li className="lawgan-fiche">
      <p className="lawgan-cite-head"><strong>{t.cite.fiche} : {f.title}</strong></p>
      <p className="cell-sub">
        {t.cite.version} {f.versionNo} · {fill(t.cite.validity, { from: date(f.validFrom, locale) })}{f.validTo ? ` · ${fill(t.cite.until, { to: date(f.validTo, locale) })}` : ""}
        {" · "}{fill(t.cite.verified, { date: date(f.verifiedAt, locale) })} · {t.cite.jurisdiction} : {f.jurisdictions.join(", ") || f.country}
        {" · "}{t.cite.fingerprint} <code>{f.fingerprint.slice(0, 12)}</code>
      </p>
      <ol className="lawgan-passages">
        {group.map((c) => (
          <li key={c.passageId} id={anchor(c.passageId)} className="lawgan-citation" data-testid="citation">
            <span className="lawgan-cite-no">{nums.get(c.passageId)}</span>
            <blockquote><span className="visually-hidden">{t.cite.passage} : </span>{c.passage}</blockquote>
          </li>
        ))}
      </ol>
      {sources.map((s) => (
        <div key={`${s.sourceVersionId}|${s.pinpoint}`} className="lawgan-source" data-testid="source-officielle">
          <p><strong>{t.cite.source} :</strong> {s.title} — {t.cite.pinpoint} {s.pinpoint} ({t.cite.sourceVersion} {s.versionLabel})</p>
          <p className="cell-sub">{t.cite.excerpt} : « {s.excerpt} »</p>
          {s.sourceExcerpt && s.language !== locale ? <p className="cell-sub">{fill(t.cite.original, { lang: s.language.toUpperCase() })} : « {s.sourceExcerpt} »</p> : null}
          <p>{inactive(s.url) ? t.cite.open : <a href={s.url} rel="noopener noreferrer" target="_blank">{t.cite.open}</a>}</p>
        </div>
      ))}
    </li>
  );
}

/** Citations groupées par version de fiche, dans l'ordre de leur premier numéro ; extraits triés par numéro. */
function groupByFiche(cs: Citation[], nums: Map<string, number>): Citation[][] {
  const sorted = [...cs].sort((a, b) => nums.get(a.passageId)! - nums.get(b.passageId)!);
  const groups = new Map<string, Citation[]>();
  for (const c of sorted) (groups.get(c.fiche.versionId) ?? groups.set(c.fiche.versionId, []).get(c.fiche.versionId)!).push(c);
  return [...groups.values()];
}

/** Une réponse de Lawgan, entièrement rendue côté serveur (lisible sans JavaScript). */
export function AnswerView({ m, id, conversationId, reported, last, t, send, report, locale, base }: {
  m: AssistantMessage; id: string; conversationId: string; reported: boolean; last: boolean; t: T; send: SendText;
  report: Parameters<typeof ReportForm>[0]["t"]; locale: Locale; base: string;
}) {
  const T0 = TEXT[m.lang];
  const nums = citeNumbers(m);
  const anchor = (p: string) => `src-${id}-${p}`;
  const sections = ANSWER_SECTIONS.filter((s): s is ClaimSection => s !== "understanding" && s !== "sources" && m.claims.some((c) => c.section === s));
  const visibleFlags = m.flags.filter((f) => f !== "injection_attempt");
  return (
    <article className={`lawgan-answer lawgan-${m.kind}`} data-testid="reponse" data-kind={m.kind} data-state={m.state}>
      <p className="lawgan-state"><span className={`status-tag state-${m.state}`} data-testid="etat">{t.states[m.state]}</span></p>
      <p className="lawgan-intro">{m.intro}</p>
      {m.stop ? (
        <div className="alert alert-info" data-testid="arret" data-stop={m.stop}>
          <strong>{t.stopTitle}</strong> — {t.stops[m.stop]}
        </div>
      ) : null}
      <Frame m={m} t={t} />

      {sections.map((s) => (
        <section key={s} className="lawgan-section">
          <h3>{t.sections[s]}</h3>
          <ul>
            {m.claims.filter((c) => c.section === s).map((c, i) => (
              <li key={i} data-testid="affirmation" data-status={c.status}>
                {c.text}
                {c.status === "uncertain" ? <span className="lawgan-tag"> {t.status.uncertain}</span> : null}
                {c.nature === "analysis" ? <span className="lawgan-tag"> {t.status.analysis}</span> : null}
                {c.nature === "hypothesis" ? <span className="lawgan-tag"> {t.status.hypothesis}</span> : null}
                {c.translated ? <span className="lawgan-tag"> {t.status.translated}</span> : null}
                {c.cites.map((p) => nums.has(p) ? <a key={p} href={`#${anchor(p)}`} className="lawgan-cite" aria-label={`${t.seeSource} ${nums.get(p)}`}>[{nums.get(p)}]</a> : null)}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {m.questions.length && last ? (
        <div className="lawgan-questions" data-testid="questions">
          {m.questions.map((q) => (
            <div key={q.slot} className="lawgan-question" data-slot={q.slot}>
              <p className="lawgan-question-text"><strong>{q.text}</strong></p>
              <p className="cell-sub"><span className="visually-hidden">{t.why} </span>{q.why}</p>
              {q.options?.length ? (
                <div className="lawgan-options">
                  {q.options.map((o) => (
                    <LawganForm key={o.value} t={send} base={base} className="lawgan-option">
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="conversationId" value={conversationId} />
                      <input type="hidden" name="text" value={o.value} />
                      <button type="submit" className="btn btn-secondary btn-sm" data-testid="option">{o.label}</button>
                    </LawganForm>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          <LawganForm t={send} base={base} className="lawgan-option">
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="conversationId" value={conversationId} />
            <input type="hidden" name="action" value="skip" />
            <button type="submit" className="btn-link" data-testid="repondre-sans-plus">{t.skip}</button>
          </LawganForm>
        </div>
      ) : null}

      {m.questions.length && !last ? <ul className="lawgan-past-questions">{m.questions.map((q) => <li key={q.slot}>{q.text}</li>)}</ul> : null}

      {visibleFlags.length ? (
        <div className="lawgan-flags">
          <h4>{t.flagsTitle}</h4>
          <ul data-testid="points-attention">{visibleFlags.map((f) => <li key={f} data-flag={f}>{T0.flags[f]}</li>)}</ul>
        </div>
      ) : null}

      {m.orientation.length ? (
        <div className="lawgan-orientation" data-testid="orientation">
          <h4>{t.orientationTitle}</h4>
          <ul>{m.orientation.map((o) => <li key={o.label} data-testid={o.basis === "verified_resource" ? "ressource-verifiee" : undefined}>
            {o.url && !inactive(o.url) ? <a href={o.url} rel="noopener noreferrer" target="_blank">{o.label}</a> : o.label}
            {o.passageId && nums.has(o.passageId) ? <a href={`#${anchor(o.passageId)}`} className="lawgan-cite">[{nums.get(o.passageId)}]</a> : null}
            {o.basis === "verified_resource" ? (
              <span className="lawgan-resource">
                {o.phone ? <> · {t.resource.phone} <a href={`tel:${o.phone.replace(/[^+\d]/g, "")}`}>{o.phone}</a></> : null}
                {o.cost && o.cost !== "unknown" ? <> · {t.resource.cost[o.cost]}</> : null}
                {o.verifiedOn ? <span className="cell-sub">{fill(t.resource.verifiedOn, { date: o.verifiedOn })}</span> : null}
              </span>
            ) : null}</li>)}</ul>
        </div>
      ) : null}

      {m.verification?.removed.length ? <p className="cell-sub">{fill(t.removed, { n: m.verification.removed.length })}</p> : null}

      {m.citations.length ? (
        <details className="lawgan-sources" open={last}>
          <summary>{t.sourcesTitle} ({new Set(m.citations.map((c) => c.fiche.versionId)).size})</summary>
          <ul className="lawgan-fiches">{groupByFiche(m.citations, nums).map((g) => <FicheSources key={g[0]!.fiche.versionId} group={g} nums={nums} anchor={anchor} t={t} locale={locale} />)}</ul>
        </details>
      ) : null}

      {m.kind === "answer" || m.kind === "insufficient" ? <p className="lawgan-disclaimer">{t.disclaimer}</p> : null}
      <ReportForm conversationId={conversationId} messageId={id} reported={reported} t={report} />
    </article>
  );
}
