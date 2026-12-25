/**
 * Modèles des e-mails transactionnels en FR / NL / EN. Texte brut + HTML minimal (accessible, sans image ni pisteur).
 * Aucun contenu juridique ni donnée de dossier n'est jamais envoyé par e-mail.
 */
export type Locale = "fr" | "nl" | "en";
export const LOCALES: Locale[] = ["fr", "nl", "en"];

export type TemplateKey =
  | "verify_email" | "reset_password" | "password_changed" | "mfa_enabled" | "mfa_disabled" | "mfa_reset"
  | "sessions_revoked" | "account_suspended" | "account_reactivated" | "account_deleted" | "existing_account_sign_up"
  | "sign_in_locked" | "beta_invitation" | "ops_alert" | "delivery_test";

interface Tpl { subject: string; intro: string; action?: string; outro: string }

const SECURITY_OUTRO: Record<Locale, string> = {
  fr: "Si ce n'est pas vous, changez votre mot de passe sans attendre et contactez-nous en répondant à cet e-mail.",
  nl: "Was u dit niet? Wijzig dan meteen uw wachtwoord en neem contact met ons op door op deze e-mail te antwoorden.",
  en: "If this wasn't you, change your password right away and contact us by replying to this email.",
};

const T: Record<TemplateKey, Record<Locale, Tpl>> = {
  verify_email: {
    fr: { subject: "Confirmez votre adresse e-mail", intro: "Bienvenue sur Loi Claire. Pour activer votre compte, confirmez votre adresse e-mail.", action: "Confirmer mon adresse", outro: "Ce lien est valable 1 heure. Si vous n'avez pas créé de compte, ignorez ce message." },
    nl: { subject: "Bevestig uw e-mailadres", intro: "Welkom bij Loi Claire. Bevestig uw e-mailadres om uw account te activeren.", action: "Mijn adres bevestigen", outro: "Deze link is 1 uur geldig. Hebt u geen account aangemaakt? Negeer dan dit bericht." },
    en: { subject: "Confirm your email address", intro: "Welcome to Loi Claire. To activate your account, please confirm your email address.", action: "Confirm my address", outro: "This link is valid for 1 hour. If you did not create an account, ignore this message." },
  },
  reset_password: {
    fr: { subject: "Réinitialisation de votre mot de passe", intro: "Une demande de réinitialisation du mot de passe a été faite pour votre compte.", action: "Choisir un nouveau mot de passe", outro: "Ce lien est valable 1 heure et ne sert qu'une fois. Si vous n'êtes pas à l'origine de la demande, ignorez ce message : votre mot de passe reste inchangé." },
    nl: { subject: "Uw wachtwoord opnieuw instellen", intro: "Er is gevraagd om het wachtwoord van uw account opnieuw in te stellen.", action: "Een nieuw wachtwoord kiezen", outro: "Deze link is 1 uur geldig en werkt maar één keer. Hebt u dit niet gevraagd? Negeer dan dit bericht: uw wachtwoord blijft ongewijzigd." },
    en: { subject: "Reset your password", intro: "A password reset was requested for your account.", action: "Choose a new password", outro: "This link is valid for 1 hour and works only once. If you did not request it, ignore this message: your password stays unchanged." },
  },
  password_changed: {
    fr: { subject: "Votre mot de passe a été modifié", intro: "Le mot de passe de votre compte Loi Claire vient d'être modifié. Les autres sessions ont été déconnectées.", outro: SECURITY_OUTRO.fr },
    nl: { subject: "Uw wachtwoord is gewijzigd", intro: "Het wachtwoord van uw Loi Claire-account is zojuist gewijzigd. Andere sessies zijn afgemeld.", outro: SECURITY_OUTRO.nl },
    en: { subject: "Your password was changed", intro: "The password of your Loi Claire account has just been changed. Other sessions were signed out.", outro: SECURITY_OUTRO.en },
  },
  mfa_enabled: {
    fr: { subject: "Double authentification activée", intro: "La double authentification vient d'être activée sur votre compte. Conservez vos codes de secours en lieu sûr.", outro: SECURITY_OUTRO.fr },
    nl: { subject: "Tweestapsverificatie ingeschakeld", intro: "Tweestapsverificatie is zojuist ingeschakeld op uw account. Bewaar uw herstelcodes op een veilige plek.", outro: SECURITY_OUTRO.nl },
    en: { subject: "Two-step verification turned on", intro: "Two-step verification has just been turned on for your account. Keep your recovery codes somewhere safe.", outro: SECURITY_OUTRO.en },
  },
  mfa_disabled: {
    fr: { subject: "Double authentification désactivée", intro: "La double authentification vient d'être désactivée sur votre compte.", outro: SECURITY_OUTRO.fr },
    nl: { subject: "Tweestapsverificatie uitgeschakeld", intro: "Tweestapsverificatie is zojuist uitgeschakeld op uw account.", outro: SECURITY_OUTRO.nl },
    en: { subject: "Two-step verification turned off", intro: "Two-step verification has just been turned off for your account.", outro: SECURITY_OUTRO.en },
  },
  mfa_reset: {
    fr: { subject: "Votre double authentification a été réinitialisée", intro: "À votre demande, un administrateur a réinitialisé votre double authentification après vérification de votre identité. Toutes vos sessions ont été fermées. À votre prochaine connexion, vous devrez la configurer à nouveau.", outro: SECURITY_OUTRO.fr },
    nl: { subject: "Uw tweestapsverificatie is opnieuw ingesteld", intro: "Op uw verzoek heeft een beheerder uw tweestapsverificatie opnieuw ingesteld na controle van uw identiteit. Al uw sessies zijn afgemeld. Bij uw volgende aanmelding moet u ze opnieuw instellen.", outro: SECURITY_OUTRO.nl },
    en: { subject: "Your two-step verification was reset", intro: "At your request, an administrator reset your two-step verification after checking your identity. All your sessions were signed out. You will need to set it up again at your next sign-in.", outro: SECURITY_OUTRO.en },
  },
  sessions_revoked: {
    fr: { subject: "Vos sessions ont été déconnectées", intro: "Toutes les sessions de votre compte ont été déconnectées.", outro: SECURITY_OUTRO.fr },
    nl: { subject: "Uw sessies zijn afgemeld", intro: "Alle sessies van uw account zijn afgemeld.", outro: SECURITY_OUTRO.nl },
    en: { subject: "Your sessions were signed out", intro: "All sessions of your account have been signed out.", outro: SECURITY_OUTRO.en },
  },
  account_suspended: {
    fr: { subject: "Votre compte est suspendu", intro: "Votre compte Loi Claire a été suspendu. Vous ne pouvez plus vous connecter pour le moment.", outro: "Pour en connaître la raison ou contester cette décision, répondez à cet e-mail." },
    nl: { subject: "Uw account is opgeschort", intro: "Uw Loi Claire-account is opgeschort. U kunt zich voorlopig niet aanmelden.", outro: "Wilt u de reden kennen of deze beslissing betwisten? Antwoord dan op deze e-mail." },
    en: { subject: "Your account is suspended", intro: "Your Loi Claire account has been suspended. You cannot sign in for now.", outro: "To learn why or to contest this decision, reply to this email." },
  },
  account_reactivated: {
    fr: { subject: "Votre compte est réactivé", intro: "Votre compte Loi Claire est de nouveau actif. Vous pouvez vous connecter.", outro: SECURITY_OUTRO.fr },
    nl: { subject: "Uw account is opnieuw actief", intro: "Uw Loi Claire-account is opnieuw actief. U kunt zich aanmelden.", outro: SECURITY_OUTRO.nl },
    en: { subject: "Your account is active again", intro: "Your Loi Claire account is active again. You can sign in.", outro: SECURITY_OUTRO.en },
  },
  account_deleted: {
    fr: { subject: "Votre compte a été supprimé", intro: "Votre compte Loi Claire et les données qui y sont liées ont été supprimés.", outro: "Ce message est le dernier que vous recevrez de notre part." },
    nl: { subject: "Uw account is verwijderd", intro: "Uw Loi Claire-account en de bijbehorende gegevens zijn verwijderd.", outro: "Dit is het laatste bericht dat u van ons ontvangt." },
    en: { subject: "Your account was deleted", intro: "Your Loi Claire account and its related data have been deleted.", outro: "This is the last message you will receive from us." },
  },
  existing_account_sign_up: {
    fr: { subject: "Tentative d'inscription avec votre adresse", intro: "Quelqu'un a essayé de créer un compte Loi Claire avec votre adresse, qui a déjà un compte.", action: "Mot de passe oublié ?", outro: "Si c'était vous, connectez-vous ou réinitialisez votre mot de passe. Sinon, ignorez ce message." },
    nl: { subject: "Registratiepoging met uw adres", intro: "Iemand probeerde een Loi Claire-account aan te maken met uw adres, dat al een account heeft.", action: "Wachtwoord vergeten?", outro: "Was u het? Meld u dan aan of stel uw wachtwoord opnieuw in. Zo niet, negeer dan dit bericht." },
    en: { subject: "Sign-up attempt with your address", intro: "Someone tried to create a Loi Claire account with your address, which already has an account.", action: "Forgot your password?", outro: "If it was you, sign in or reset your password. Otherwise, ignore this message." },
  },
  sign_in_locked: {
    fr: { subject: "Connexions bloquées temporairement", intro: "Plusieurs tentatives de connexion ont échoué sur votre compte. Les connexions sont bloquées pendant 15 minutes.", outro: SECURITY_OUTRO.fr },
    nl: { subject: "Aanmeldingen tijdelijk geblokkeerd", intro: "Er zijn meerdere mislukte aanmeldpogingen op uw account geweest. Aanmelden is 15 minuten geblokkeerd.", outro: SECURITY_OUTRO.nl },
    en: { subject: "Sign-ins temporarily blocked", intro: "Several sign-in attempts on your account failed. Sign-ins are blocked for 15 minutes.", outro: SECURITY_OUTRO.en },
  },
  beta_invitation: {
    fr: { subject: "Votre invitation à la bêta privée", intro: "Vous êtes invité à tester Loi Claire avant son ouverture. Cette invitation est personnelle : créez votre compte avec cette adresse e-mail.", action: "Créer mon compte", outro: "Cette invitation est valable 14 jours et ne sert qu'une fois. Ne la transférez pas. Loi Claire donne une information générale et ne remplace pas un avocat. Vous n'êtes pas intéressé ? Ignorez ce message." },
    nl: { subject: "Uw uitnodiging voor de besloten bèta", intro: "U bent uitgenodigd om Loi Claire te testen vóór de opening. Deze uitnodiging is persoonlijk: maak uw account aan met dit e-mailadres.", action: "Mijn account aanmaken", outro: "Deze uitnodiging is 14 dagen geldig en werkt maar één keer. Stuur ze niet door. Loi Claire geeft algemene informatie en vervangt geen advocaat. Geen interesse? Negeer dan dit bericht." },
    en: { subject: "Your invitation to the private beta", intro: "You are invited to test Loi Claire before it opens. This invitation is personal: create your account with this email address.", action: "Create my account", outro: "This invitation is valid for 14 days and works only once. Please do not forward it. Loi Claire gives general information and does not replace a lawyer. Not interested? Ignore this message." },
  },
  ops_alert: {
    fr: { subject: "Alerte technique", intro: "Le contrôle automatique a trouvé un problème :", outro: "Que faire : ouvrez le guide docs/exploitation/12-que-faire-quand.md." },
    nl: { subject: "Technische waarschuwing", intro: "De automatische controle heeft een probleem gevonden:", outro: "Wat te doen: open de gids docs/exploitation/12-que-faire-quand.md (in het Frans)." },
    en: { subject: "Technical alert", intro: "The automatic check found a problem:", outro: "What to do: open the guide docs/exploitation/12-que-faire-quand.md (in French)." },
  },
  delivery_test: {
    fr: { subject: "Essai d'envoi", intro: "Si vous lisez ce message, l'envoi d'e-mails de Loi Claire fonctionne.", outro: "Vérifiez aussi qu'il n'est pas arrivé dans les indésirables." },
    nl: { subject: "Verzendtest", intro: "Als u dit bericht leest, werkt het versturen van e-mails door Loi Claire.", outro: "Controleer ook of het niet bij de ongewenste e-mail terechtkwam." },
    en: { subject: "Delivery test", intro: "If you can read this message, Loi Claire can send emails.", outro: "Also check that it did not land in your spam folder." },
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function asLocale(v: unknown): Locale {
  return v === "nl" || v === "en" ? v : "fr";
}

export function renderEmail(key: TemplateKey, locale: Locale, url?: string, details: string[] = []): { subject: string; text: string; html: string } {
  const t = T[key][locale];
  const lines = [t.intro, ""];
  if (details.length) lines.push(...details.map((d) => `- ${d}`), "");
  if (t.action && url) lines.push(`${t.action} : ${url}`, "");
  lines.push(t.outro, "", "— Loi Claire");
  const html = `<!doctype html><html lang="${locale}"><body style="font-family:system-ui,sans-serif;color:#101D32;line-height:1.5">`
    + `<p>${esc(t.intro)}</p>`
    + (details.length ? `<ul>${details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : "")
    + (t.action && url ? `<p><a href="${esc(url)}" style="color:#0F5E63;font-weight:600">${esc(t.action)}</a></p><p style="font-size:14px">${esc(url)}</p>` : "")
    + `<p>${esc(t.outro)}</p><p>— Loi Claire</p></body></html>`;
  return { subject: `Loi Claire — ${t.subject}`, text: lines.join("\n"), html };
}

export const TEMPLATE_KEYS = Object.keys(T) as TemplateKey[];
export const _templatesForTest = T;
