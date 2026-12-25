import type { Sql } from "@loi-claire/db";
import { keyedHash } from "./crypto";

/**
 * Journal de sécurité (table private.audit_logs, en ajout seul).
 * Règle : aucune adresse, aucun mot de passe, aucun jeton, aucun contenu juridique ou personnel.
 * L'adresse e-mail et l'IP n'y figurent que sous forme d'empreinte à clé.
 */
export type AuditAction =
  | "auth.sign_up" | "auth.sign_in" | "auth.sign_in_failed" | "auth.sign_in_locked" | "auth.sign_in_blocked_status"
  | "auth.sign_in_mfa_pending" | "auth.sign_out" | "auth.email_verified" | "auth.verification_email_requested"
  | "auth.password_reset_requested" | "auth.password_reset" | "auth.password_changed"
  | "auth.mfa_enabled" | "auth.mfa_disabled" | "auth.mfa_disable_refused" | "auth.mfa_verify_failed"
  | "auth.mfa_backup_code_used" | "auth.mfa_backup_codes_regenerated" | "auth.mfa_reset_by_admin"
  | "auth.sessions_revoked" | "auth.session_revoked"
  | "account.suspended" | "account.disabled" | "account.reactivated" | "account.deleted" | "account.delete_refused"
  | "account.exported" | "account.profile_updated" | "privacy.consent_changed"
  | "rbac.role_granted" | "rbac.role_revoked" | "rbac.denied"
  | "editorial.content_created" | "editorial.version_created" | "editorial.version_edited" | "editorial.status_changed"
  | "editorial.review_recorded" | "editorial.citation_checked" | "editorial.note_added" | "editorial.alert_raised"
  | "editorial.alert_resolved" | "editorial.source_created" | "editorial.source_version_created"
  | "editorial.source_verified" | "editorial.source_status_changed" | "editorial.denied"
  | "editorial.resource_created" | "editorial.resource_edited" | "editorial.resource_step"
  | "editorial.statement_saved" | "editorial.flag_raised" | "editorial.flag_resolved" | "editorial.audit_viewed"
  | "editorial.source_edited" | "editorial.provision_saved" | "editorial.provision_verified" | "editorial.amendment_reported"
  | "editorial.amendment_edited" | "editorial.amendment_confirmed" | "editorial.amendment_withdrawn" | "editorial.amendment_reviewed"
  | "editorial.observation_raised" | "editorial.observation_answered" | "editorial.observation_resolved"
  | "editorial.content_suspended" | "editorial.suspension_lifted" | "editorial.policy_changed"
  | "network.profile_saved" | "network.jurisdiction_added" | "network.document_recorded" | "network.verification_recorded"
  | "network.credential_declared" | "network.credential_updated" | "network.credential_checked"
  | "network.participation_changed" | "network.assignment_created" | "network.assignment_updated" | "network.assignment_reassigned"
  | "beta.invited" | "beta.accepted" | "beta.revoked" | "beta.sign_up_refused" | "operations.feature_changed"
  | "lawgan.excluded" | "lawgan.restored" | "lawgan.report_handled";

const ALLOWED_METADATA = new Set([
  "role", "countryId", "jurisdictionId", "reason", "path", "permission", "purpose", "granted", "version",
  "status", "count", "method", "locale", "field", "outcome", "from", "to", "kind", "decision", "language", "verdict", "priority", "action",
]);

export interface AuditEvent {
  action: AuditAction;
  actorUserId?: string | null;
  actorRole?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  /** Adresse e-mail ou autre identifiant : stocké uniquement en empreinte. */
  subject?: string | null;
  ip?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export function sanitizeMetadata(meta: AuditEvent["metadata"] = {}): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!ALLOWED_METADATA.has(k)) continue;
    out[k] = typeof v === "string" ? v.slice(0, 200) : v;
  }
  return out;
}

export function createAuditor(sql: Sql, secret: string) {
  const hash = (purpose: string, v?: string | null) => (v ? keyedHash(secret, purpose, v) : null);
  return {
    subjectHash: (subject: string) => keyedHash(secret, "subject", subject),
    async log(e: AuditEvent): Promise<void> {
      // Paramètre typé « text » puis converti : évite qu'un pilote qui connaît déjà le type jsonb ne ré-encode la chaîne.
      await sql`
        insert into private.audit_logs (actor_user_id, actor_role, action, target_type, target_id, ip_hash, subject_hash, metadata)
        values (${e.actorUserId ?? null}, ${e.actorRole ?? null}, ${e.action}, ${e.targetType ?? null}, ${e.targetId ?? null},
                ${hash("ip", e.ip)}, ${hash("subject", e.subject)}, ${JSON.stringify(sanitizeMetadata(e.metadata))}::text::jsonb)`;
    },
  };
}

export type Auditor = ReturnType<typeof createAuditor>;
