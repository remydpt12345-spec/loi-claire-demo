import type { Lang } from "@loi-claire/search";
export type { Lang };

/** Nature d'une réponse de Lawgan. Seule `answer` contient des règles ; toutes passent par la vérification. */
export type Kind = "clarification" | "answer" | "insufficient" | "not_covered" | "safety" | "unavailable" | "refused";

/** Sections de réponse (A à J du cahier des charges). Une réponse n'affiche que les sections réellement remplies. */
export const ANSWER_SECTIONS = ["understanding", "rule", "conditions", "exceptions", "rights", "options", "steps", "deadlines", "documents", "sources"] as const;
export type AnswerSection = (typeof ANSWER_SECTIONS)[number];
export type ClaimSection = Exclude<AnswerSection, "understanding" | "sources">;

/** Statut d'une phrase après vérification : seules `supported` sont présentées comme des règles documentées. */
export type ClaimStatus = "supported" | "uncertain";
/** Nature d'une phrase : règle documentée, application aux faits de l'utilisateur, ou hypothèse. */
export type ClaimNature = "rule" | "analysis" | "hypothesis";

export interface Claim { section: ClaimSection; text: string; nature: ClaimNature; status: ClaimStatus; cites: string[]; translated?: boolean }

export type Flag =
  | "no_source" | "insufficient" | "possible_contradiction" | "unknown_jurisdiction" | "missing_date" | "old_verification" | "review_overdue"
  | "urgent" | "safety" | "deadline_matters" | "professional_needed" | "language_fallback" | "injection_attempt" | "fictitious_demo"
  | "assumptions_used" | "provider_fallback" | "extractive_only" | "past_period";

/**
 * Les quatre états de réponse du prompt maître. Aucun pourcentage de confiance n'est jamais affiché.
 *  - general_information : information générale étayée par des fiches validées ;
 *  - contextual_analysis : la même, rapportée à des faits que la personne a donnés (cadre et précisions) ;
 *  - clarification_needed : il manque un fait déterminant ; on le demande au lieu de le supposer ;
 *  - professional_orientation : Lawgan s'arrête et oriente (danger, hors couverture, sources insuffisantes…).
 */
export const RESPONSE_STATES = ["general_information", "contextual_analysis", "clarification_needed", "professional_orientation"] as const;
export type ResponseState = (typeof RESPONSE_STATES)[number];

/** Règles d'arrêt : pourquoi Lawgan n'est pas allé plus loin (expliqué à la personne par le texte d'introduction). */
export const STOP_RULES = ["danger", "injection", "country_unknown", "country_not_covered", "past_date", "no_verified_source", "budget", "unavailable"] as const;
export type StopRule = (typeof STOP_RULES)[number];

/** Passage d'une fiche validée remis au modèle (identifiant P1, P2…) : la seule matière citable. */
export interface Passage {
  id: string;
  entry: number;
  section: string;
  text: string;
  language: Lang;
}

/** Citation structurée, toujours reliée à une version exacte de fiche ET à une version exacte de source. */
export interface Citation {
  passageId: string;
  passage: string;
  passageSection: string;
  fiche: { contentId: string; slug: string; versionId: string; versionNo: number; fingerprint: string; title: string; language: Lang; country: string;
    jurisdictions: string[]; validFrom: string; validTo: string | null; verifiedAt: string; reviewDueAt: string | null; category: string };
  sources: {
    sourceId: string; sourceVersionId: string; title: string; versionLabel: string; pinpoint: string; excerpt: string; sourceExcerpt: string | null;
    url: string; isOfficial: boolean; language: string; inForceFrom: string; inForceTo: string | null; section: string;
  }[];
}

export interface Question { slot: string; text: string; why: string; options?: { value: string; label: string }[] }
/**
 * Orientation proposée. `verified_resource` : ressource du registre vérifiée par l'équipe (0014), avec sa page officielle
 * et la date de vérification ; jamais de disponibilité ni de délai de réponse.
 */
export interface Orientation {
  label: string; basis: "fiche" | "reference" | "verified_resource"; passageId?: string; url?: string;
  phone?: string; kind?: string; cost?: "free" | "conditional" | "paid" | "unknown"; verifiedOn?: string;
}

export interface Understanding {
  /** Ce que l'utilisateur a dit (repris de ses messages, jamais inventé). */
  facts: string[];
  /** Ce que Lawgan a retenu comme cadre : pays, région, juridiction, domaine. */
  frame: { country: string | null; region: string | null; jurisdiction: string | null; domain: string | null };
  missing: string[];
  hypotheses: string[];
}

export interface VerificationReport { kept: number; downgraded: number; removed: { reason: string }[] }

export interface AssistantMessage {
  kind: Kind;
  /** État de réponse (prompt maître), dérivé du type et du contexte. */
  state: ResponseState;
  /** Règle d'arrêt appliquée, s'il y en a une. */
  stop?: StopRule;
  lang: Lang;
  /** Phrase d'introduction neutre (textes de l'interface, jamais du droit). */
  intro: string;
  understanding?: Understanding;
  claims: Claim[];
  citations: Citation[];
  questions: Question[];
  orientation: Orientation[];
  flags: Flag[];
  verification?: VerificationReport;
  meta: { provider: string; model: string; promptVersion: string; tokensIn: number; tokensOut: number; costUsd: number; latencyMs: number; retrievals: number };
}

export type Region = "BE-WAL" | "BE-BRU" | "BE-VLG";

/** État de la conversation (chiffré en base) : le cadre établi et les questions déjà posées. */
export interface ConversationState {
  lang: Lang;
  country: string | null;
  countryCandidates: string[];
  region: Region | null;
  domain: string | null;
  /** Créneaux d'information déjà obtenus (clé → texte de l'utilisateur, déjà caviardé). */
  slots: Record<string, string>;
  asked: string[];
  rounds: number;
  /** L'utilisateur a demandé une réponse sans plus de questions. */
  skip: boolean;
  /** Messages de l'utilisateur relatifs au problème (caviardés), pour la recherche. */
  problem: string[];
  pending: string[];
  /** Moment où la personne a pris connaissance de l'avertissement (IA, données sensibles). Exigé avant le 1er message. */
  acknowledgedAt?: string;
}

export const emptyState = (lang: Lang): ConversationState => ({
  lang, country: null, countryCandidates: [], region: null, domain: null, slots: {}, asked: [], rounds: 0, skip: false, problem: [], pending: [],
});
