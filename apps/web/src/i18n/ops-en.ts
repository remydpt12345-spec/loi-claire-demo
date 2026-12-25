import type { OpsMessages } from "./ops-fr";

export const opsEn: OpsMessages = {
  banner: "Private beta. Personal access, please do not share. Loi Claire gives general information and does not replace a lawyer.",
  gate: {
    title: "Restricted access", intro: "Loi Claire is in private beta. Only invited people can enter.",
    ended: "Your account exists but currently has no access to the beta: invitation not used, period ended, access withdrawn or test paused.",
    account: "You keep access to your account: you can export or delete your data.", toAccount: "Open my account", signIn: "Sign in",
  },
  signUp: {
    intro: "During the private beta, you can only create an account with an invitation.", code: "Invitation code", codeHint: "It is filled in automatically when you open the link you received.",
    refused: "This invitation is not valid for this address. Check the address, or ask for a new invitation.", suspended: "Sign-ups are paused for now.",
  },
  searchSuspended: "Search is paused for now. You can still browse the library.",
  admin: {
    link: "Operations and private beta", title: "Operations", state: "Service status",
    levels: { ok: "In order", warn: "To check", fail: "Problem" }, checksNote: "The findings below are in French.",
    switches: "Emergency switches", switchesIntro: "A switch-off takes effect immediately. Lifting it opens nothing more: Lawgan keeps all its other conditions.",
    features: { lawgan: "Lawgan", sign_up: "Sign-ups", search: "Search", beta: "Tester access" },
    on: "In service", off: "Switched off", cut: "Switch off", restore: "Lift the switch-off", reason: "Reason",
    beta: "Private beta", betaClosed: "The site is not in private beta: invitations have no effect here.", email: "Email address", language: "Language", invite: "Create the invitation", sendEmail: "Also send the invitation by email",
    linkReady: "Invitation created. Copy this link now: it will not be shown again.", bound: "This person already has an account: their access is open.",
    emailed: "The email was accepted by the provider.", notEmailed: "The email was not sent: pass on the link yourself.",
    states: { invited: "Invited", active: "Active", expired: "Ended", revoked: "Revoked" }, until: "Access ends", status: "Status", revoke: "Revoke", nobody: "No access created yet.", erased: "address erased",
    done: "Done.",
    errors: { invalid_email: "Invalid email address.", already_invited: "This address already has access or an invitation.", full: "The maximum number of accesses is reached.", not_found: "Access not found or already revoked.", reason_required: "Give a reason of at least 5 characters.", denied: "Action refused.", technical: "Technical error: nothing was changed." },
  },
};
