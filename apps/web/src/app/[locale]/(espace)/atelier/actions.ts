"use server";
import { redirect } from "next/navigation";
import * as ed from "@loi-claire/editorial";
import { current, lc } from "@/lib/auth";
import { href, studioHref, type Locale } from "@/lib/routes";
import { handleReportFor } from "@/lib/lawgan-admin";
import { saveDraft } from "@/lib/form-draft";

/**
 * Actions de l'atelier (formulaires). Next.js vérifie l'origine des actions serveur ; l'identité et les rôles sont
 * relus en base à chaque appel ; le service et la base revérifient chaque droit. Aucun rôle ne vient du navigateur.
 */
const STUDIO_PATH = /^\/(fr|nl|en)\/(atelier|redactie|studio)(\/[A-Za-z0-9-]+)*$/;

function back(fd: FormData): { locale: Locale; path: string } {
  const raw = String(fd.get("back") ?? "");
  const locale = (["fr", "nl", "en"].includes(String(fd.get("locale"))) ? String(fd.get("locale")) : "fr") as Locale;
  return { locale, path: STUDIO_PATH.test(raw) ? raw : studioHref(locale) };
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const opt = (fd: FormData, k: string) => (fd.get(k) === null ? undefined : String(fd.get(k)));

async function run(fd: FormData, fn: (ctx: ed.Ctx) => Promise<string | void>): Promise<never> {
  const { locale, path } = back(fd);
  const me = await current();
  if (!me) redirect(`${href(locale, "signIn")}?suite=${encodeURIComponent(path)}`);
  let target = `${path}?ok=${Date.now().toString(36)}`;
  try {
    const next = await fn({ sql: lc().sql, principal: me.principal, audit: lc().audit });
    if (next) target = `${studioHref(locale, ...next.split("/"))}?ok=${Date.now().toString(36)}`;
  } catch (e) {
    await saveDraft(path, fd).catch(() => undefined);
    if (!(e instanceof ed.EditorialError)) {
      console.error("[atelier] erreur", (e as Error).name);
      target = `${path}?erreur=${encodeURIComponent("Erreur technique")}&t=${Date.now().toString(36)}`;
    } else {
      target = `${path}?erreur=${encodeURIComponent(e.message.slice(0, 300))}&t=${Date.now().toString(36)}`;
    }
  }
  redirect(target);
}

export async function createContentAction(fd: FormData) {
  return run(fd, async (ctx) => {
    const r = await ed.createContent(ctx, {
      countryId: str(fd, "country"), categoryId: str(fd, "category"), slug: str(fd, "slug").trim(), subcategory: str(fd, "subcategory").trim() || null,
      priority: Number(str(fd, "priority")) || 3, reviewFrequencyMonths: Number(str(fd, "reviewFrequency")) || 12,
      jurisdictionIds: fd.getAll("jurisdictions").map(String), territoryIds: fd.getAll("territories").map(String),
      language: str(fd, "language"), title: str(fd, "title").trim(),
    });
    return `version/${r.versionId}`;
  });
}

export async function createVersionAction(fd: FormData) {
  return run(fd, async (ctx) => {
    const kind = str(fd, "kind");
    const from = str(fd, "from");
    const id = await ed.createVersion(ctx, {
      contentId: str(fd, "contentId"), language: str(fd, "language"),
      basedOnId: kind === "version" ? from : null, translationOfId: kind === "translation" ? from : null,
      changeSummary: str(fd, "changeSummary"),
    });
    return `version/${id}`;
  });
}

export async function updateVersionAction(fd: FormData) {
  return run(fd, async (ctx) => {
    const sections: Record<string, string> = {};
    for (const k of ["situation", "rule", "conditions", "exceptions", "procedure", "deadlines", "documents_needed", "competent_bodies", "regional_variants"]) {
      sections[k] = str(fd, `s_${k}`);
    }
    await ed.updateVersion(ctx, str(fd, "versionId"), {
      title: str(fd, "title"), summary: str(fd, "summary"), legalIssue: str(fd, "legalIssue"), sections,
      rightsObligations: str(fd, "s_rights_obligations"),
      keywords: str(fd, "keywords").split(",").map((k) => k.trim()).filter(Boolean).slice(0, 40),
      validFrom: opt(fd, "validFrom"), validTo: opt(fd, "validTo"), changeSummary: str(fd, "changeSummary"),
    });
  });
}

export async function addCitationAction(fd: FormData) {
  return run(fd, (ctx) => ed.addCitation(ctx, str(fd, "versionId"), {
    sourceVersionId: str(fd, "sourceVersionId"), section: str(fd, "section") as ed.CitationInput["section"],
    pinpoint: str(fd, "pinpoint"), supportingExcerpt: str(fd, "excerpt"),
  }));
}

export async function removeCitationAction(fd: FormData) {
  return run(fd, (ctx) => ed.removeCitation(ctx, str(fd, "versionId"), {
    sourceVersionId: str(fd, "sourceVersionId"), section: str(fd, "section"), pinpoint: str(fd, "pinpoint"),
  }));
}

export async function transitionAction(fd: FormData) {
  return run(fd, async (ctx) => {
    // Publier ou archiver change ce que le public voit : jamais par un simple clic ni par la touche Entrée dans la note.
    if (str(fd, "to") === "published" || str(fd, "to") === "archived") confirmed(fd);
    await ed.transition(ctx, str(fd, "versionId"), str(fd, "to") as ed.Status, str(fd, "note"));
  });
}

export async function reviewAction(fd: FormData) {
  return run(fd, async (ctx) => {
    const kind = str(fd, "kind") as ed.ReviewKind;
    const checklist: Record<string, string> = {};
    if (kind === "legal_validation") {
      for (const k of ed.CHECKLIST) {
        const v = str(fd, `c_${k}`);
        checklist[k] = v === "ok" || v === "na" ? v : "ko";
      }
    }
    await ed.recordReview(ctx, str(fd, "versionId"), {
      kind, decision: str(fd, "decision") as "approve" | "request_changes" | "reject", checklist, comment: str(fd, "comment"), reservations: str(fd, "reservations"),
    });
  });
}

export async function checkCitationAction(fd: FormData) {
  return run(fd, (ctx) => ed.checkCitation(ctx, str(fd, "versionId"), {
    sourceVersionId: str(fd, "sourceVersionId"), section: str(fd, "section"), pinpoint: str(fd, "pinpoint"),
    verdict: str(fd, "verdict") as "confirmed", comment: str(fd, "comment"),
  }));
}

export async function addNoteAction(fd: FormData) {
  return run(fd, (ctx) => ed.addNote(ctx, str(fd, "contentId"), str(fd, "body"), str(fd, "versionId") || null));
}

export async function raiseAlertAction(fd: FormData) {
  return run(fd, (ctx) => ed.raiseAlert(ctx, str(fd, "contentId"), {
    kind: str(fd, "kind") as (typeof ed.MANUAL_ALERTS)[number], blocking: fd.get("blocking") === "on", details: str(fd, "details"),
    versionId: str(fd, "versionId") || null,
  }));
}

export async function resolveAlertAction(fd: FormData) {
  return run(fd, (ctx) => ed.resolveAlert(ctx, str(fd, "alertId"), str(fd, "resolution")));
}

export async function refreshAlertsAction(fd: FormData) {
  return run(fd, async (ctx) => {
    // Réservé aux personnes qui relisent ou valident quelque part (le contrôle ne fait que signaler).
    const ok = ctx.principal.grants.some((g) => g.permissions.has("content.review") || g.permissions.has("content.validate"));
    if (!ok) throw new ed.EditorialError("forbidden", "Permission content.review requise");
    await ed.refreshAlerts(ctx.sql);
  });
}

export async function createSourceAction(fd: FormData) {
  return run(fd, async (ctx) => {
    const id = await ed.createSource(ctx, {
      countryId: str(fd, "country"), jurisdictionId: str(fd, "jurisdiction") || null, kind: str(fd, "kind") as ed.NewSourceInput["kind"],
      title: str(fd, "title"), reference: str(fd, "reference"), publisher: str(fd, "publisher"), url: str(fd, "url"),
      languageCode: str(fd, "language"), accessNote: str(fd, "accessNote"),
    });
    return `sources/${id}`;
  });
}

export async function addSourceVersionAction(fd: FormData) {
  return run(fd, async (ctx) => {
    await ed.addSourceVersion(ctx, str(fd, "sourceId"), {
      versionLabel: str(fd, "label"), inForceFrom: str(fd, "inForceFrom"), inForceTo: str(fd, "inForceTo") || null,
      publishedOn: str(fd, "publishedOn") || null, excerpt: str(fd, "excerpt"), closePrevious: fd.get("closePrevious") === "on",
    });
  });
}

export async function verifySourceVersionAction(fd: FormData) {
  return run(fd, (ctx) => ed.verifySourceVersion(ctx, str(fd, "sourceVersionId"), str(fd, "status") === "disputed" ? "disputed" : "verified", str(fd, "note")));
}

export async function setSourceStatusAction(fd: FormData) {
  return run(fd, (ctx) => ed.setSourceStatus(ctx, str(fd, "sourceId"), str(fd, "status") as "active"));
}

// ------------------------------------------------------------------ Réseau de professionnels et affectations (lot 5)
const list = (fd: FormData, k: string) => str(fd, k).split(",").map((x) => x.trim()).filter(Boolean);

function profileInput(fd: FormData): ed.ProfileInput {
  return {
    countryId: str(fd, "country"), firstName: str(fd, "firstName"), lastName: str(fd, "lastName"),
    function: str(fd, "function") as ed.ProfessionalFunction, profession: str(fd, "profession") as ed.ProfileInput["profession"],
    declaredQualifications: str(fd, "qualifications"), registerReference: str(fd, "register"), organisation: str(fd, "organisation"),
    specialties: list(fd, "specialties"), workLanguages: fd.getAll("languages").map(String),
    professionalEmail: str(fd, "proEmail"), professionalPhone: str(fd, "proPhone"),
  };
}

export async function saveOwnProfileAction(fd: FormData) {
  return run(fd, async (ctx) => { await ed.saveProfile(ctx, ctx.principal.userId ?? "", profileInput(fd)); });
}

export async function saveProfileForAction(fd: FormData) {
  return run(fd, async (ctx) => `professionnels/${await ed.saveProfile(ctx, str(fd, "userId"), profileInput(fd))}`);
}

export async function addProfileJurisdictionAction(fd: FormData) {
  return run(fd, (ctx) => ed.addProfileJurisdiction(ctx, str(fd, "profileId"), str(fd, "jurisdiction")));
}

export async function recordDocumentAction(fd: FormData) {
  return run(fd, (ctx) => ed.recordDocument(ctx, str(fd, "profileId"), {
    kind: str(fd, "kind") as (typeof ed.DOCUMENT_KINDS)[number], outcome: str(fd, "outcome") as (typeof ed.DOCUMENT_OUTCOMES)[number], description: str(fd, "description"),
  }));
}

export async function recordVerificationAction(fd: FormData) {
  return run(fd, (ctx) => ed.recordVerification(ctx, str(fd, "profileId"), {
    action: str(fd, "action") as ed.VerificationInput["action"], evidenceKind: (str(fd, "evidenceKind") || null) as ed.VerificationInput["evidenceKind"],
    evidenceReference: str(fd, "evidenceReference"), registerUrl: str(fd, "registerUrl") || null, validUntil: str(fd, "validUntil") || null,
    comment: str(fd, "comment"),
  }));
}

export async function setParticipationAction(fd: FormData) {
  return run(fd, (ctx) => ed.setParticipation(ctx, str(fd, "profileId"), str(fd, "status") as "active" | "paused" | "left"));
}

export async function createAssignmentAction(fd: FormData) {
  return run(fd, async (ctx) => {
    await ed.createAssignment(ctx, {
      // « target » = "<type de travail>:<personne>" (une seule liste groupée par type dans la page de la fiche)
      contentId: str(fd, "contentId"), versionId: str(fd, "versionId") || null, kind: (str(fd, "target").split(":")[0] || str(fd, "kind")) as ed.AssignmentKind,
      assigneeId: str(fd, "target").split(":")[1] || str(fd, "assignee"), priority: Number(str(fd, "priority")) || 2, dueOn: str(fd, "dueOn") || null, instructions: str(fd, "instructions"),
    });
  });
}

export async function updateAssignmentAction(fd: FormData) {
  return run(fd, (ctx) => {
    const patch: Parameters<typeof ed.updateAssignment>[2] = {};
    const status = str(fd, "status");
    if (status === "in_progress" || status === "done" || status === "cancelled") patch.status = status;
    if (fd.get("priority") !== null) patch.priority = Number(str(fd, "priority")) || 2;
    if (fd.get("dueOn") !== null) patch.dueOn = str(fd, "dueOn") || null;
    return ed.updateAssignment(ctx, str(fd, "assignmentId"), patch);
  });
}

export async function reassignAction(fd: FormData) {
  return run(fd, async (ctx) => { await ed.reassign(ctx, str(fd, "assignmentId"), str(fd, "assignee")); });
}

export async function declareCredentialAction(fd: FormData) {
  return run(fd, async (ctx) => {
    await ed.declareCredential(ctx, str(fd, "profileId"), {
      kind: str(fd, "kind") as ed.CredentialKind, recognitionBody: str(fd, "recognitionBody") as ed.RecognitionBody, specialty: str(fd, "specialty"),
      jurisdictionId: str(fd, "jurisdictionId") || null, territoryNote: str(fd, "territoryNote"), registerReference: str(fd, "registerReference"), declaredNote: str(fd, "declaredNote"),
    });
  });
}

export async function checkCredentialAction(fd: FormData) {
  return run(fd, (ctx) => ed.checkCredential(ctx, str(fd, "credentialId"), {
    action: str(fd, "action") as ed.CredentialCheckInput["action"], evidenceKind: (str(fd, "evidenceKind") || null) as ed.CredentialCheckInput["evidenceKind"],
    evidenceReference: str(fd, "evidenceReference"), registerUrl: str(fd, "registerUrl") || null, validUntil: str(fd, "validUntil") || null, comment: str(fd, "comment"),
  }));
}

// ------------------------------------------------------------------ Lawgan (signalements, retrait d'une fiche)
export async function handleLawganReportAction(fd: FormData) {
  return run(fd, async (ctx) => {
    const status = str(fd, "status") === "closed" ? "closed" : "in_progress";
    const ok = await handleReportFor(ctx.principal, str(fd, "reportId"), status, str(fd, "resolution").trim() || null);
    if (!ok) throw new ed.EditorialError("forbidden", "Signalement introuvable ou hors de votre périmètre");
  });
}

export async function excludeFromLawganAction(fd: FormData) {
  return run(fd, (ctx) => ed.excludeFromLawgan(ctx, str(fd, "contentId"), str(fd, "reason"), str(fd, "reportId") || null));
}

export async function restoreToLawganAction(fd: FormData) {
  return run(fd, (ctx) => ed.restoreToLawgan(ctx, str(fd, "contentId"), str(fd, "reason")));
}

// ------------------------------------------------------------------ Organismes de préorientation (0014-0015)
/** Action sensible : la case « je confirme » doit être cochée (contrôlé ici, pas seulement dans le navigateur). */
function confirmed(fd: FormData) {
  if (fd.get("confirm") !== "1") throw new ed.EditorialError("invalid", "Cochez la case de confirmation pour continuer");
}
const i18nField = (fd: FormData, k: string) => {
  const out: Record<string, string> = {};
  for (const l of ["fr", "nl", "de", "en"]) { const v = str(fd, `${k}_${l}`).trim(); if (v) out[l] = v; }
  return out;
};
function resourceInput(fd: FormData): Omit<ed.ResourceInput, "countryId"> {
  return {
    jurisdictionId: str(fd, "jurisdiction") || null, kind: str(fd, "kind") as ed.ResourceInput["kind"],
    domains: fd.getAll("domains").map(String), names: i18nField(fd, "name"), description: i18nField(fd, "description"),
    missions: i18nField(fd, "missions"), officialUrl: str(fd, "officialUrl"), phone: str(fd, "phone"), email: str(fd, "email"),
    postalAddress: str(fd, "postalAddress"), languages: fd.getAll("languages").map(String), cost: (str(fd, "cost") || "unknown") as ed.ResourceInput["cost"],
  };
}

export async function createResourceAction(fd: FormData) {
  return run(fd, async (ctx) => `organismes/${await ed.createResource(ctx, { ...resourceInput(fd), countryId: str(fd, "country") })}`);
}
export async function updateResourceAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.updateResource(ctx, str(fd, "resourceId"), resourceInput(fd)); });
}
export async function submitResourceAction(fd: FormData) {
  return run(fd, (ctx) => ed.submitResource(ctx, str(fd, "resourceId")));
}
export async function verifyResourceAction(fd: FormData) {
  return run(fd, async (ctx) => {
    confirmed(fd);
    await ed.verifyResource(ctx, str(fd, "resourceId"), { evidenceUrl: str(fd, "evidenceUrl"), reviewDueAt: str(fd, "reviewDueAt") });
  });
}
export async function unverifyResourceAction(fd: FormData) {
  return run(fd, (ctx) => ed.unverifyResource(ctx, str(fd, "resourceId"), str(fd, "reason")));
}
export async function publishResourceAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.publishResource(ctx, str(fd, "resourceId")); });
}
export async function suspendResourceAction(fd: FormData) {
  return run(fd, (ctx) => ed.suspendResource(ctx, str(fd, "resourceId"), str(fd, "reason")));
}
export async function resumeResourceAction(fd: FormData) {
  return run(fd, (ctx) => ed.resumeResource(ctx, str(fd, "resourceId"), str(fd, "reason")));
}
export async function withdrawResourceAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.withdrawResource(ctx, str(fd, "resourceId"), str(fd, "reason")); });
}

// ------------------------------------------------------------------ Règles structurées (0013-0015)
const statementDates = (fd: FormData) => ({
  validFrom: str(fd, "validFrom") || null, validTo: str(fd, "validTo") || null, abrogatedOn: str(fd, "abrogatedOn") || null,
  isTransitional: fd.get("isTransitional") === "1", transitionalNote: str(fd, "transitionalNote"),
});
export async function addStatementAction(fd: FormData) {
  return run(fd, async (ctx) => {
    await ed.addStatement(ctx, str(fd, "versionId"), {
      kind: str(fd, "kind") as ed.StatementKind, section: str(fd, "section") as ed.StatementInput["section"], statement: str(fd, "statement"),
      parentId: str(fd, "parentId") || null, scopeNote: str(fd, "scopeNote"), jurisdictionId: str(fd, "jurisdiction") || null,
      position: Number(str(fd, "position")) || 1, ...statementDates(fd),
    });
  });
}
export async function updateStatementAction(fd: FormData) {
  return run(fd, (ctx) => ed.updateStatement(ctx, str(fd, "statementId"), {
    statement: str(fd, "statement"), scopeNote: str(fd, "scopeNote"), ...statementDates(fd),
  }));
}
export async function removeStatementAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.removeStatement(ctx, str(fd, "statementId")); });
}
export async function citeStatementAction(fd: FormData) {
  return run(fd, (ctx) => ed.citeStatement(ctx, str(fd, "statementId"), {
    sourceVersionId: str(fd, "sourceVersionId"), pinpoint: str(fd, "pinpoint"), supportingExcerpt: str(fd, "supportingExcerpt"),
  }));
}
export async function setDeadlineAction(fd: FormData) {
  return run(fd, (ctx) => ed.setDeadline(ctx, str(fd, "statementId"), {
    amount: Number(str(fd, "amount")), unit: str(fd, "unit") as (typeof ed.DEADLINE_UNITS)[number], startEvent: str(fd, "startEvent"),
    consequence: str(fd, "consequence"), extendable: fd.get("extendable") === "1",
  }));
}
export async function raiseFlagAction(fd: FormData) {
  return run(fd, async (ctx) => {
    await ed.raiseFlag(ctx, str(fd, "versionId"), {
      statementId: str(fd, "statementId") || null, kind: str(fd, "kind") as ed.FlagKind, details: str(fd, "details"), blocking: fd.get("blocking") === "1",
    });
  });
}
export async function resolveFlagAction(fd: FormData) {
  return run(fd, (ctx) => ed.resolveFlag(ctx, str(fd, "flagId"), str(fd, "resolution")));
}

// ------------------------------------------------------------------ Poste de travail du juriste (0018)
export async function compareAction(fd: FormData) {
  return run(fd, async () => {
    const id = /^[0-9a-f-]{36}$/;
    if (!id.test(str(fd, "base")) || !id.test(str(fd, "other"))) throw new ed.EditorialError("invalid", "Choisissez deux versions");
    return `comparer/${str(fd, "base")}/${str(fd, "other")}`;
  });
}
export async function addObservationAction(fd: FormData) {
  return run(fd, async (ctx) => { await ed.addObservation(ctx, str(fd, "versionId"), { section: str(fd, "section"), severity: str(fd, "severity"), body: str(fd, "body"), suggestion: str(fd, "suggestion") }); });
}
export async function answerObservationAction(fd: FormData) {
  return run(fd, (ctx) => ed.answerObservation(ctx, str(fd, "observationId"), str(fd, "responseKind") as "corrected", str(fd, "response")));
}
export async function resolveObservationAction(fd: FormData) {
  return run(fd, (ctx) => ed.resolveObservation(ctx, str(fd, "observationId"), str(fd, "resolution")));
}
export async function suspendContentAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.suspendContent(ctx, str(fd, "contentId"), str(fd, "reason")); });
}
export async function liftSuspensionAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.liftSuspension(ctx, str(fd, "contentId"), str(fd, "reason")); });
}
export async function setSourceIdentityAction(fd: FormData) {
  return run(fd, (ctx) => ed.setSourceIdentity(ctx, str(fd, "sourceId"), { issuingAuthority: str(fd, "authority"), actDate: str(fd, "actDate"), officialIdentifier: str(fd, "identifier") }));
}
export async function addProvisionAction(fd: FormData) {
  return run(fd, async (ctx) => {
    await ed.addProvision(ctx, str(fd, "sourceVersionId"), {
      article: str(fd, "article"), heading: str(fd, "heading"), body: str(fd, "body"), inForceFrom: str(fd, "inForceFrom"), inForceTo: str(fd, "inForceTo"),
      transitionalNote: str(fd, "transitionalNote"), closePrevious: fd.get("closePrevious") === "1",
    });
  });
}
export async function verifyProvisionAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.verifyProvision(ctx, str(fd, "provisionId")); });
}
export async function closeProvisionAction(fd: FormData) {
  return run(fd, async (ctx) => {
    confirmed(fd);
    await ed.closeProvision(ctx, str(fd, "provisionId"), { inForceTo: str(fd, "inForceTo"), repealed: fd.get("repealed") === "1", repealedBy: str(fd, "repealedBy"), transitionalNote: str(fd, "transitionalNote") });
  });
}
export async function reportAmendmentAction(fd: FormData) {
  return run(fd, async (ctx) => {
    await ed.reportAmendment(ctx, {
      countryId: str(fd, "countryId"), kind: str(fd, "kind") as "amendment", title: str(fd, "title"), reference: str(fd, "reference"), url: str(fd, "url"), evidence: str(fd, "evidence") as "secondary",
      publishedOn: str(fd, "publishedOn"), effectiveOn: str(fd, "effectiveOn"), transitionalNote: str(fd, "transitionalNote"), targets: [{ sourceId: str(fd, "sourceId"), article: str(fd, "article") }],
    });
  });
}
export async function updateAmendmentAction(fd: FormData) {
  return run(fd, (ctx) => ed.updateAmendment(ctx, str(fd, "amendmentId"), {
    reference: str(fd, "reference"), url: str(fd, "url"), evidence: str(fd, "evidence") as "secondary", publishedOn: str(fd, "publishedOn"), effectiveOn: str(fd, "effectiveOn"), transitionalNote: str(fd, "transitionalNote"),
  }));
}
export async function confirmAmendmentAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.confirmAmendment(ctx, str(fd, "amendmentId")); });
}
export async function withdrawAmendmentAction(fd: FormData) {
  return run(fd, (ctx) => ed.withdrawAmendment(ctx, str(fd, "amendmentId"), str(fd, "reason")));
}
export async function reviewAmendmentAction(fd: FormData) {
  return run(fd, (ctx) => ed.reviewAmendment(ctx, str(fd, "amendmentId"), str(fd, "versionId"), str(fd, "outcome") as "no_impact", str(fd, "comment")));
}
export async function setPolicyAction(fd: FormData) {
  return run(fd, async (ctx) => { confirmed(fd); await ed.setEditorialPolicy(ctx, str(fd, "key") as ed.PolicyKey, str(fd, "enabled") === "1", str(fd, "reason")); });
}
