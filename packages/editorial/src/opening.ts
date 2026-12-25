import type { Sql } from "@loi-claire/db";
import policyFile from "../data/politique-ouverture-lawgan.json" with { type: "json" };

/**
 * Politique d'ouverture de Lawgan : une liste de critères, tous exigés, vérifiés sur l'état RÉEL de la base.
 * - Une valeur non décidée (null, liste vide) ferme Lawgan : il n'y a aucun seuil par défaut choisi à la place des juristes.
 * - Réévaluée en continu par le site : dès qu'un critère tombe (fiche suspendue, source périmée…), Lawgan se referme seul.
 * - Ce module n'OUVRE rien : LAWGAN_ENABLED et l'approbation de la direction restent nécessaires.
 */
export interface OpeningPolicy {
  version: number; status: "proposition" | "approuvee"; approvedBy: string | null; approvedOn: string | null; country: string; languages: string[];
  minCardsTotal: number | null;
  domains: { category: string; minCards: number | null; requiredTopics: string[]; proposedTopics: string[] }[];
  qualifiedProfessions: string[]; maxHierarchyLevel: number; maxSourceCheckAgeDays: number; maxUnreliableShare: number;
  maxOpenReports: number | null; minOrientationPerDomain: number;
  manualConfirmations: { key: string; label: string; confirmedBy: string | null; confirmedOn: string | null }[];
}
export const OPENING_POLICY = policyFile as unknown as OpeningPolicy;

export const OPENING_CRITERIA = ["policy_approved", "total_cards", "domain_cards", "required_topics", "professional_validation", "primary_sources", "source_freshness",
  "exceptions_and_deadlines", "validity_periods", "translations", "orientation", "reliability", "open_reports", "manual_confirmations"] as const;
export type OpeningCriterion = (typeof OPENING_CRITERIA)[number];
export interface CriterionResult { key: OpeningCriterion; state: "met" | "unmet" | "undecided"; measured: string; missing: string[] }
export interface OpeningReport { ready: boolean; policyVersion: number; policyStatus: OpeningPolicy["status"]; evaluatedAt: string; criteria: CriterionResult[] }

export interface OpeningCard {
  slug: string; category: string; language: string; validatorProfession: string | null; validatorVerified: boolean;
  bestLevel: number | null; oldestCheckDays: number | null; hasExceptions: boolean; hasDeadlines: boolean; hasValidity: boolean; superseded: boolean;
}
export interface OpeningFacts { cards: OpeningCard[]; published: number; openReports: number; orientation: Record<string, number> }

/** Décision pure (sans base) : facile à tester et à relire. */
export function judgeOpening(p: OpeningPolicy, f: OpeningFacts, now = new Date()): OpeningReport {
  const domains = p.domains.map((d) => d.category);
  const announced = f.cards.filter((c) => domains.includes(c.category));
  const bySlug = new Map<string, OpeningCard[]>();
  for (const c of announced) bySlug.set(c.slug, [...(bySlug.get(c.slug) ?? []), c]);
  // Une fiche ne compte que si elle existe, fiable, dans TOUTES les langues annoncées.
  const complete = [...bySlug.entries()].filter(([, cs]) => p.languages.every((l) => cs.some((c) => c.language === l)));
  const countIn = (category: string) => complete.filter(([, cs]) => cs[0]!.category === category).length;
  const name = (c: OpeningCard) => `${c.slug} (${c.language})`;
  const failing = (test: (c: OpeningCard) => boolean) => announced.filter((c) => !test(c)).map(name);
  const all = (key: OpeningCriterion, bad: string[]): CriterionResult => ({
    key, state: announced.length > 0 && bad.length === 0 ? "met" : "unmet", measured: `${announced.length - bad.length}/${announced.length}`, missing: bad,
  });
  const approved = p.status === "approuvee" && !!p.approvedBy && !!p.approvedOn;
  const undecidedDomains = p.domains.filter((d) => d.minCards == null).map((d) => d.category);
  const undecidedTopics = p.domains.filter((d) => !d.requiredTopics.length).map((d) => d.category);
  const missingTopics = p.domains.flatMap((d) => d.requiredTopics.filter((t) => !complete.some(([slug]) => slug === t)));
  const shortDomains = p.domains.filter((d) => d.minCards != null && countIn(d.category) < d.minCards).map((d) => `${d.category} : ${countIn(d.category)}/${d.minCards}`);
  const partial = [...bySlug.keys()].filter((s) => !complete.some(([c]) => c === s));
  const unreliable = f.published === 0 ? 1 : (f.published - f.cards.length) / f.published;
  const noOrientation = domains.filter((d) => (f.orientation[d] ?? 0) < p.minOrientationPerDomain);
  const unconfirmed = p.manualConfirmations.filter((m) => !m.confirmedBy || !m.confirmedOn).map((m) => m.label);
  const criteria: CriterionResult[] = [
    { key: "policy_approved", state: approved ? "met" : "undecided", measured: p.status, missing: [] },
    { key: "total_cards", state: p.minCardsTotal == null ? "undecided" : complete.length >= p.minCardsTotal ? "met" : "unmet", measured: `${complete.length}/${p.minCardsTotal ?? "?"}`, missing: [] },
    { key: "domain_cards", state: undecidedDomains.length || !domains.length ? "undecided" : shortDomains.length ? "unmet" : "met",
      measured: p.domains.map((d) => `${d.category} ${countIn(d.category)}/${d.minCards ?? "?"}`).join(" · "), missing: shortDomains },
    { key: "required_topics", state: undecidedTopics.length || !domains.length ? "undecided" : missingTopics.length ? "unmet" : "met",
      measured: `${p.domains.flatMap((d) => d.requiredTopics).length - missingTopics.length}/${p.domains.flatMap((d) => d.requiredTopics).length}`, missing: undecidedTopics.length ? undecidedTopics : missingTopics },
    all("professional_validation", failing((c) => c.validatorVerified && !!c.validatorProfession && p.qualifiedProfessions.includes(c.validatorProfession))),
    all("primary_sources", failing((c) => c.bestLevel != null && c.bestLevel <= p.maxHierarchyLevel)),
    all("source_freshness", failing((c) => c.oldestCheckDays != null && c.oldestCheckDays <= p.maxSourceCheckAgeDays)),
    all("exceptions_and_deadlines", failing((c) => c.hasExceptions && c.hasDeadlines)),
    all("validity_periods", failing((c) => c.hasValidity)),
    all("translations", [...partial, ...announced.filter((c) => c.superseded).map(name)]),
    { key: "orientation", state: domains.length && !noOrientation.length ? "met" : "unmet", measured: domains.map((d) => `${d} ${f.orientation[d] ?? 0}`).join(" · "), missing: noOrientation },
    { key: "reliability", state: f.published > 0 && unreliable <= p.maxUnreliableShare ? "met" : "unmet", measured: f.published ? `${Math.round((1 - unreliable) * 100)} %` : "0", missing: [] },
    { key: "open_reports", state: p.maxOpenReports == null ? "undecided" : f.openReports <= p.maxOpenReports ? "met" : "unmet", measured: `${f.openReports}/${p.maxOpenReports ?? "?"}`, missing: [] },
    { key: "manual_confirmations", state: unconfirmed.length ? "undecided" : "met", measured: `${p.manualConfirmations.length - unconfirmed.length}/${p.manualConfirmations.length}`, missing: unconfirmed },
  ];
  // « translations » : une fiche partielle bloque déjà la couverture ; le compte se lit en fiches, pas en versions.
  return { ready: criteria.every((c) => c.state === "met"), policyVersion: p.version, policyStatus: p.status, evaluatedAt: now.toISOString(), criteria };
}

export async function openingFacts(sql: Sql, p: OpeningPolicy = OPENING_POLICY): Promise<OpeningFacts> {
  const cards = await sql<{ slug: string; category: string; language: string; profession: string | null; verified: boolean | null; best_level: number | null; check_days: number | null;
    has_exceptions: boolean; has_deadlines: boolean; has_validity: boolean; superseded: boolean }[]>`
    select k.slug, k.category, k.language, val.profession, val.verified, src.best_level, src.check_days,
           (length(btrim(coalesce(k.sections->>'exceptions', ''))) > 0 or exists (select 1 from content.knowledge_statements s where s.version_id = k.version_id and s.kind in ('exception', 'derogation'))) as has_exceptions,
           (length(btrim(coalesce(k.sections->>'deadlines', ''))) > 0 or exists (select 1 from content.knowledge_statements s where s.version_id = k.version_id and s.kind = 'deadline')) as has_deadlines,
           (k.valid_from is not null and k.review_due_at is not null and k.review_due_at >= current_date) as has_validity,
           exists (select 1 from content.legal_content_versions v join content.legal_content_versions o on o.id = v.translation_of_id
                     join content.legal_content_versions n on n.content_id = o.content_id and n.language_code = o.language_code and n.version_no > o.version_no and n.status::text = 'published'
                    where v.id = k.version_id) as superseded
    from content.v_lawgan_corpus k
    left join lateral (
      -- La validation qui porte sur le texte publié (même empreinte), avec la qualification figée ce jour-là.
      select r.reviewer_snapshot->'profile'->>'profession' as profession, r.reviewer_snapshot->'profile'->>'verification_status' = 'verified' as verified
      from private.editorial_reviews r where r.version_id = k.version_id and r.kind = 'legal_validation' and r.decision = 'approve' and r.fingerprint = k.fingerprint
      order by r.created_at desc limit 1) val on true
    left join lateral (
      select min(coalesce(s.hierarchy_level, content.default_hierarchy_level(s.kind::text)))::int as best_level, max(current_date - sv.verified_at::date)::int as check_days
      from content.legal_content_version_sources vs join content.legal_source_versions sv on sv.id = vs.source_version_id join content.legal_sources s on s.id = sv.source_id
      where vs.version_id = k.version_id and s.is_official and s.status = 'active' and sv.verification_status = 'verified'
        and sv.in_force_from <= current_date and (sv.in_force_to is null or sv.in_force_to > current_date)) src on true
    where k.country = ${p.country}`;
  const [n] = await sql<{ published: number; reports: number }[]>`
    select (select count(*)::int from content.legal_content_versions v join content.legal_contents c on c.id = v.content_id join content.countries co on co.id = c.country_id
             where v.status::text = 'published' and c.archived_at is null and co.iso2 = ${p.country}) as published,
           (select count(*)::int from private.lawgan_reports r where r.status <> 'closed' and (r.country_iso2 is null or r.country_iso2 = ${p.country})) as reports`;
  const orientation = await sql<{ domain: string; n: number }[]>`
    select d as domain, count(distinct r.id)::int as n from content.v_orientation_resources r cross join lateral unnest(r.domains) d where r.country = ${p.country} group by d`;
  return {
    cards: cards.map((c) => ({ slug: c.slug, category: c.category, language: c.language, validatorProfession: c.profession, validatorVerified: c.verified === true, bestLevel: c.best_level,
      oldestCheckDays: c.check_days, hasExceptions: c.has_exceptions, hasDeadlines: c.has_deadlines, hasValidity: c.has_validity, superseded: c.superseded })),
    published: n!.published, openReports: n!.reports, orientation: Object.fromEntries(orientation.map((o) => [o.domain, o.n])),
  };
}

export async function openingReport(sql: Sql, p: OpeningPolicy = OPENING_POLICY): Promise<OpeningReport> {
  return judgeOpening(p, await openingFacts(sql, p));
}
