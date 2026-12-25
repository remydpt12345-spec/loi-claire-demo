/**
 * Catalogue RBAC de Loi Claire : source de vérité relue en revue de code, synchronisée en base par `seed`.
 * - Les permissions sont distinctes des rôles : faire évoluer un rôle = changer sa liste ici (+ test).
 * - Aucune permission ne donne accès aux dossiers ou documents d'une autre personne : `*_own` uniquement.
 * - Tout rôle interne exige le second facteur (contrainte en base).
 */
export const PERMISSIONS = {
  "content.read": "Consulter les contenus publiés",
  "content.read_unpublished": "Consulter les brouillons et versions en relecture",
  "content.create": "Créer une fiche ou une nouvelle version",
  "content.edit": "Modifier un brouillon",
  "content.submit_review": "Soumettre une version à la vérification des sources",
  "content.review": "Vérifier les sources et relire juridiquement une version (jamais la sienne)",
  "content.flag": "Signaler une fiche à réviser (alerte, changement de la loi, contradiction)",
  "content.archive": "Archiver une version ou retirer une fiche publiée",
  "content.validate": "Valider juridiquement une version (quatre yeux)",
  "content.publish": "Publier une version validée",
  "sources.manage": "Gérer les sources officielles et leurs versions",
  "users.read": "Consulter la liste des comptes (sans contenu personnel)",
  "users.manage": "Suspendre ou réactiver un compte",
  "users.reset_mfa": "Réinitialiser le second facteur d'un compte (procédure encadrée)",
  "roles.assign": "Attribuer ou retirer des rôles",
  "countries.manage": "Gérer les pays et leurs langues",
  "countries.activate": "Activer ou suspendre un pays",
  "jurisdictions.manage": "Gérer les territoires et juridictions",
  "admin.access": "Accéder aux outils d'administration",
  "professionals.read": "Consulter les profils professionnels (coordonnées professionnelles, statut de vérification)",
  "professionals.manage": "Créer et tenir à jour les profils professionnels et leurs juridictions",
  "professionals.verify": "Vérifier les qualifications d'un professionnel, preuve à l'appui (jamais les siennes)",
  "assignments.manage": "Affecter, réaffecter et prioriser le travail éditorial",
  "operations.manage": "Suivre l'état du service, suspendre une fonctionnalité et gérer les accès à la bêta privée",
  "audit.read": "Consulter les journaux d'audit",
  "lawgan.review_flagged": "Lire les réponses Lawgan signalées (seulement la question et la réponse que la personne a choisi de transmettre)",
  "lawgan.usage_read": "Consulter les compteurs d'usage et de coût de Lawgan (aucun texte de conversation)",
  "account.manage_own": "Gérer son propre compte",
  "cases.read_own": "Consulter ses propres dossiers",
  "cases.write_own": "Créer et modifier ses propres dossiers",
  "documents.read_own": "Consulter ses propres documents",
  "documents.write_own": "Créer ses propres documents",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export type RoleKey =
  | "visitor" | "user" | "legal_writer" | "legal_reviewer" | "legal_validator" | "editorial_lead" | "publication_manager" | "jurisdiction_admin"
  | "country_admin" | "global_admin" | "auditor";

export interface RoleDef {
  key: RoleKey;
  scope: "implicit" | "global" | "country";
  internal: boolean;
  requiresMfa: boolean;
  assignable: boolean;
  rank: number;
  /** Le rôle ne donne de droits qu'avec un profil professionnel vérifié (par une autre personne), actif et non expiré dans ce pays. */
  requiresVerifiedProfile?: boolean;
  permissions: Permission[];
}

const OWN: Permission[] = ["account.manage_own", "cases.read_own", "cases.write_own", "documents.read_own", "documents.write_own"];

export const ROLES: RoleDef[] = [
  { key: "visitor", scope: "implicit", internal: false, requiresMfa: false, assignable: false, rank: 0, permissions: ["content.read"] },
  { key: "user", scope: "implicit", internal: false, requiresMfa: false, assignable: false, rank: 10, permissions: ["content.read", ...OWN] },
  {
    key: "legal_writer", scope: "country", internal: true, requiresMfa: true, assignable: true, rank: 30,
    permissions: ["admin.access", "content.read_unpublished", "content.create", "content.edit", "content.submit_review", "content.flag", "sources.manage"],
  },
  {
    key: "legal_reviewer", scope: "country", internal: true, requiresMfa: true, assignable: true, rank: 35, requiresVerifiedProfile: true,
    permissions: ["admin.access", "content.read_unpublished", "content.review", "content.flag", "lawgan.review_flagged"],
  },
  {
    key: "legal_validator", scope: "country", internal: true, requiresMfa: true, assignable: true, rank: 40, requiresVerifiedProfile: true,
    permissions: ["admin.access", "content.read_unpublished", "content.review", "content.validate", "content.publish", "content.flag", "content.archive", "lawgan.review_flagged"],
  },
  {
    // Responsable éditorial : organise le travail (affectations, priorités, échéances) sans rédiger ni valider à la place des autres.
    key: "editorial_lead", scope: "country", internal: true, requiresMfa: true, assignable: true, rank: 50,
    permissions: ["admin.access", "content.read_unpublished", "content.flag", "assignments.manage", "professionals.read", "lawgan.review_flagged"],
  },
  {
    // Responsable de publication (0018) : met en ligne une version DÉJÀ validée par un juriste, suspend ou retire. Ne rédige,
    // ne relit et ne valide jamais ; la levée d'une suspension reste au validateur.
    key: "publication_manager", scope: "country", internal: true, requiresMfa: true, assignable: true, rank: 45,
    permissions: ["admin.access", "content.read_unpublished", "content.publish", "content.flag", "content.archive"],
  },
  {
    // Administrateur de juridiction : constitue et vérifie le réseau de professionnels de sa juridiction (ou de son pays).
    key: "jurisdiction_admin", scope: "country", internal: true, requiresMfa: true, assignable: true, rank: 55,
    permissions: ["admin.access", "content.read_unpublished", "professionals.read", "professionals.manage", "professionals.verify", "assignments.manage"],
  },
  {
    key: "auditor", scope: "global", internal: true, requiresMfa: true, assignable: true, rank: 45,
    permissions: ["admin.access", "audit.read", "users.read"],
  },
  {
    key: "country_admin", scope: "country", internal: true, requiresMfa: true, assignable: true, rank: 60,
    permissions: [
      "admin.access", "content.read_unpublished", "content.flag", "content.archive", "users.read", "users.manage", "roles.assign",
      "jurisdictions.manage", "sources.manage", "professionals.read", "professionals.manage", "professionals.verify", "assignments.manage",
      "lawgan.review_flagged", "lawgan.usage_read",
    ],
  },
  {
    key: "global_admin", scope: "global", internal: true, requiresMfa: true, assignable: true, rank: 100,
    permissions: [
      "admin.access", "content.read_unpublished", "users.read", "users.manage", "users.reset_mfa", "roles.assign",
      "countries.manage", "countries.activate", "jurisdictions.manage", "sources.manage", "audit.read", "professionals.read", "lawgan.usage_read", "operations.manage",
    ],
  },
];
