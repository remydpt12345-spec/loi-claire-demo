/** Poste de travail du juriste : articles, modifications, observations, comparaison, suspension, fiches à revoir, ouverture. */
export const juristFr = {
  nav: { toReview: "Fiches à revoir" },
  close: "Fermer",
  compare: {
    title: "Comparer deux versions", link: "Comparer", with: "Comparer cette version avec", go: "Comparer", before: "Avant", after: "Après", original: "Original", translation: "Traduction",
    same: "Aucun changement dans cette section.", unchanged: "{n} section(s) sans changement", added: "Ajouté", removed: "Retiré",
    rules: "Règles structurées", citations: "Sources citées", noDifference: "Aucune différence.",
    issues: "Écarts de sens possibles", noIssue: "Aucun écart détecté par le contrôle automatique. Ce contrôle ne remplace pas la relecture par un juriste compétent dans les deux langues.",
    blocking: "Bloque la validation", warning: "À vérifier",
    codes: {
      not_translated: "Texte non traduit", section_missing: "Section absente de la traduction", section_added: "Section absente de l'original", duration_differs: "Durée différente",
      percentage_differs: "Pourcentage différent", amount_differs: "Montant différent", article_differs: "Article différent", date_differs: "Date différente", number_differs: "Nombre différent",
      items_differ: "Nombre de points différent dans la liste", exception_lost: "Exception perdue", hedge_lost: "Nuance perdue (« en principe »)", right_widened: "Droit élargi (« toujours », « garanti »)",
      negation_differs: "Négation différente", modality_differs: "Obligation différente", personal_advice: "Conseil personnel",
      validity_differs: "Période de validité différente", statement_missing: "Règle structurée absente", statement_added: "Règle structurée ajoutée", statement_differs: "Règle structurée différente",
      deadline_differs: "Délai structuré différent", original_superseded: "L'original a été remplacé",
    },
  },
  obs: {
    title: "Observations", intro: "Une observation bloquante ou importante doit être close par un juriste avant la validation. Rien ne s'efface.", none: "Aucune observation.",
    add: "Ajouter une observation", section: "Section", severity: "Gravité", severities: { blocking: "Bloquante", major: "Importante", minor: "Mineure" },
    body: "Observation", suggestion: "Correction proposée (facultatif)", sections: { title: "Titre", legal_issue: "Problème juridique", sources: "Sources", translation: "Traduction" },
    answer: "Répondre", answerKind: "Réponse", kinds: { corrected: "Corrigé", declined: "Non retenu" }, response: "Explication", resolve: "Clore l'observation", resolution: "Conclusion du juriste",
    open: "Ouverte", answered: "Réponse reçue", closed: "Close", by: "par",
  },
  review: {
    reservations: "Réserves de validation", reservationsHint: "Limites de la validation. Obligatoire pour accepter un écart de traduction signalé comme bloquant.",
    record: "Dossier de validation", recordHint: "Identité, qualité, texte exact et sources, tels qu'ils étaient au moment de l'acte.", empty: "Aucune relecture ni validation juridique enregistrée.",
    capacity: "Qualité", register: "Référence au registre", languages: "Langues de travail", version: "Version examinée", fingerprint: "Empreinte du texte", sources: "Sources examinées", observations: "Observations à cette date",
    current: "Porte sur le texte actuel", outdated: "Texte modifié depuis : une nouvelle validation est nécessaire", unverified: "Qualité non vérifiée à cette date", noneF: "Aucune",
  },
  susp: {
    title: "Suspension", on: "Fiche suspendue : elle n'est visible ni sur le site ni dans Lawgan.", off: "Fiche non suspendue.", reason: "Motif", suspend: "Suspendre la fiche",
    lift: "Lever la suspension", liftHint: "Réservé à un validateur qui n'a pas rédigé la fiche.", suspended: "Suspendue", lifted: "Suspension levée",
  },
  source: {
    identity: "Identité du texte", authority: "Autorité émettrice", actDate: "Date du texte", identifier: "Identifiant officiel (ELI, NUMAC, ECLI)", save: "Enregistrer l'identité",
    provisions: "Articles", provisionsHint: "Texte officiel recopié article par article, avec sa propre période de vigueur. Un texte vérifié ne se modifie plus.", none: "Aucun article enregistré.",
    on: "Applicable le", show: "Afficher", all: "Toutes les périodes", noneOn: "Aucun texte enregistré n'est applicable à cette date.",
    add: "Ajouter un article", version: "Version de la source", article: "Article (ex. 37/2)", heading: "Intitulé (facultatif)", body: "Texte officiel exact", from: "Entrée en vigueur", to: "Fin de vigueur (facultatif)",
    transitional: "Dispositions transitoires", closePrevious: "Clore la période précédente du même article à cette date", verify: "J'ai comparé ce texte au texte officiel", verified: "Vérifié", unverified: "Non vérifié", mine: "Saisi par vous : une autre personne doit le vérifier.",
    end: "Mettre fin à cette période", repealed: "Article abrogé", repealedBy: "Texte qui abroge", repealedOn: "Abrogé le",
  },
  amend: {
    title: "Modifications législatives", intro: "Une modification signalée devient certaine quand une autre personne l'a lue dans le texte officiel. Dès son entrée en vigueur, les fiches touchées sont masquées jusqu'à l'examen d'un juriste.",
    none: "Aucune modification signalée.", report: "Signaler une modification", kind: "Nature", kinds: { amendment: "Modification", replacement: "Remplacement", repeal: "Abrogation", annulment: "Annulation", erratum: "Rectification" },
    name: "Intitulé du texte modificatif", reference: "Référence officielle", url: "Adresse (https)", evidence: "Preuve", evidences: { official_text: "Texte officiel lu", official_information: "Page officielle d'information", secondary: "Source secondaire" },
    published: "Publication", effective: "Entrée en vigueur", article: "Article touché (vide : tout le texte)", states: { reported: "Signalée, non confirmée", confirmed: "Confirmée", withdrawn: "Écartée" },
    confirm: "Confirmer sur le texte officiel", withdraw: "Écarter", reason: "Motif", impacts: "Fiches touchées", noImpact: "Aucune fiche touchée.",
    outcome: "Conclusion", outcomes: { no_impact: "Sans effet sur la fiche", needs_revision: "Fiche à réviser" }, pending: "À examiner", review: "Enregistrer l'examen", comment: "Explication", onVersion: "Modifications qui touchent cette version",
    update: "Compléter la preuve et les dates", save: "Enregistrer",
  },
  revise: {
    title: "Fiches à revoir", intro: "Toutes les versions qui attendent une décision, les plus graves d'abord.", empty: "Aucune fiche ne demande de décision.", reason: "Raison", due: "Révision prévue",
    reasons: {
      suspended: "Suspendue", blocking_alert: "Alerte bloquante", amendment: "Texte de loi modifié", review_overdue: "Date de révision dépassée", observation: "Observation ouverte",
      original_superseded: "Original remplacé", open_alert: "Alerte ouverte", review_due: "Révision dans les 30 jours",
    },
  },
  opening: {
    title: "Ouverture de Lawgan", closed: "Lawgan reste fermé : tous les critères ne sont pas remplis.", ready: "Tous les critères de la politique sont remplis. L'ouverture reste une décision de la direction.",
    intro: "Critères vérifiés sur l'état réel de la base. Si un critère cesse d'être rempli, Lawgan se referme.", policy: "Politique version {v}, statut : {s}", statuses: { proposition: "proposition, non approuvée", approuvee: "approuvée" },
    criterion: "Critère", state: "État", measured: "Mesure", missing: "Ce qui manque", states: { met: "Rempli", unmet: "Non rempli", undecided: "À décider" }, more: "et {n} autre(s)",
    criteria: {
      policy_approved: "Politique approuvée par la direction", total_cards: "Nombre total de fiches", domain_cards: "Nombre de fiches par domaine annoncé", required_topics: "Sujets indispensables couverts",
      professional_validation: "Validation par un professionnel vérifié", primary_sources: "Au moins une source légale par fiche", source_freshness: "Sources contrôlées récemment",
      exceptions_and_deadlines: "Exceptions et délais traités", validity_periods: "Périodes de validité à jour", translations: "Trois langues complètes et à jour", orientation: "Organismes vérifiés pour orienter",
      reliability: "Part des fiches publiées encore fiables", open_reports: "Signalements ouverts", manual_confirmations: "Contrôles humains confirmés",
    },
  },
  policy: {
    title: "Exigences de séparation des rôles", intro: "L'auteur ne valide jamais son propre texte. La direction peut ajouter ces deux exigences.", on: "Active", off: "Inactive",
    keys: { distinct_reviewer_validator: "Le relecteur et le validateur sont deux personnes différentes", distinct_publisher: "La personne qui publie n'est pas celle qui a validé" },
    enable: "Activer", disable: "Désactiver", reason: "Motif de la décision",
  },
  titles: {
    label: "Titre affichable", hint: "Avocat, notaire et huissier : la vérification exige le registre officiel, son adresse et la référence de l'inscription. Une déclaration ou une pièce seule ne suffit pas.", registerPage: "Page du registre consultée",
    keys: {
      lawyer_verified: "Avocat — inscription vérifiée", lawyer_declared: "Avocat déclaré, inscription non vérifiée", notary_verified: "Notaire — titre vérifié", notary_declared: "Notaire déclaré, titre non vérifié",
      bailiff_verified: "Huissier de justice — titre vérifié", bailiff_declared: "Huissier de justice déclaré, titre non vérifié", magistrate_verified: "Magistrat — fonction vérifiée", magistrate_declared: "Magistrat déclaré, fonction non vérifiée",
      jurist_diploma_checked: "Juriste — diplôme contrôlé (pas un titre d'avocat)", jurist_declared: "Juriste déclaré, diplôme non contrôlé",
      mediator_see_credentials: "Médiation : voir les qualifications ci-dessous", expert_see_credentials: "Expertise : voir les qualifications ci-dessous", other_declared: "Profession déclarée, sans titre protégé",
    },
  },
} as const;
type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };
export type JuristMessages = Widen<typeof juristFr>;
