/** Bêta privée et exploitation : textes de l'interface. */
export const opsFr = {
  banner: "Bêta privée. Accès personnel, à ne pas partager. Loi Claire donne une information générale et ne remplace pas un avocat.",
  gate: {
    title: "Accès réservé", intro: "Loi Claire est en bêta privée. Seules les personnes invitées peuvent y entrer.",
    ended: "Votre compte existe, mais il n'a pas d'accès en cours à la bêta : invitation non utilisée, durée terminée, accès retiré ou essai suspendu.",
    account: "Vous gardez l'accès à votre compte : vous pouvez exporter ou supprimer vos données.", toAccount: "Ouvrir mon compte", signIn: "Se connecter",
  },
  signUp: {
    intro: "Pendant la bêta privée, un compte se crée seulement avec une invitation.", code: "Code d'invitation", codeHint: "Il est rempli automatiquement quand vous ouvrez le lien reçu.",
    refused: "Cette invitation n'est pas valable pour cette adresse. Vérifiez l'adresse, ou demandez une nouvelle invitation.", suspended: "Les inscriptions sont suspendues pour le moment.",
  },
  searchSuspended: "La recherche est suspendue pour le moment. La bibliothèque reste consultable.",
  admin: {
    link: "Exploitation et bêta privée", title: "Exploitation", state: "État du service",
    levels: { ok: "En ordre", warn: "À voir", fail: "Problème" }, checksNote: "Les constats ci-dessous sont en français.",
    switches: "Coupures d'urgence", switchesIntro: "Une coupure prend effet immédiatement. Lever une coupure n'ouvre rien de plus : Lawgan garde toutes ses autres conditions.",
    features: { lawgan: "Lawgan", sign_up: "Inscriptions", search: "Recherche", beta: "Accès des testeurs" },
    on: "En service", off: "Coupé", cut: "Couper", restore: "Lever la coupure", reason: "Motif",
    beta: "Bêta privée", betaClosed: "Le site n'est pas en bêta privée : les invitations n'ont pas d'effet ici.", email: "Adresse e-mail", language: "Langue", invite: "Créer l'invitation", sendEmail: "Envoyer aussi l'invitation par e-mail",
    linkReady: "Invitation créée. Copiez ce lien maintenant : il ne sera plus affiché.", bound: "Cette personne a déjà un compte : son accès est ouvert.",
    emailed: "L'e-mail a été accepté par le fournisseur.", notEmailed: "L'e-mail n'est pas parti : transmettez le lien vous-même.",
    states: { invited: "Invité", active: "Actif", expired: "Terminé", revoked: "Révoqué" }, until: "Fin d'accès", status: "État", revoke: "Révoquer", nobody: "Aucun accès créé.", erased: "adresse effacée",
    done: "C'est fait.",
    errors: { invalid_email: "Adresse e-mail invalide.", already_invited: "Cette adresse a déjà un accès ou une invitation.", full: "Le nombre maximal d'accès est atteint.", not_found: "Accès introuvable ou déjà révoqué.", reason_required: "Indiquez un motif d'au moins 5 caractères.", denied: "Action refusée.", technical: "Erreur technique : rien n'a été changé." },
  },
};
export type OpsMessages = typeof opsFr;
