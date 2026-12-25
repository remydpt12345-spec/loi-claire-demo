import type { JuristMessages } from "./jurist-fr";
export const juristEn: JuristMessages = {
  nav: { toReview: "Cards to review" },
  close: "Close",
  compare: {
    title: "Compare two versions", link: "Compare", with: "Compare this version with", go: "Compare", before: "Before", after: "After", original: "Original", translation: "Translation",
    same: "No change in this section.", unchanged: "{n} section(s) unchanged", added: "Added", removed: "Removed",
    rules: "Structured rules", citations: "Cited sources", noDifference: "No difference.",
    issues: "Possible differences in meaning", noIssue: "The automatic check found no difference. It does not replace review by a jurist competent in both languages.",
    blocking: "Blocks validation", warning: "To check",
    codes: {
      not_translated: "Text not translated", section_missing: "Section missing from the translation", section_added: "Section missing from the original", duration_differs: "Different duration",
      percentage_differs: "Different percentage", amount_differs: "Different amount", article_differs: "Different article", date_differs: "Different date", number_differs: "Different number",
      items_differ: "Different number of list items", exception_lost: "Exception lost", hedge_lost: "Nuance lost (“in principle”)", right_widened: "Right widened (“always”, “guaranteed”)",
      negation_differs: "Different negation", modality_differs: "Different obligation", personal_advice: "Personal advice",
      validity_differs: "Different validity period", statement_missing: "Structured rule missing", statement_added: "Structured rule added", statement_differs: "Different structured rule",
      deadline_differs: "Different structured time limit", original_superseded: "The original has been replaced",
    },
  },
  obs: {
    title: "Observations", intro: "A blocking or major observation must be closed by a jurist before validation. Nothing is erased.", none: "No observations.",
    add: "Add an observation", section: "Section", severity: "Severity", severities: { blocking: "Blocking", major: "Major", minor: "Minor" },
    body: "Observation", suggestion: "Suggested correction (optional)", sections: { title: "Title", legal_issue: "Legal issue", sources: "Sources", translation: "Translation" },
    answer: "Reply", answerKind: "Reply type", kinds: { corrected: "Corrected", declined: "Not adopted" }, response: "Explanation", resolve: "Close the observation", resolution: "Jurist's conclusion",
    open: "Open", answered: "Reply received", closed: "Closed", by: "by",
  },
  review: {
    reservations: "Validation reservations", reservationsHint: "Limits of the validation. Required to accept a translation difference reported as blocking.",
    record: "Validation record", recordHint: "Identity, capacity, exact text and sources, as they were at the time.", empty: "No legal review or validation recorded.",
    capacity: "Capacity", register: "Register reference", languages: "Working languages", version: "Version examined", fingerprint: "Text fingerprint", sources: "Sources examined", observations: "Observations at that date",
    current: "Covers the current text", outdated: "Text changed since: a new validation is needed", unverified: "Capacity not verified at that date", noneF: "None",
  },
  susp: {
    title: "Suspension", on: "Suspended card: visible neither on the site nor in Lawgan.", off: "Card not suspended.", reason: "Reason", suspend: "Suspend the card",
    lift: "Lift the suspension", liftHint: "Reserved for a validator who did not write the card.", suspended: "Suspended", lifted: "Suspension lifted",
  },
  source: {
    identity: "Identity of the text", authority: "Issuing authority", actDate: "Date of the text", identifier: "Official identifier (ELI, NUMAC, ECLI)", save: "Save identity",
    provisions: "Articles", provisionsHint: "Official text copied article by article, with its own period in force. A verified text can no longer be changed.", none: "No article recorded.",
    on: "Applicable on", show: "Show", all: "All periods", noneOn: "No recorded text applies on that date.",
    add: "Add an article", version: "Source version", article: "Article (e.g. 37/2)", heading: "Heading (optional)", body: "Exact official text", from: "Entry into force", to: "End of force (optional)",
    transitional: "Transitional provisions", closePrevious: "Close the previous period of the same article on that date", verify: "I compared this text with the official text", verified: "Verified", unverified: "Not verified", mine: "Entered by you: another person must verify it.",
    end: "End this period", repealed: "Article repealed", repealedBy: "Repealing text", repealedOn: "Repealed on",
  },
  amend: {
    title: "Legislative changes", intro: "A reported change becomes certain once another person has read it in the official text. From its entry into force, affected cards are hidden until a jurist has examined them.",
    none: "No change reported.", report: "Report a change", kind: "Nature", kinds: { amendment: "Amendment", replacement: "Replacement", repeal: "Repeal", annulment: "Annulment", erratum: "Correction" },
    name: "Title of the amending text", reference: "Official reference", url: "Address (https)", evidence: "Evidence", evidences: { official_text: "Official text read", official_information: "Official information page", secondary: "Secondary source" },
    published: "Publication", effective: "Entry into force", article: "Affected article (empty: whole text)", states: { reported: "Reported, not confirmed", confirmed: "Confirmed", withdrawn: "Set aside" },
    confirm: "Confirm against the official text", withdraw: "Set aside", reason: "Reason", impacts: "Affected cards", noImpact: "No affected card.",
    outcome: "Conclusion", outcomes: { no_impact: "No effect on the card", needs_revision: "Card to be revised" }, pending: "To examine", review: "Save the examination", comment: "Explanation", onVersion: "Changes affecting this version",
    update: "Complete the evidence and dates", save: "Save",
  },
  revise: {
    title: "Cards to review", intro: "All versions awaiting a decision, most serious first.", empty: "No card needs a decision.", reason: "Reason", due: "Planned review",
    reasons: {
      suspended: "Suspended", blocking_alert: "Blocking alert", amendment: "Law amended", review_overdue: "Review date passed", observation: "Open observation",
      original_superseded: "Original replaced", open_alert: "Open alert", review_due: "Review within 30 days",
    },
  },
  opening: {
    title: "Opening Lawgan", closed: "Lawgan stays closed: not all criteria are met.", ready: "All policy criteria are met. Opening remains a management decision.",
    intro: "Criteria checked against the actual state of the database. If a criterion is no longer met, Lawgan closes again.", policy: "Policy version {v}, status: {s}", statuses: { proposition: "proposal, not approved", approuvee: "approved" },
    criterion: "Criterion", state: "State", measured: "Measured", missing: "What is missing", states: { met: "Met", unmet: "Not met", undecided: "To be decided" }, more: "and {n} more",
    criteria: {
      policy_approved: "Policy approved by management", total_cards: "Total number of cards", domain_cards: "Number of cards per announced field", required_topics: "Essential topics covered",
      professional_validation: "Validation by a verified professional", primary_sources: "At least one legal source per card", source_freshness: "Sources checked recently",
      exceptions_and_deadlines: "Exceptions and time limits covered", validity_periods: "Validity periods up to date", translations: "Three languages complete and up to date", orientation: "Verified services for referral",
      reliability: "Share of published cards still reliable", open_reports: "Open reports", manual_confirmations: "Human checks confirmed",
    },
  },
  policy: {
    title: "Separation of roles requirements", intro: "An author never validates their own text. Management may add these two requirements.", on: "Active", off: "Inactive",
    keys: { distinct_reviewer_validator: "The reviewer and the validator are two different people", distinct_publisher: "The person who publishes is not the one who validated" },
    enable: "Activate", disable: "Deactivate", reason: "Reason for the decision",
  },
  titles: {
    label: "Title that may be shown", hint: "Lawyer, notary and bailiff: verification requires the official register, its address and the registration reference. A declaration or a document alone is not enough.", registerPage: "Register page consulted",
    keys: {
      lawyer_verified: "Lawyer — registration verified", lawyer_declared: "Declared lawyer, registration not verified", notary_verified: "Notary — title verified", notary_declared: "Declared notary, title not verified",
      bailiff_verified: "Bailiff — title verified", bailiff_declared: "Declared bailiff, title not verified", magistrate_verified: "Magistrate — office verified", magistrate_declared: "Declared magistrate, office not verified",
      jurist_diploma_checked: "Jurist — degree checked (not a lawyer's title)", jurist_declared: "Declared jurist, degree not checked",
      mediator_see_credentials: "Mediation: see the qualifications below", expert_see_credentials: "Expertise: see the qualifications below", other_declared: "Declared profession, no protected title",
    },
  },
};
