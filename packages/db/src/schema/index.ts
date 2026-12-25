/**
 * Schéma Drizzle : description TYPÉE des tables, pour écrire des requêtes sûres.
 * La source de vérité est le SQL de `migrations/` ; le test `schema-drift.test.ts` vérifie que les deux concordent.
 */
import { sql } from "drizzle-orm";
import {
  bigint, boolean, char, date, integer, jsonb, numeric, pgEnum, pgSchema, primaryKey, smallint, text, timestamp, uuid,
} from "drizzle-orm/pg-core";

export type I18nLabel = { fr: string } & Partial<Record<string, string>>;

export const content = pgSchema("content");
export const privateSchema = pgSchema("private");
export const opsSchema = pgSchema("ops");

export const countryStatus = content.enum("country_status", ["draft", "validating", "active", "suspended"]);
export const territoryKind = content.enum("territory_kind", ["region", "province", "district", "municipality", "language_area", "other"]);
export const jurisdictionKind = content.enum("jurisdiction_kind", ["national", "federal", "regional", "community", "provincial", "local", "other"]);
export const sourceKind = content.enum("source_kind", ["legislation", "regulation", "official_guidance", "case_law", "official_publication", "secondary"]);
export const sourceStatus = content.enum("source_status", ["active", "broken_link", "repealed", "superseded"]);
export const legalContentKind = content.enum("legal_content_kind", ["guide", "procedure", "rule_summary"]);
export const versionStatus = content.enum("version_status", ["draft", "writing", "source_check", "in_review", "changes_requested", "validated", "published", "archived", "to_revalidate"]);
void pgEnum;

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const languages = content.table("languages", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  nativeName: text("native_name").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  position: smallint("position").notNull().default(0),
});

export const countries = content.table("countries", {
  id: uuid("id").primaryKey().defaultRandom(),
  iso2: char("iso2", { length: 2 }).notNull().unique(),
  names: jsonb("names").$type<I18nLabel>().notNull(),
  status: countryStatus("status").notNull().default("draft"),
  defaultLanguage: text("default_language").notNull(),
  activatedAt: ts("activated_at"),
  activatedBy: uuid("activated_by"),
  activationNote: text("activation_note"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const countryLanguages = content.table("country_languages", {
  countryId: uuid("country_id").notNull(),
  languageCode: text("language_code").notNull(),
  isOfficial: boolean("is_official").notNull(),
  enabled: boolean("enabled").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.countryId, t.languageCode] })]);

export const territories = content.table("territories", {
  id: uuid("id").primaryKey().defaultRandom(),
  countryId: uuid("country_id").notNull(),
  parentId: uuid("parent_id"),
  kind: territoryKind("kind").notNull(),
  code: text("code").notNull(),
  names: jsonb("names").$type<I18nLabel>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const jurisdictions = content.table("jurisdictions", {
  id: uuid("id").primaryKey().defaultRandom(),
  countryId: uuid("country_id").notNull(),
  parentId: uuid("parent_id"),
  kind: jurisdictionKind("kind").notNull(),
  code: text("code").notNull(),
  names: jsonb("names").$type<I18nLabel>().notNull(),
  description: jsonb("description").$type<I18nLabel>(),
  wholeCountry: boolean("whole_country").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const jurisdictionTerritories = content.table("jurisdiction_territories", {
  jurisdictionId: uuid("jurisdiction_id").notNull(),
  territoryId: uuid("territory_id").notNull(),
  note: text("note"),
}, (t) => [primaryKey({ columns: [t.jurisdictionId, t.territoryId] })]);

export const legalCategories = content.table("legal_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  names: jsonb("names").$type<I18nLabel>().notNull(),
  icon: text("icon").notNull(),
  position: smallint("position").notNull().default(0),
});

export const legalSources = content.table("legal_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  countryId: uuid("country_id").notNull(),
  jurisdictionId: uuid("jurisdiction_id"),
  kind: sourceKind("kind").notNull(),
  isOfficial: boolean("is_official").generatedAlwaysAs(sql`kind <> 'secondary'`),
  title: text("title").notNull(),
  reference: text("reference"),
  publisher: text("publisher").notNull(),
  url: text("url").notNull().unique(),
  languageCode: text("language_code").notNull(),
  status: sourceStatus("status").notNull().default("active"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  verificationStatus: text("verification_status").notNull().default("unverified"),
  lastCheckedAt: ts("last_checked_at"),
  lastCheckedBy: uuid("last_checked_by"),
  accessNote: text("access_note").notNull().default(""),
  createdBy: uuid("created_by"),
  hierarchyLevel: smallint("hierarchy_level"),
  // 0018
  issuingAuthority: text("issuing_authority").notNull().default(""),
  actDate: date("act_date"),
  officialIdentifier: text("official_identifier").notNull().default(""),
});

/** Retraits de Lawgan (0011) : journal en ajout seul ; le dernier événement d'une fiche fait foi. */
export const lawganExclusions = content.table("lawgan_exclusions", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentId: uuid("content_id").notNull(),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  reportId: uuid("report_id"),
  actorId: uuid("actor_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const legalSourceVersions = content.table("legal_source_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceId: uuid("source_id").notNull(),
  versionLabel: text("version_label").notNull(),
  inForceFrom: date("in_force_from").notNull(),
  inForceTo: date("in_force_to"),
  publishedOn: date("published_on"),
  excerpt: text("excerpt"),
  contentSha256: text("content_sha256"),
  retrievedAt: ts("retrieved_at").notNull(),
  retrievedBy: uuid("retrieved_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  verificationStatus: text("verification_status").notNull().default("unverified"),
  verifiedAt: ts("verified_at"),
  verifiedBy: uuid("verified_by"),
  verificationNote: text("verification_note").notNull().default(""),
});

export const legalContents = content.table("legal_contents", {
  id: uuid("id").primaryKey().defaultRandom(),
  countryId: uuid("country_id").notNull(),
  categoryId: uuid("category_id").notNull(),
  slug: text("slug").notNull(),
  kind: legalContentKind("kind").notNull().default("guide"),
  reviewFrequencyMonths: smallint("review_frequency_months").notNull().default(12),
  createdAt: ts("created_at").notNull().defaultNow(),
  archivedAt: ts("archived_at"),
  subcategory: text("subcategory"),
  priority: smallint("priority").notNull().default(3),
  createdBy: uuid("created_by"),
});

export const legalContentTerritories = content.table("legal_content_territories", {
  contentId: uuid("content_id").notNull(),
  territoryId: uuid("territory_id").notNull(),
}, (t) => [primaryKey({ columns: [t.contentId, t.territoryId] })]);

export const legacySourceCitations = content.table("legacy_source_citations", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  sourceId: uuid("source_id").notNull(),
  legacyLabel: text("legacy_label").notNull(),
  legacyTitle: text("legacy_title").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const legalContentJurisdictions = content.table("legal_content_jurisdictions", {
  contentId: uuid("content_id").notNull(),
  jurisdictionId: uuid("jurisdiction_id").notNull(),
  role: text("role").notNull().default("applicable"),
}, (t) => [primaryKey({ columns: [t.contentId, t.jurisdictionId] })]);

export type ContentSections = Partial<Record<
  "situation" | "rule" | "conditions" | "exceptions" | "procedure" | "deadlines" | "documents_needed" | "competent_bodies" | "regional_variants",
  unknown
>>;

export const legalContentVersions = content.table("legal_content_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentId: uuid("content_id").notNull(),
  languageCode: text("language_code").notNull(),
  versionNo: integer("version_no").notNull(),
  translationOfId: uuid("translation_of_id"),
  status: versionStatus("status").notNull().default("draft"),
  origin: text("origin").notNull().default("editorial"),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  sections: jsonb("sections").$type<ContentSections>().notNull().default({}),
  keywords: text("keywords").array().notNull().default(sql`'{}'`),
  validFrom: date("valid_from"),
  validTo: date("valid_to"),
  verifiedAt: date("verified_at"),
  reviewDueAt: date("review_due_at"),
  authorId: uuid("author_id"),
  validatedBy: uuid("validated_by"),
  validatedAt: ts("validated_at"),
  validationNote: text("validation_note"),
  publishedAt: ts("published_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  legalIssue: text("legal_issue").notNull().default(""),
  rightsObligations: text("rights_obligations").notNull().default(""),
  changeSummary: text("change_summary").notNull().default(""),
  basedOnId: uuid("based_on_id"),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: ts("reviewed_at"),
  statusChangedAt: ts("status_changed_at").notNull().defaultNow(),
  legacyRef: text("legacy_ref"),
});

export const legalContentVersionSources = content.table("legal_content_version_sources", {
  versionId: uuid("version_id").notNull(),
  sourceVersionId: uuid("source_version_id").notNull(),
  section: text("section").notNull(),
  pinpoint: text("pinpoint").notNull().default(""),
  supportingExcerpt: text("supporting_excerpt").notNull(),
  sectionDetail: text("section_detail"),
}, (t) => [primaryKey({ columns: [t.versionId, t.sourceVersionId, t.section, t.pinpoint] })]);

export const contentReviews = content.table("content_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  reviewerId: uuid("reviewer_id").notNull(),
  decision: text("decision").notNull(),
  comment: text("comment").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------- Identité (lot 2)
// Les clés des objets (camelCase) sont les noms de champs attendus par Better Auth ; les colonnes sont en snake_case.
export const users = privateSchema.table("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().default(""),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  preferredLanguage: text("preferred_language").notNull().default("fr"),
  countryId: uuid("country_id"),
  status: text("status").notNull().default("active"),
  statusReason: text("status_reason"),
  statusChangedAt: ts("status_changed_at"),
  lastSignInAt: ts("last_sign_in_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const sessions = privateSchema.table("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  token: text("token").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const accounts = privateSchema.table("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const verifications = privateSchema.table("verifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const twoFactors = privateSchema.table("two_factors", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().unique(),
  secret: text("secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  verified: boolean("verified").notNull().default(false),
  failedVerificationCount: integer("failed_verification_count").notNull().default(0),
  lockedUntil: ts("locked_until"),
});

export const rateLimits = privateSchema.table("rate_limits", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const roles = privateSchema.table("roles", {
  key: text("key").primaryKey(),
  scope: text("scope").notNull(),
  internal: boolean("internal").notNull(),
  requiresMfa: boolean("requires_mfa").notNull(),
  assignable: boolean("assignable").notNull(),
  rank: smallint("rank").notNull(),
  requiresVerifiedProfile: boolean("requires_verified_profile").notNull().default(false),
});

export const permissions = privateSchema.table("permissions", {
  key: text("key").primaryKey(),
  description: text("description").notNull(),
});

export const rolePermissions = privateSchema.table("role_permissions", {
  roleKey: text("role_key").notNull(),
  permissionKey: text("permission_key").notNull(),
}, (t) => [primaryKey({ columns: [t.roleKey, t.permissionKey] })]);

export const userRoles = privateSchema.table("user_roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  roleKey: text("role_key").notNull(),
  countryId: uuid("country_id"),
  jurisdictionId: uuid("jurisdiction_id"),
  grantedBy: uuid("granted_by"),
  grantedAt: ts("granted_at").notNull().defaultNow(),
  expiresAt: ts("expires_at"),
});

export const consents = privateSchema.table("consents", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  purpose: text("purpose").notNull(),
  version: text("version").notNull(),
  granted: boolean("granted").notNull(),
  source: text("source").notNull(),
  recordedAt: ts("recorded_at").notNull().defaultNow(),
});

export const emailDeliveries = privateSchema.table("email_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id"),
  template: text("template").notNull(),
  locale: text("locale").notNull(),
  provider: text("provider").notNull(),
  status: text("status").notNull(),
  providerMessageId: text("provider_message_id"),
  errorCode: text("error_code"),
  createdAt: ts("created_at").notNull().defaultNow(),
  attempts: smallint("attempts").notNull().default(1),
});

/** Accès nominatifs à la bêta privée (0019). */
export const betaAccess = privateSchema.table("beta_access", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email"),
  emailHash: text("email_hash").notNull(),
  tokenHash: text("token_hash"),
  language: text("language").notNull().default("fr"),
  userId: uuid("user_id"),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  invitationExpiresAt: ts("invitation_expires_at").notNull(),
  accessExpiresAt: ts("access_expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  revokedAt: ts("revoked_at"),
  revokedBy: uuid("revoked_by"),
  revokeReason: text("revoke_reason"),
});

export const devEmailOutbox = privateSchema.table("dev_email_outbox", {
  id: uuid("id").primaryKey().defaultRandom(),
  toAddress: text("to_address").notNull(),
  subject: text("subject").notNull(),
  textBody: text("text_body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const auditLogs = privateSchema.table("audit_logs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: ts("at").notNull().defaultNow(),
  actorUserId: uuid("actor_user_id"),
  actorRole: text("actor_role"),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  ipHash: text("ip_hash"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  subjectHash: text("subject_hash"),
});

/** Toutes les tables décrites, pour le test de concordance. */
// ---------------------------------------------------------------- Atelier éditorial (privé)
export const editorialReviews = privateSchema.table("editorial_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  reviewerId: uuid("reviewer_id").notNull(),
  kind: text("kind").notNull(),
  decision: text("decision").notNull(),
  checklist: jsonb("checklist").$type<Record<string, string>>().notNull().default({}),
  comment: text("comment").notNull().default(""),
  fingerprint: text("fingerprint").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
  reviewerSnapshot: jsonb("reviewer_snapshot").$type<Record<string, unknown>>(),
  reservations: text("reservations").notNull().default(""),
});

export const citationChecks = privateSchema.table("citation_checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  sourceVersionId: uuid("source_version_id").notNull(),
  section: text("section").notNull(),
  pinpoint: text("pinpoint").notNull().default(""),
  checkedBy: uuid("checked_by").notNull(),
  verdict: text("verdict").notNull(),
  comment: text("comment").notNull().default(""),
  fingerprint: text("fingerprint").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const editorialNotes = privateSchema.table("editorial_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentId: uuid("content_id").notNull(),
  versionId: uuid("version_id"),
  authorId: uuid("author_id"),
  body: text("body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const editorialAlerts = privateSchema.table("editorial_alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentId: uuid("content_id").notNull(),
  versionId: uuid("version_id"),
  sourceId: uuid("source_id"),
  kind: text("kind").notNull(),
  blocking: boolean("blocking").notNull().default(false),
  details: text("details").notNull().default(""),
  raisedBy: uuid("raised_by"),
  raisedAt: ts("raised_at").notNull().defaultNow(),
  resolvedAt: ts("resolved_at"),
  resolvedBy: uuid("resolved_by"),
  resolution: text("resolution"),
});

export const editorialEvents = privateSchema.table("editorial_events", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: ts("at").notNull().defaultNow(),
  contentId: uuid("content_id").notNull(),
  versionId: uuid("version_id"),
  kind: text("kind").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  actorId: uuid("actor_id"),
  fingerprint: text("fingerprint"),
  note: text("note"),
});

// ---------------------------------------------------------------- Lot 5 : réseau de professionnels, affectations
export const professionalProfiles = privateSchema.table("professional_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  countryId: uuid("country_id").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  function: text("function").notNull(),
  profession: text("profession").notNull(),
  declaredQualifications: text("declared_qualifications").notNull().default(""),
  registerReference: text("register_reference").notNull().default(""),
  organisation: text("organisation").notNull().default(""),
  specialties: text("specialties").array().notNull().default([]),
  workLanguages: text("work_languages").array().notNull().default([]),
  professionalEmail: text("professional_email"),
  professionalPhone: text("professional_phone"),
  verificationStatus: text("verification_status").notNull().default("declared"),
  verifiedBy: uuid("verified_by"),
  verifiedAt: ts("verified_at"),
  verificationExpiresOn: date("verification_expires_on"),
  lastCheckedAt: ts("last_checked_at"),
  accountStatus: text("account_status").notNull().default("active"),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const professionalJurisdictions = privateSchema.table("professional_jurisdictions", {
  profileId: uuid("profile_id").notNull(),
  jurisdictionId: uuid("jurisdiction_id").notNull(),
  addedBy: uuid("added_by"),
  addedAt: ts("added_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.profileId, t.jurisdictionId] })]);

export const professionalDocuments = privateSchema.table("professional_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").notNull(),
  kind: text("kind").notNull(),
  description: text("description").notNull().default(""),
  seenBy: uuid("seen_by").notNull(),
  outcome: text("outcome").notNull(),
  copyKept: boolean("copy_kept").notNull().default(false),
  seenAt: ts("seen_at").notNull().defaultNow(),
});

export const professionalVerificationEvents = privateSchema.table("professional_verification_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").notNull(),
  checkedBy: uuid("checked_by").notNull(),
  action: text("action").notNull(),
  evidenceKind: text("evidence_kind"),
  evidenceReference: text("evidence_reference").notNull().default(""),
  registerUrl: text("register_url"),
  validUntil: date("valid_until"),
  comment: text("comment").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Qualifications reconnues (0012) : médiation, expertise judiciaire, expertise privée. Vérifiées par contrôle seulement. */
export const professionalCredentials = privateSchema.table("professional_credentials", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").notNull(),
  kind: text("kind").notNull(),
  recognitionBody: text("recognition_body").notNull(),
  specialty: text("specialty").notNull().default(""),
  jurisdictionId: uuid("jurisdiction_id"),
  territoryNote: text("territory_note").notNull().default(""),
  registerReference: text("register_reference").notNull().default(""),
  declaredNote: text("declared_note").notNull().default(""),
  status: text("status").notNull().default("declared"),
  evidenceKind: text("evidence_kind"),
  evidenceReference: text("evidence_reference").notNull().default(""),
  verifiedBy: uuid("verified_by"),
  verifiedAt: ts("verified_at"),
  validUntil: date("valid_until"),
  lastCheckedAt: ts("last_checked_at"),
  createdBy: uuid("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const professionalCredentialEvents = privateSchema.table("professional_credential_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  credentialId: uuid("credential_id").notNull(),
  checkedBy: uuid("checked_by").notNull(),
  action: text("action").notNull(),
  evidenceKind: text("evidence_kind"),
  evidenceReference: text("evidence_reference").notNull().default(""),
  registerUrl: text("register_url"),
  validUntil: date("valid_until"),
  comment: text("comment").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const editorialAssignments = privateSchema.table("editorial_assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentId: uuid("content_id").notNull(),
  versionId: uuid("version_id"),
  kind: text("kind").notNull(),
  assigneeId: uuid("assignee_id").notNull(),
  assignedBy: uuid("assigned_by").notNull(),
  priority: smallint("priority").notNull().default(2),
  dueOn: date("due_on"),
  status: text("status").notNull().default("open"),
  instructions: text("instructions").notNull().default(""),
  replacesId: uuid("replaces_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  closedAt: ts("closed_at"),
});

export const assignmentEvents = privateSchema.table("assignment_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  assignmentId: uuid("assignment_id").notNull(),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  detail: jsonb("detail").notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------- Lot 6 : Lawgan
export const lawganConversations = privateSchema.table("lawgan_conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id"),
  anonKeyHash: text("anon_key_hash"),
  languageCode: text("language_code").notNull(),
  countryIso2: text("country_iso2"),
  jurisdictionCode: text("jurisdiction_code"),
  domain: text("domain"),
  titleEnc: text("title_enc"),
  stateEnc: text("state_enc"),
  status: text("status").notNull().default("active"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
});

export const lawganMessages = privateSchema.table("lawgan_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull(),
  role: text("role").notNull(),
  kind: text("kind").notNull(),
  contentEnc: text("content_enc").notNull(),
  retrieval: jsonb("retrieval").notNull().default([]),
  flags: text("flags").array().notNull().default(sql`'{}'`),
  provider: text("provider"),
  model: text("model"),
  promptVersion: text("prompt_version"),
  tokensIn: integer("tokens_in").notNull().default(0),
  tokensOut: integer("tokens_out").notNull().default(0),
  costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
  latencyMs: integer("latency_ms"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const lawganReports = privateSchema.table("lawgan_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull(),
  messageId: uuid("message_id").notNull(),
  countryIso2: text("country_iso2"),
  reason: text("reason").notNull(),
  excerptEnc: text("excerpt_enc").notNull(),
  commentEnc: text("comment_enc"),
  status: text("status").notNull().default("open"),
  resolution: text("resolution"),
  handledBy: uuid("handled_by"),
  handledAt: ts("handled_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const aiUsage = opsSchema.table("ai_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  at: ts("at").notNull().defaultNow(),
  feature: text("feature").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  userId: uuid("user_id"),
  anonymous: boolean("anonymous").notNull().default(false),
  outcome: text("outcome").notNull(),
  tokensIn: integer("tokens_in").notNull().default(0),
  tokensOut: integer("tokens_out").notNull().default(0),
  costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
  latencyMs: integer("latency_ms"),
  retrievals: integer("retrievals").notNull().default(0),
  noSource: boolean("no_source").notNull().default(false),
});

/** Modèle de connaissances (0013) : affirmations typées d'une version de fiche, leurs sources, délais et relations. */
export const knowledgeStatements = content.table("knowledge_statements", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  parentId: uuid("parent_id"),
  kind: text("kind").notNull(),
  section: text("section").notNull(),
  position: smallint("position").notNull().default(1),
  statement: text("statement").notNull(),
  scopeNote: text("scope_note").notNull().default(""),
  jurisdictionId: uuid("jurisdiction_id"),
  validFrom: date("valid_from"),
  validTo: date("valid_to"),
  createdBy: uuid("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  // 0015 : abrogation et dispositions transitoires (l'entrée en vigueur reste valid_from).
  abrogatedOn: date("abrogated_on"),
  isTransitional: boolean("is_transitional").notNull().default(false),
  transitionalNote: text("transitional_note").notNull().default(""),
  // 0018 : règle d'origine, pour une traduction.
  translatedFromId: uuid("translated_from_id"),
});

export const knowledgeStatementSources = content.table("knowledge_statement_sources", {
  statementId: uuid("statement_id").notNull(),
  sourceVersionId: uuid("source_version_id").notNull(),
  pinpoint: text("pinpoint").notNull().default(""),
  supportingExcerpt: text("supporting_excerpt").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.statementId, t.sourceVersionId, t.pinpoint] })]);

export const knowledgeDeadlines = content.table("knowledge_deadlines", {
  statementId: uuid("statement_id").primaryKey(),
  amount: integer("amount").notNull(),
  unit: text("unit").notNull(),
  startEvent: text("start_event").notNull(),
  consequence: text("consequence").notNull().default(""),
  extendable: boolean("extendable").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const contentRelations = content.table("content_relations", {
  id: uuid("id").primaryKey().defaultRandom(),
  fromContentId: uuid("from_content_id").notNull(),
  toContentId: uuid("to_content_id").notNull(),
  kind: text("kind").notNull(),
  note: text("note").notNull().default(""),
  createdBy: uuid("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  endedAt: ts("ended_at"),
  endedBy: uuid("ended_by"),
  endReason: text("end_reason"),
});

/** Ressources d'orientation (0014) : organismes et services, affichés seulement une fois vérifiés par une autre personne. */
export const orientationResources = content.table("orientation_resources", {
  id: uuid("id").primaryKey().defaultRandom(),
  countryId: uuid("country_id").notNull(),
  jurisdictionId: uuid("jurisdiction_id"),
  kind: text("kind").notNull(),
  domains: text("domains").array().notNull().default(sql`'{}'`),
  names: jsonb("names").notNull(),
  description: jsonb("description"),
  officialUrl: text("official_url").notNull(),
  phone: text("phone"),
  languages: text("languages").array().notNull().default(sql`'{}'`),
  cost: text("cost").notNull().default("unknown"),
  status: text("status").notNull().default("candidate"),
  evidenceUrl: text("evidence_url"),
  verifiedBy: uuid("verified_by"),
  verifiedAt: ts("verified_at"),
  reviewDueAt: date("review_due_at"),
  createdBy: uuid("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  // 0015 : cycle complet (brouillon → candidat → vérifié → publié ; suspendu ; retiré).
  missions: jsonb("missions"),
  email: text("email"),
  postalAddress: text("postal_address"),
  lastEditedBy: uuid("last_edited_by"),
  submittedAt: ts("submitted_at"),
  submittedBy: uuid("submitted_by"),
  publishedAt: ts("published_at"),
  publishedBy: uuid("published_by"),
  suspendedAt: ts("suspended_at"),
  suspendedBy: uuid("suspended_by"),
  suspensionReason: text("suspension_reason"),
});

/** Historique détaillé des organismes (0015), en ajout seul. */
export const orientationResourceHistory = privateSchema.table("orientation_resource_history", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: ts("at").notNull().defaultNow(),
  resourceId: uuid("resource_id").notNull(),
  kind: text("kind").notNull(),
  actorId: uuid("actor_id").notNull(),
  note: text("note"),
  changes: jsonb("changes"),
});

/** Signalements sur une règle (0015) : information manquante, contradiction, doute sur la source. */
export const knowledgeFlags = privateSchema.table("knowledge_flags", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  statementId: uuid("statement_id"),
  kind: text("kind").notNull(),
  details: text("details").notNull(),
  blocking: boolean("blocking").notNull().default(true),
  raisedBy: uuid("raised_by").notNull(),
  raisedAt: ts("raised_at").notNull().defaultNow(),
  resolvedBy: uuid("resolved_by"),
  resolvedAt: ts("resolved_at"),
  resolution: text("resolution"),
});

export const orientationResourceEvents = privateSchema.table("orientation_resource_events", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: ts("at").notNull().defaultNow(),
  resourceId: uuid("resource_id").notNull(),
  kind: text("kind").notNull(),
  actorId: uuid("actor_id").notNull(),
  note: text("note"),
});

/** 0018 : texte officiel exact, article par article, avec sa période de vigueur. */
export const legalSourceProvisions = content.table("legal_source_provisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceVersionId: uuid("source_version_id").notNull(),
  sourceId: uuid("source_id").notNull(),
  article: text("article").notNull(),
  heading: text("heading").notNull().default(""),
  body: text("body").notNull(),
  bodySha256: text("body_sha256").notNull().default(""),
  inForceFrom: date("in_force_from").notNull(),
  inForceTo: date("in_force_to"),
  repealedOn: date("repealed_on"),
  repealedBy: text("repealed_by").notNull().default(""),
  transitionalNote: text("transitional_note").notNull().default(""),
  createdBy: uuid("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  verifiedBy: uuid("verified_by"),
  verifiedAt: ts("verified_at"),
});

/** 0018 : modifications législatives signalées, puis confirmées par une autre personne sur le texte officiel. */
export const legalAmendments = content.table("legal_amendments", {
  id: uuid("id").primaryKey().defaultRandom(),
  countryId: uuid("country_id").notNull(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  reference: text("reference").notNull().default(""),
  url: text("url"),
  evidence: text("evidence").notNull(),
  publishedOn: date("published_on"),
  effectiveOn: date("effective_on"),
  transitionalNote: text("transitional_note").notNull().default(""),
  createdBy: uuid("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  confirmedBy: uuid("confirmed_by"),
  confirmedAt: ts("confirmed_at"),
  withdrawnAt: ts("withdrawn_at"),
  withdrawnBy: uuid("withdrawn_by"),
  withdrawalReason: text("withdrawal_reason"),
});
export const legalAmendmentTargets = content.table("legal_amendment_targets", {
  amendmentId: uuid("amendment_id").notNull(),
  sourceId: uuid("source_id").notNull(),
  article: text("article").notNull().default(""),
}, (t) => [primaryKey({ columns: [t.amendmentId, t.sourceId, t.article] })]);
export const amendmentReviews = privateSchema.table("amendment_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  amendmentId: uuid("amendment_id").notNull(),
  versionId: uuid("version_id").notNull(),
  outcome: text("outcome").notNull(),
  comment: text("comment").notNull(),
  reviewedBy: uuid("reviewed_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** 0018 : exigences éditoriales décidées par la direction (ajout seul, la dernière décision vaut). */
export const editorialPolicies = privateSchema.table("editorial_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull(),
  enabled: boolean("enabled").notNull(),
  reason: text("reason").notNull(),
  decidedBy: uuid("decided_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** 0018 : observations de relecture, avec la réponse de l'auteur et la clôture par un juriste. */
export const editorialObservations = privateSchema.table("editorial_observations", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  statementId: uuid("statement_id"),
  section: text("section").notNull(),
  severity: text("severity").notNull(),
  body: text("body").notNull(),
  suggestion: text("suggestion").notNull().default(""),
  raisedBy: uuid("raised_by").notNull(),
  raisedAt: ts("raised_at").notNull().defaultNow(),
  responseKind: text("response_kind"),
  response: text("response"),
  respondedBy: uuid("responded_by"),
  respondedAt: ts("responded_at"),
  resolvedBy: uuid("resolved_by"),
  resolvedAt: ts("resolved_at"),
  resolution: text("resolution"),
});

/** 0018 : suspension immédiate d'une fiche publiée (ajout seul, le dernier événement vaut). */
export const contentSuspensions = content.table("content_suspensions", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentId: uuid("content_id").notNull(),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  actorId: uuid("actor_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const ALL_TABLES = {
  languages, countries, countryLanguages, territories, jurisdictions, jurisdictionTerritories, legalCategories,
  legalSources, legalSourceVersions, legalContents, legalContentJurisdictions, legalContentVersions,
  legalContentVersionSources, contentReviews, auditLogs, legalContentTerritories, legacySourceCitations,
  editorialReviews, citationChecks, editorialNotes, editorialAlerts, editorialEvents,
  users, sessions, accounts, verifications, twoFactors, rateLimits, roles, permissions, rolePermissions, userRoles,
  consents, emailDeliveries, devEmailOutbox, betaAccess,
  professionalProfiles, professionalJurisdictions, professionalDocuments, professionalVerificationEvents, editorialAssignments, assignmentEvents,
  lawganConversations, lawganMessages, lawganReports, aiUsage, lawganExclusions, professionalCredentials, professionalCredentialEvents,
  knowledgeStatements, knowledgeStatementSources, knowledgeDeadlines, contentRelations, orientationResources, orientationResourceEvents,
  orientationResourceHistory, knowledgeFlags,
  legalSourceProvisions, legalAmendments, legalAmendmentTargets, amendmentReviews, editorialPolicies, editorialObservations, contentSuspensions,
};
