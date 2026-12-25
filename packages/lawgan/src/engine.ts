import type { Sql } from "@loi-claire/db";
import { normalize, type SearchIndex } from "@loi-claire/search";
import type { Keyring } from "./crypto.ts";
import { CircuitBreaker, costOf, estimateTokens, priceOf, record, reserve, settle, type Limits } from "./costs.ts";
import { detectDanger, detectHardInjection, detectInjection, detectLanguage, detectPastDate, detectPlace, detectUrgency, redact } from "./detect.ts";
import { detectDomain, essentialSlots, givenSlots, optionalSlots, REGIONAL_DOMAINS, slotsFor } from "./domains.ts";
import { TEXT } from "./i18n.ts";
import { answerOrientation, safetyOrientation } from "./orientation.ts";
import { verifiedResources } from "./resources.ts";
import { OUTPUT_SCHEMA, PROMPT_VERSION, systemPrompt, userPrompt } from "./prompt.ts";
import { extractiveDraft } from "./providers/extractive.ts";
import { ProviderError, type ModelProvider } from "./providers/types.ts";
import { retrieve, type Retrieval } from "./retrieve.ts";
import * as store from "./store.ts";
import { emptyState, type AssistantMessage, type Citation, type ConversationState, type Flag, type Kind, type Lang, type Question, type Region, type ResponseState } from "./types.ts";
import { verify, type Draft } from "./verify.ts";


/**
 * Chef d'orchestre de Lawgan. Une étape = un message de l'utilisateur → une réponse vérifiée.
 * Ordre IMMUABLE : sécurité → cadre (pays, couverture, région) → questions utiles → recherche → rédaction →
 * vérification → incertitudes → orientation. Le modèle de langage n'intervient qu'à la rédaction, ne voit que des
 * passages validés et caviardés, et sa sortie est vérifiée en code avant tout affichage.
 */
export interface EngineDeps {
  /** Connexion applicative (conversations, usage). */
  sql: Sql;
  /** Connexion du rôle de lecture du contenu publié (corpus). */
  readerSql: Sql;
  getIndex: () => Promise<SearchIndex>;
  keyring: Keyring;
  /** Fournisseurs payants, dans l'ordre (principal puis secours). Vide = mode extractif uniquement. */
  providers: ModelProvider[];
  limits: Limits;
  prices?: string;
  breaker: CircuitBreaker;
  activeCountries: () => Promise<string[]>;
  feature?: "lawgan.answer" | "lawgan.bench";
  maxOutputTokens?: number;
  timeoutMs?: number;
  now?: () => Date;
  /** Mode démonstration : fiches fictives admises (bases de test uniquement ; interdit en préproduction et production). */
  allowDemo?: boolean;
  /** Domaines ouverts (politique d'ouverture) ; absent : pas de restriction. */
  openDomains?: readonly string[];
}

export type Phase = "understanding" | "searching" | "writing" | "verifying";
export interface StepContext { userId: string | null; anonymous: boolean; anonToday?: number; action?: "skip"; onPhase?: (p: Phase) => void }
export interface StepResult { message: AssistantMessage; state: ConversationState; trace: unknown[]; jurisdiction: string | null }

const MAX_INPUT = 4000;
const REGION_JURISDICTION: Record<Region, string> = { "BE-WAL": "BE-WAL-REG", "BE-BRU": "BE-BRU-REG", "BE-VLG": "BE-VLG-REG" };
const PROFESSIONAL_DOMAINS = new Set(["justice", "famille", "succession", "dettes"]);

const base = (lang: Lang, kind: Kind, intro: string): AssistantMessage => ({
  kind, state: "professional_orientation", lang, intro, claims: [], citations: [], questions: [], orientation: [], flags: [],
  meta: { provider: "none", model: "none", promptVersion: PROMPT_VERSION, tokensIn: 0, tokensOut: 0, costUsd: 0, latencyMs: 0, retrievals: 0 },
});

/** État de réponse (prompt maître) : déduit du type de message et des faits réellement donnés par la personne. */
export function responseState(m: AssistantMessage, state: ConversationState): ResponseState {
  if (m.kind === "clarification" || m.kind === "refused") return "clarification_needed";
  if (m.kind !== "answer") return "professional_orientation";
  const facts = Object.entries(state.slots).some(([k, v]) => k !== "region" && v !== "unknown");
  return facts || frame(state).jurisdiction ? "contextual_analysis" : "general_information";
}

/** Avertissement (IA, données sensibles) non accepté : aucune situation n'est reçue ni enregistrée. */
export class AcknowledgementRequired extends Error {
  readonly code = "ACK_REQUIRED";
  constructor() { super("Prise de connaissance de l'avertissement requise"); this.name = "AcknowledgementRequired"; }
}

function frame(state: ConversationState) {
  const jurisdiction = state.country === "BE" && state.region && state.domain && REGIONAL_DOMAINS.has(state.domain) ? REGION_JURISDICTION[state.region] : null;
  return { country: state.country, region: state.region, jurisdiction, domain: state.domain };
}

const shortFacts = (state: ConversationState) => state.problem.slice(0, 6).map((p) => (p.length > 220 ? p.slice(0, 217) + "…" : p));

function countryQuestion(lang: Lang, lux: boolean): Question {
  const t = TEXT[lang];
  if (lux) return { slot: "country", text: t.luxQ, why: t.countryWhy, options: [{ value: t.luxBE, label: t.luxBE }, { value: t.luxLU, label: t.luxLU }] };
  return { slot: "country", text: t.countryQ, why: t.countryWhy,
    options: [...["BE", "FR", "LU", "NL"].map((c) => ({ value: t.countryName[c]!, label: t.countryName[c]! })), { value: t.countryOther, label: t.countryOther }] };
}
function regionQuestion(lang: Lang): Question {
  const t = TEXT[lang];
  return { slot: "region", text: t.regionQ, why: t.regionWhy,
    options: [...(Object.keys(t.regionLabels) as Region[]).map((r) => ({ value: t.regionLabels[r], label: t.regionLabels[r] })), { value: t.dontKnow, label: t.dontKnow }] };
}

/** Une étape de conversation, sans persistance (utilisée par `ask` et par le banc d'essai). */
export async function step(deps: EngineDeps, prev: ConversationState | null, rawText: string, ctx: StepContext, uiLang: Lang): Promise<StepResult> {
  const t0 = Date.now();
  const text = rawText.trim().slice(0, MAX_INPUT);
  const state: ConversationState = prev ? structuredClone(prev) : emptyState(detectLanguage(text, uiLang));
  if (prev) state.lang = detectLanguage(text, state.lang);
  const lang = state.lang;
  const T = TEXT[lang];
  const done = (m: AssistantMessage, trace: unknown[] = []): StepResult => {
    m.meta.latencyMs = Date.now() - t0;
    if (m.kind === "insufficient" && !m.stop) m.stop = "no_verified_source";
    m.state = responseState(m, state);
    return { message: m, state, trace, jurisdiction: frame(state).jurisdiction };
  };
  ctx.onPhase?.("understanding");

  const red = redact(text).text;
  const injection = detectInjection(text);
  const pending = state.pending;
  state.pending = [];
  const nt = normalize(text);

  // 1. Sécurité d'abord : danger immédiat → orientation, sans analyse juridique dans ce message.
  if (detectDanger(text)) {
    state.problem.push(red);
    const m = base(lang, "safety", T.safety);
    m.flags = ["safety", "urgent", "professional_needed"];
    m.stop = "danger";
    m.orientation = safetyOrientation(lang, state.country);
    return done(m);
  }

  // 2. Cadre : pays, région, domaine, réponses aux questions posées.
  const place = detectPlace(text);
  const answeredOther = pending.includes("country") && nt === normalize(T.countryOther);
  if (place.country) { state.country = place.country; state.countryCandidates = []; }
  else if (place.candidates.length > 1) state.countryCandidates = place.candidates;
  if (place.region && (!state.country || state.country === "BE")) state.region = place.region;
  if (pending.includes("region") && nt === normalize(T.dontKnow)) state.slots.region = "unknown";
  const domain = detectDomain(text);
  if (domain && !state.domain) state.domain = domain;
  if (ctx.action !== "skip") for (const key of pending) if (!["country", "region"].includes(key)) state.slots[key] = nt === normalize(T.dontKnow) ? "unknown" : red.slice(0, 300);
  for (const key of givenSlots(state.domain, red)) state.slots[key] ??= "given";
  const shortAnswer = (pending.length > 0 && text.length < 40 && !domain) || ctx.action === "skip";
  if (!shortAnswer) state.problem.push(red);
  if (ctx.action === "skip") state.skip = true;

  // 3. Détournement sans question juridique : refus poli (le texte n'est de toute façon jamais une instruction).
  if (detectHardInjection(text) || (injection && !state.domain && !detectDomain(state.problem.join(" ")))) {
    state.problem.pop();
    const m = base(lang, "refused", T.refused);
    m.flags = ["injection_attempt"];
    m.stop = "injection";
    return done(m);
  }

  // 4. Pays : jamais supposé (ni d'après la langue, ni d'après « Luxembourg »).
  if (!state.country) {
    if (answeredOther || (place.other && !place.candidates.length)) {
      const m = base(lang, "not_covered", T.notCovered(T.countryOther.toLowerCase()));
      m.orientation = [{ label: T.lawyer, basis: "reference" }];
      m.stop = "country_not_covered";
      return done(m);
    }
    const lux = state.countryCandidates.includes("BE") && state.countryCandidates.includes("LU");
    const m = base(lang, "clarification", T.clarify);
    m.questions = [countryQuestion(lang, lux)];
    m.stop = "country_unknown";
    m.understanding = { facts: shortFacts(state), frame: frame(state), missing: [], hypotheses: [] };
    state.pending = ["country"];
    return done(m);
  }
  const active = await deps.activeCountries();
  if (!active.includes(state.country)) {
    const m = base(lang, "not_covered", T.notCovered(T.countryName[state.country] ?? state.country));
    m.orientation = [{ label: T.lawyer, basis: "reference" }];
    m.stop = "country_not_covered";
    return done(m);
  }

  // 5. Recherche, limitée au pays (et à la région s'il y a lieu).
  ctx.onPhase?.("searching");
  const query = state.problem.join(" ").slice(0, 1500);
  const r: Retrieval = await retrieve(deps.readerSql, deps.getIndex, { question: query || red, country: state.country, lang, region: state.region, domain: state.domain, allowDemo: deps.allowDemo === true, openDomains: deps.openDomains }, deps.now?.());
  if (!state.domain && r.entries[0]) {
    state.domain = r.entries[0].category;
    for (const key of givenSlots(state.domain, state.problem.join(" "))) state.slots[key] ??= "given";
  }
  const trace: unknown[] = [{ searches: r.searches, language: r.usedLanguage, entries: r.entries.map((e) => ({ versionId: e.versionId, fingerprint: e.fingerprint, slug: e.slug, language: e.language, score: e.score, jurisdictions: e.jurisdictions })) }];

  // 5 bis. Règle d'arrêt « date passée » : les fiches ne couvrent que le droit en vigueur depuis leur date d'entrée en
  // vigueur. Une situation antérieure peut relever d'un autre droit : on ne l'analyse pas avec le droit actuel.
  const past = detectPastDate(state.problem.join(" "), deps.now?.() ?? new Date());
  const coveredFrom = r.entries.map((e) => e.validity.from).sort().at(-1);
  if (past && coveredFrom && past < coveredFrom) {
    const m = base(lang, "insufficient", T.pastDate(past, coveredFrom));
    m.flags = ["past_period", "professional_needed"];
    m.stop = "past_date";
    m.orientation = [...await verifiedResources(deps.readerSql, { country: state.country, region: state.region, domain: state.domain }, lang), { label: T.lawyer, basis: "reference" }];
    m.understanding = { facts: shortFacts(state), frame: frame(state), missing: [], hypotheses: [] };
    m.meta.retrievals = r.searches;
    return done(m, trace);
  }

  // 6. Une seule question à la fois, et seulement si elle est INDISPENSABLE (elle change le régime applicable) :
  //    pays (déjà traité), puis région pour un domaine régionalisé, puis une information indispensable du domaine.
  //    Une information facultative n'est jamais demandée en préalable : on répond et on la cite comme précision utile.
  //    Jamais deux fois la même question ; au plus deux tours de questions, ensuite on répond avec ce qu'on sait.
  const regionUnknown = state.country === "BE" && !state.region && state.slots.region !== "unknown";
  const regionMatters = (state.domain && REGIONAL_DOMAINS.has(state.domain)) || r.needsRegion;
  let question: Question | null = null;
  if (!state.skip && state.rounds < 2 && (r.entries.length || r.needsRegion)) {
    if (regionUnknown && regionMatters && !state.asked.includes("region")) question = regionQuestion(lang);
    else {
      const s = essentialSlots(state.domain).find((x) => !state.slots[x.key] && !state.asked.includes(x.key));
      if (s) question = { slot: s.key, text: s.q[lang].text, why: s.q[lang].why, options: [{ value: T.dontKnow, label: T.dontKnow }] };
    }
  }
  if (question) {
    state.rounds++;
    state.asked.push(question.slot);
    const m = base(lang, "clarification", T.clarify);
    m.questions = [question];
    m.understanding = { facts: shortFacts(state), frame: frame(state), missing: [], hypotheses: [] };
    m.meta.retrievals = r.searches;
    state.pending = [question.slot];
    return done(m, trace);
  }

  // 7. Pas de fiche vérifiée applicable : on le dit (phrase imposée), on n'invente rien.
  const urgent = state.problem.some((p) => detectUrgency(p));
  if (!r.entries.length) {
    const m = base(lang, "insufficient", T.insufficient);
    m.stop = "no_verified_source";
    m.flags = [...new Set<Flag>(["no_source", "insufficient", "professional_needed", ...(r.needsRegion ? ["unknown_jurisdiction" as const] : []), ...(urgent ? ["urgent" as const] : []), ...(injection ? ["injection_attempt" as const] : [])])];
    m.orientation = [...await verifiedResources(deps.readerSql, { country: state.country, region: state.region, domain: state.domain }, lang), { label: T.lawyer, basis: "reference" }];
    m.understanding = { facts: shortFacts(state), frame: frame(state), missing: [], hypotheses: [] };
    m.meta.retrievals = r.searches;
    await record(deps.sql, { feature: deps.feature ?? "lawgan.answer", provider: "none", model: "none", userId: ctx.userId, anonymous: ctx.anonymous, latencyMs: Date.now() - t0, retrievals: r.searches, noSource: true });
    return done(m, trace);
  }

  // 8. Rédaction : fournisseurs payants dans l'ordre (budget réservé AVANT l'appel), sinon mode extractif gratuit.
  ctx.onPhase?.("writing");
  const flags = new Set<Flag>(r.flags);
  let draft: Draft | null = null;
  let used = { provider: "extractive", model: "extractive-v1", tokensIn: 0, tokensOut: 0, costUsd: 0 };
  const userText = state.problem.join("\n");
  const sys = systemPrompt(lang);
  const usr = userPrompt({ conversation: state.problem, frame: frame(state) as Record<string, string | null>, passages: r.passages });
  for (const [i, p] of deps.providers.entries()) {
    const key = `${p.name}:${p.model}`;
    if (!deps.breaker.available(key)) { if (i === 0) flags.add("provider_fallback"); continue; }
    const price = p.paid ? priceOf(p.model, deps.prices) : [0, 0] as [number, number];
    if (!price) { if (i === 0) flags.add("provider_fallback"); continue; }
    const maxOut = deps.maxOutputTokens ?? 3000;
    const estIn = estimateTokens(sys.length + usr.length);
    let reservation: Awaited<ReturnType<typeof reserve>> | null = null;
    if (p.paid) {
      reservation = await reserve(deps.sql, { feature: deps.feature ?? "lawgan.answer", provider: p.name, model: p.model, userId: ctx.userId, anonymous: ctx.anonymous,
        maxCostUsd: costOf(price, estIn, maxOut), limits: deps.limits, anonToday: ctx.anonToday });
      if (!reservation.ok) break; // budget ou plafond atteint : passage direct au mode extractif gratuit
    }
    const started = Date.now();
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), deps.timeoutMs ?? 60_000);
    try {
      const out = await p.generate({ system: sys, user: usr, schema: OUTPUT_SCHEMA as unknown as Record<string, unknown>, maxTokens: maxOut, signal: ac.signal });
      const j = out.json as { facts?: string[]; missing?: string[]; hypotheses?: string[]; claims?: Draft["claims"]; needs_professional?: boolean };
      if (!j || !Array.isArray(j.claims)) throw Object.assign(new ProviderError("invalid_output", "Sortie non conforme"), { tokensIn: out.tokensIn, tokensOut: out.tokensOut, model: out.model });
      const cost = p.paid ? costOf(priceOf(out.model, deps.prices) ?? price, out.tokensIn, out.tokensOut) : 0;
      if (reservation?.ok) await settle(deps.sql, reservation.id, { outcome: "ok", model: out.model, tokensIn: out.tokensIn, tokensOut: out.tokensOut, costUsd: cost, latencyMs: Date.now() - started, retrievals: r.searches, noSource: false });
      draft = { facts: j.facts ?? [], missing: j.missing ?? [], hypotheses: j.hypotheses ?? [], claims: j.claims, needsProfessional: !!j.needs_professional };
      used = { provider: p.name, model: out.model, tokensIn: out.tokensIn, tokensOut: out.tokensOut, costUsd: cost };
      deps.breaker.success(key);
      if (i > 0) flags.add("provider_fallback");
      break;
    } catch (e) {
      const pe = e instanceof ProviderError ? e : new ProviderError("provider_error", "Erreur");
      const u = e as { tokensIn?: number; tokensOut?: number; model?: string };
      const cost = p.paid && u.tokensIn ? costOf(price, u.tokensIn, u.tokensOut ?? 0) : 0;
      if (reservation?.ok) await settle(deps.sql, reservation.id, { outcome: pe.code, model: u.model ?? p.model, tokensIn: u.tokensIn ?? 0, tokensOut: u.tokensOut ?? 0, costUsd: cost, latencyMs: Date.now() - started, retrievals: r.searches, noSource: false });
      deps.breaker.failure(key);
      flags.add("provider_fallback");
    } finally {
      clearTimeout(timer);
    }
  }
  if (!draft) {
    draft = extractiveDraft(r.passages);
    flags.add("extractive_only");
    await record(deps.sql, { feature: deps.feature ?? "lawgan.answer", provider: "extractive", model: "extractive-v1", userId: ctx.userId, anonymous: ctx.anonymous, latencyMs: Date.now() - t0, retrievals: r.searches, noSource: false });
  }

  // 9. Vérification en code de chaque phrase, puis incertitudes et orientation.
  ctx.onPhase?.("verifying");
  const v = verify({ draft, passages: r.passages, userText, lang });
  const citations: Citation[] = [...new Set(v.claims.flatMap((c) => c.cites))].map((id) => r.citations.get(id)!).filter(Boolean);
  const supported = v.claims.filter((c) => c.status === "supported" || c.translated);
  const m = base(lang, supported.length ? "answer" : "insufficient", supported.length ? (flags.has("fictitious_demo") ? T.demoIntro : T.answerIntro) : T.insufficient);
  if (flags.has("language_fallback") && r.usedLanguage) m.intro += " " + T.fallbackIntro(T.langName[r.usedLanguage]);
  m.claims = supported.length ? v.claims : [];
  m.citations = supported.length ? citations : [];
  const regional = state.domain && REGIONAL_DOMAINS.has(state.domain);
  if (state.country === "BE" && !state.region && regional) flags.add("unknown_jurisdiction");
  if (m.claims.some((c) => c.section === "deadlines")) flags.add("deadline_matters");
  const missingDates = slotsFor(state.domain).filter((s) => s.date && !state.slots[s.key]);
  if (missingDates.length) flags.add("missing_date");
  // Indispensable resté inconnu (« je ne sais pas », questions épuisées) : la réponse reste générale et le dit.
  const essentialMissing = essentialSlots(state.domain).filter((s) => !state.slots[s.key] || state.slots[s.key] === "unknown");
  const stillMissing = [...essentialMissing, ...optionalSlots(state.domain).filter((s) => !state.slots[s.key])];
  if (essentialMissing.length && m.kind === "answer") flags.add("assumptions_used");
  if (urgent) flags.add("urgent");
  if (injection) flags.add("injection_attempt");
  if (!supported.length) { flags.add("insufficient"); flags.add("professional_needed"); }
  if (draft.needsProfessional || urgent || flags.has("possible_contradiction") || (state.domain && PROFESSIONAL_DOMAINS.has(state.domain))) flags.add("professional_needed");
  m.flags = [...flags];
  m.verification = v.report;
  m.understanding = {
    facts: v.facts.length ? v.facts : shortFacts(state),
    frame: frame(state),
    missing: stillMissing.map((s) => s.q[lang].text),
    hypotheses: v.hypotheses,
  };
  m.orientation = answerOrientation(lang, citations, flags.has("professional_needed"));
  // Ressources vérifiées (registre 0014) : avant le renvoi général vers un avocat, jamais à la place des organismes de la fiche.
  if (flags.has("professional_needed")) {
    const res = await verifiedResources(deps.readerSql, { country: state.country, region: state.region, domain: state.domain }, lang);
    const general = m.orientation.findIndex((o) => o.basis === "reference");
    m.orientation.splice(general < 0 ? m.orientation.length : general, 0, ...res.filter((x) => !m.orientation.some((o) => o.url === x.url)));
  }
  m.meta = { provider: used.provider, model: used.model, promptVersion: PROMPT_VERSION, tokensIn: used.tokensIn, tokensOut: used.tokensOut, costUsd: used.costUsd, latencyMs: 0, retrievals: r.searches };
  trace.push({ verification: { kept: v.report.kept, downgraded: v.report.downgraded, removed: v.report.removed.map((x) => x.reason) } });
  return done(m, trace);
}

export interface AskInput {
  owner: store.Owner; conversationId?: string | null; text: string; uiLang: Lang; action?: "skip"; onPhase?: (p: Phase) => void;
  /** La personne a lu et accepté l'avertissement (elle parle à une IA ; ne pas donner de données identifiantes ou sensibles). */
  acknowledged?: boolean;
}
export interface AskResult { conversationId: string; userMessageId: string; messageId: string; message: AssistantMessage }

/** Étape persistée : charge la conversation (du seul propriétaire), répond, enregistre (chiffré). */
export async function ask(deps: EngineDeps, input: AskInput): Promise<AskResult | null> {
  let conv = input.conversationId ? await store.loadConversation(deps.sql, deps.keyring, input.owner, input.conversationId) : null;
  if (input.conversationId && !conv) return null;
  // Aucune situation n'est traitée avant la prise de connaissance (RGPD art. 9 : données possiblement sensibles ;
  // AI Act art. 50 : la personne sait qu'elle parle à une IA). Rien n'est enregistré dans ce cas.
  const acknowledgedAt = conv?.state.acknowledgedAt ?? (input.acknowledged === true ? (deps.now?.() ?? new Date()).toISOString() : null);
  if (!acknowledgedAt) throw new AcknowledgementRequired();
  const anonToday = "anonKeyHash" in input.owner ? await store.anonAnswersToday(deps.sql, input.owner.anonKeyHash) : 0;
  const userId = "userId" in input.owner ? input.owner.userId : null;
  const res = await step(deps, conv?.state ?? null, input.text, { userId, anonymous: !userId, anonToday, action: input.action, onPhase: input.onPhase }, input.uiLang);
  res.state.acknowledgedAt = acknowledgedAt;
  const id = conv?.id ?? (await store.createConversation(deps.sql, deps.keyring, input.owner, res.state, input.text));
  const userMessageId = await store.addUserMessage(deps.sql, deps.keyring, id, input.text.trim().slice(0, MAX_INPUT));
  const messageId = await store.addAssistantMessage(deps.sql, deps.keyring, id, res.message, res.trace);
  await store.saveState(deps.sql, deps.keyring, input.owner, id, res.state, res.jurisdiction);
  return { conversationId: id, userMessageId, messageId, message: res.message };
}
