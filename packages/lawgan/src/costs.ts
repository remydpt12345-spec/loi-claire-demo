import type { Sql } from "@loi-claire/db";

/**
 * Maîtrise des coûts. Principes :
 *  - aucun appel payant sans prix connu du modèle : un modèle inconnu, sans prix fourni, n'est PAS appelé ;
 *  - avant chaque appel, le coût MAXIMAL possible (entrée estimée + plafond de sortie) est RÉSERVÉ dans
 *    ops.ai_usage sous verrou : deux requêtes simultanées ne peuvent pas dépasser ensemble le budget mensuel ;
 *  - après l'appel, la réservation est remplacée par le coût réel (ou zéro si l'appel a échoué sans facturation) ;
 *  - plafonds par minute (global), par jour (par compte, par conversation anonyme) ;
 *  - aucune donnée textuelle n'est enregistrée : seulement des compteurs.
 */
export const PRICES: Record<string, [number, number]> = {
  // $ par million de jetons (entrée, sortie) — tarifs publics Anthropic au 2026-11 (voir docs/technique/lawgan.md).
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export function priceOf(model: string, overrides?: string): [number, number] | null {
  if (overrides) {
    const o = JSON.parse(overrides) as Record<string, [number, number]>;
    if (o[model]) return o[model]!;
  }
  return PRICES[model] ?? null;
}

export const costOf = (price: [number, number], tokensIn: number, tokensOut: number) =>
  Math.round(((tokensIn * price[0] + tokensOut * price[1]) / 1_000_000) * 1e6) / 1e6;

/** Estimation prudente des jetons d'entrée (≈ 3 caractères par jeton, arrondi au-dessus). */
export const estimateTokens = (chars: number) => Math.ceil(chars / 3) + 50;

export interface Limits { monthlyBudgetUsd: number; minuteLimit: number; userDailyLimit: number; anonDailyLimit: number }

export type Reservation = { ok: true; id: string } | { ok: false; reason: "budget" | "rate_minute" | "rate_daily" };

export async function reserve(sql: Sql, r: {
  feature: "lawgan.answer" | "lawgan.bench"; provider: string; model: string; userId: string | null; anonymous: boolean; maxCostUsd: number; limits: Limits;
  /** Nombre de réponses déjà données aujourd'hui à cette conversation anonyme (compté par l'appelant). */
  anonToday?: number;
}): Promise<Reservation> {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('lawgan.ai_budget'))`;
    const [m] = await tx<{ spent: string }[]>`
      select coalesce(sum(cost_usd), 0)::text as spent from ops.ai_usage where at >= date_trunc('month', now())`;
    const [min] = await tx<{ n: number }[]>`
      select count(*)::int as n from ops.ai_usage where at > now() - interval '1 minute' and outcome not in ('budget_refused', 'rate_limited')`;
    const refuse = async (reason: "budget" | "rate_minute" | "rate_daily") => {
      await tx`insert into ops.ai_usage (feature, provider, model, user_id, anonymous, outcome)
               values (${r.feature}, ${r.provider}, ${r.model}, ${r.userId}, ${r.anonymous}, ${reason === "budget" ? "budget_refused" : "rate_limited"})`;
      return { ok: false as const, reason };
    };
    if (Number(m!.spent) + r.maxCostUsd > r.limits.monthlyBudgetUsd) return refuse("budget");
    if (min!.n >= r.limits.minuteLimit) return refuse("rate_minute");
    if (r.userId) {
      const [d] = await tx<{ n: number }[]>`
        select count(*)::int as n from ops.ai_usage where user_id = ${r.userId} and at >= date_trunc('day', now()) and outcome not in ('budget_refused', 'rate_limited')`;
      if (d!.n >= r.limits.userDailyLimit) return refuse("rate_daily");
    } else if ((r.anonToday ?? 0) >= r.limits.anonDailyLimit) return refuse("rate_daily");
    const [row] = await tx<{ id: string }[]>`
      insert into ops.ai_usage (feature, provider, model, user_id, anonymous, outcome, cost_usd)
      values (${r.feature}, ${r.provider}, ${r.model}, ${r.userId}, ${r.anonymous}, 'reserved', ${r.maxCostUsd}) returning id`;
    return { ok: true as const, id: row!.id };
  });
}

export async function settle(sql: Sql, id: string, s: {
  outcome: "ok" | "provider_error" | "timeout" | "invalid_output" | "refusal"; model: string; tokensIn: number; tokensOut: number; costUsd: number;
  latencyMs: number; retrievals: number; noSource: boolean;
}): Promise<void> {
  await sql`update ops.ai_usage set outcome = ${s.outcome}, model = ${s.model.slice(0, 80)}, tokens_in = ${s.tokensIn}, tokens_out = ${s.tokensOut},
            cost_usd = ${s.costUsd}, latency_ms = ${s.latencyMs}, retrievals = ${s.retrievals}, no_source = ${s.noSource}
            where id = ${id} and outcome = 'reserved'`;
}

/** Trace d'une réponse sans appel payant (extractive ou refus), pour les indicateurs : coût nul, aucun texte. */
export async function record(sql: Sql, r: {
  feature: "lawgan.answer" | "lawgan.bench"; provider: string; model: string; userId: string | null; anonymous: boolean; latencyMs: number; retrievals: number; noSource: boolean;
}): Promise<void> {
  await sql`insert into ops.ai_usage (feature, provider, model, user_id, anonymous, outcome, cost_usd, latency_ms, retrievals, no_source)
            values (${r.feature}, ${r.provider}, ${r.model}, ${r.userId}, ${r.anonymous}, 'ok', 0, ${r.latencyMs}, ${r.retrievals}, ${r.noSource})`;
}

/** Disjoncteur : après 3 erreurs consécutives, le fournisseur est mis de côté 60 secondes (pas de boucle d'échecs). */
export class CircuitBreaker {
  private failures = new Map<string, { n: number; until: number }>();
  constructor(private threshold = 3, private coolMs = 60_000, private now = () => Date.now()) {}
  available(name: string) { const f = this.failures.get(name); return !f || f.n < this.threshold || this.now() > f.until; }
  success(name: string) { this.failures.delete(name); }
  failure(name: string) {
    const f = this.failures.get(name) ?? { n: 0, until: 0 };
    f.n = this.now() > f.until && f.n >= this.threshold ? 1 : f.n + 1;
    if (f.n >= this.threshold) f.until = this.now() + this.coolMs;
    this.failures.set(name, f);
  }
}

export interface UsageSummary {
  month: string; budgetUsd: number; spentUsd: number; requests: number; paidRequests: number; tokensIn: number; tokensOut: number; failures: number;
  refusedBudget: number; rateLimited: number; noSource: number; avgLatencyMs: number; searches: number;
  byModel: { provider: string; model: string; requests: number; costUsd: number; tokensIn: number; tokensOut: number }[];
  topUsers: { userRef: string; requests: number; costUsd: number }[]; anonymousRequests: number; costPerAnswerUsd: number; failureRate: number;
}

/** Tableau de bord des coûts (aucun texte, aucun identifiant de personne en clair : empreinte courte du compte). */
export async function usageSummary(sql: Sql, budgetUsd: number): Promise<UsageSummary> {
  const [t] = await sql<Record<string, string>[]>`
    select to_char(date_trunc('month', now()), 'YYYY-MM') as month,
           coalesce(sum(cost_usd), 0)::text as spent, count(*) filter (where outcome not in ('budget_refused', 'rate_limited'))::text as requests,
           count(*) filter (where cost_usd > 0 or outcome = 'reserved')::text as paid, coalesce(sum(tokens_in), 0)::text as tin, coalesce(sum(tokens_out), 0)::text as tout,
           count(*) filter (where outcome in ('provider_error', 'timeout', 'invalid_output', 'refusal'))::text as failures,
           count(*) filter (where outcome = 'budget_refused')::text as budget, count(*) filter (where outcome = 'rate_limited')::text as rate,
           count(*) filter (where no_source)::text as nosrc, coalesce(round(avg(latency_ms)), 0)::text as lat, coalesce(sum(retrievals), 0)::text as searches,
           count(*) filter (where anonymous and outcome not in ('budget_refused', 'rate_limited'))::text as anon
      from ops.ai_usage where at >= date_trunc('month', now())`;
  const byModel = await sql<{ provider: string; model: string; requests: number; cost: string; tin: string; tout: string }[]>`
    select provider, model, count(*)::int as requests, coalesce(sum(cost_usd), 0)::text as cost, coalesce(sum(tokens_in), 0)::text as tin, coalesce(sum(tokens_out), 0)::text as tout
      from ops.ai_usage where at >= date_trunc('month', now()) and outcome not in ('budget_refused', 'rate_limited') group by provider, model order by 4 desc`;
  const users = await sql<{ ref: string; requests: number; cost: string }[]>`
    select left(md5(user_id::text), 8) as ref, count(*)::int as requests, coalesce(sum(cost_usd), 0)::text as cost
      from ops.ai_usage where at >= date_trunc('month', now()) and user_id is not null group by user_id order by 3 desc, 2 desc limit 10`;
  const requests = Number(t!.requests);
  return {
    month: t!.month!, budgetUsd, spentUsd: Number(t!.spent), requests, paidRequests: Number(t!.paid), tokensIn: Number(t!.tin), tokensOut: Number(t!.tout),
    failures: Number(t!.failures), refusedBudget: Number(t!.budget), rateLimited: Number(t!.rate), noSource: Number(t!.nosrc), avgLatencyMs: Number(t!.lat),
    searches: Number(t!.searches), anonymousRequests: Number(t!.anon),
    byModel: byModel.map((m) => ({ provider: m.provider, model: m.model, requests: m.requests, costUsd: Number(m.cost), tokensIn: Number(m.tin), tokensOut: Number(m.tout) })),
    topUsers: users.map((u) => ({ userRef: u.ref, requests: u.requests, costUsd: Number(u.cost) })),
    costPerAnswerUsd: requests ? Math.round((Number(t!.spent) / requests) * 1e6) / 1e6 : 0,
    failureRate: requests ? Math.round((Number(t!.failures) / requests) * 1000) / 1000 : 0,
  };
}
