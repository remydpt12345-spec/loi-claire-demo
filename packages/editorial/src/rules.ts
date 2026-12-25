import { activeGrants, type Principal } from "@loi-claire/auth";
import type { Permission } from "@loi-claire/db/rbac";

/**
 * Règles éditoriales, côté application. Elles reflètent EXACTEMENT celles de la base (migration 0006) :
 * l'application s'en sert pour n'afficher que les actions permises et refuser tôt ; la base refuse de toute façon.
 */
export const STATUSES = [
  "draft", "writing", "source_check", "in_review", "changes_requested", "validated", "published", "to_revalidate", "archived",
] as const;
export type Status = (typeof STATUSES)[number];

/** Statuts où le texte se modifie. */
export const EDITABLE: readonly Status[] = ["draft", "writing", "changes_requested"];
/** Statuts où les citations de sources se modifient. */
export const CITATIONS_EDITABLE: readonly Status[] = ["draft", "writing", "source_check", "changes_requested"];

export const TRANSITIONS: Record<Status, readonly Status[]> = {
  draft: ["writing", "source_check", "archived"],
  writing: ["draft", "source_check", "archived"],
  source_check: ["writing", "in_review", "changes_requested", "archived"],
  in_review: ["validated", "changes_requested", "archived"],
  changes_requested: ["writing", "archived"],
  validated: ["published", "changes_requested", "archived"],
  published: ["to_revalidate", "archived"],
  to_revalidate: ["archived"],
  archived: [],
};

export function permissionFor(from: Status, to: Status): Permission {
  switch (to) {
    case "draft": case "writing": return "content.edit";
    case "source_check": return "content.submit_review";
    case "in_review": return "content.review";
    case "changes_requested": return from === "validated" ? "content.validate" : "content.review";
    case "validated": return "content.validate";
    case "published": return "content.publish";
    case "to_revalidate": return "content.flag";
    case "archived": return from === "draft" || from === "writing" ? "content.edit" : "content.archive";
  }
}

/** Transitions où l'auteur de la version ne peut pas agir (quatre yeux). */
export const NOT_BY_AUTHOR: readonly Status[] = ["in_review", "validated"];

export interface ContentScope {
  countryId: string;
  jurisdictionIds: readonly string[];
}

/**
 * Même règle que private.actor_can : attribution globale ou par pays entier → tout le pays ;
 * attributions limitées à des juridictions → elles doivent couvrir CHACUNE des juridictions de la fiche.
 */
export function canOnContent(p: Principal, permission: Permission, scope: ContentScope, now = new Date()): boolean {
  const grants = activeGrants(p, now).filter((g) => g.permissions.has(permission));
  if (grants.some((g) => g.scope === "global" || (g.countryId === scope.countryId && !g.jurisdictionId))) return true;
  if (!scope.jurisdictionIds.length) return false;
  return scope.jurisdictionIds.every((j) => grants.some((g) => g.countryId === scope.countryId && g.jurisdictionId === j));
}

/** Pays où la personne a au moins une attribution avec cette permission (y compris limitée à une juridiction). */
export function countriesTouched(p: Principal, permission: Permission, now = new Date()): "all" | string[] {
  const gs = activeGrants(p, now).filter((g) => g.permissions.has(permission));
  if (gs.some((g) => g.scope === "global")) return "all";
  return [...new Set(gs.map((g) => g.countryId!).filter(Boolean))];
}

export interface VersionFacts extends ContentScope {
  status: Status;
  authorId: string | null;
  origin: string;
  /** Personnes qui ont écrit dans cette version (0018) : elles ne la contrôlent, ne la valident ni ne la publient. */
  contributorIds?: readonly string[];
}

/** Transitions que CETTE personne peut tenter sur CETTE version (les pré-requis sont vérifiés par la base). */
export function allowedTransitions(p: Principal, v: VersionFacts, now = new Date()): Status[] {
  if (!p.userId) return [];
  return TRANSITIONS[v.status].filter((to) => {
    if (NOT_BY_AUTHOR.includes(to) && v.authorId === p.userId) return false;
    if ((NOT_BY_AUTHOR.includes(to) || to === "published") && v.contributorIds?.includes(p.userId!)) return false;
    return canOnContent(p, permissionFor(v.status, to), v, now);
  });
}

export const CHECKLIST = [
  "references", "territory", "temporal_validity", "conditions", "exceptions", "deadlines",
  "transitional_provisions", "sources_consistency", "clarity", "translation_quality",
] as const;

/** Sections du texte d'une fiche, dans l'ordre éditorial A → J. */
export const SECTIONS = [
  { letter: "A", key: "situation", column: "sections" },
  { letter: "B", key: "rule", column: "sections" },
  { letter: "C", key: "conditions", column: "sections" },
  { letter: "D", key: "exceptions", column: "sections" },
  { letter: "E", key: "rights_obligations", column: "rights_obligations" },
  { letter: "F", key: "procedure", column: "sections" },
  { letter: "G", key: "deadlines", column: "sections" },
  { letter: "H", key: "documents_needed", column: "sections" },
  { letter: "I", key: "competent_bodies", column: "sections" },
] as const;
/** J « Sources » = les citations liées à la version (table dédiée), jamais un texte libre. */

export const CITATION_SECTIONS = [
  "summary", "situation", "rule", "conditions", "exceptions", "procedure", "deadlines", "documents_needed",
  "competent_bodies", "regional_variants", "rights_obligations",
] as const;

export const SOURCE_KINDS = ["legislation", "regulation", "case_law", "official_publication", "official_guidance", "secondary"] as const;
export const ALERT_KINDS = [
  "review_due", "review_overdue", "source_recheck", "source_new_version", "source_unreachable", "source_obsolete",
  "legal_change_reported", "contradiction", "translation_late", "validation_renewal",
] as const;
/** Alertes qu'une personne peut lever à la main (les autres viennent du contrôle automatique). */
export const MANUAL_ALERTS = ["legal_change_reported", "contradiction", "source_recheck", "source_obsolete"] as const;
