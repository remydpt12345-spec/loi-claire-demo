import type { LawganMessages, Locale, Messages, SiteMessages } from "./index";

/**
 * Textes de la DÉMONSTRATION INTERACTIVE (APP_ENV=interactive_demo). `site`, `ui` et `lawgan` s'ajoutent aux textes de la
 * démonstration de consultation (demo.ts) : ils corrigent ce qui y est dit « fermé ». Mêmes clés dans les trois langues (test).
 */
type Deep<T> = T extends string ? string : T extends readonly unknown[] ? T : { [K in keyof T]?: Deep<T[K]> };
export type DemoAccountTexts = Record<"particulier" | "redaction" | "relecture" | "validation" | "publication" | "coordination" | "pays" | "audit" | "administration", { role: string; can: string }>;

export interface InteractiveMessages {
  banner: { strong: string; text: string; as: string; visitor: string; change: string };
  page: {
    title: string; description: string; lead: string; privacy: string;
    expired: string; reset: string; noSignIn: string;
    space: { title: string; none: string; mine: string; button: string; confirm: string };
    accounts: { title: string; lead: string; enter: string; current: string; address: string; password: string; code: string; codeNote: string; refresh: string; blocked: string; none: string; list: DemoAccountTexts };
    tour: { title: string; lead: string; steps: string[] };
    inbox: { title: string; lead: string; empty: string; to: string; open: string };
    honest: { title: string; lead: string; real: string; realList: string[]; simulated: string; simulatedList: string[]; absent: string; absentList: string[] };
  };
  signUp: { notice: string; hint: string; refused: string; inbox: string };
  site: Deep<SiteMessages>; ui: Deep<Messages>; lawgan: Deep<LawganMessages>;
}

const fr: InteractiveMessages = {
  banner: {
    strong: "LOI CLAIRE — DÉMONSTRATION PUBLIQUE.",
    text: "Les comptes, données, organismes et situations présentés sont fictifs. Les réponses et contenus juridiques de démonstration ne constituent pas une consultation juridique et ne sont pas nécessairement à jour.",
    as: "Vous essayez en tant que :", visitor: "visiteur sans compte", change: "Choisir un profil, lire les e-mails simulés, tout remettre à zéro",
  },
  page: {
    title: "Essayer Loi Claire", description: "Choisissez un profil fictif et testez toute la plateforme, sans inscription ni autorisation.",
    lead: "Choisissez un profil : vous entrez aussitôt. Vous pouvez tout modifier, publier ou supprimer. Vous travaillez dans une copie de la plateforme créée pour vous : les autres visiteurs ne voient pas ce que vous faites, et vous ne voyez pas ce qu'ils font.",
    privacy: "N'écrivez aucune information réelle : ni votre nom, ni une vraie adresse, ni une vraie situation.",
    expired: "Votre espace d'essai est terminé et ses données sont effacées. Choisissez un profil pour en ouvrir un nouveau.",
    reset: "C'est fait : votre espace est revenu à son état de départ.",
    noSignIn: "Ce compte n'accepte plus la connexion automatique (mot de passe, double authentification ou accès modifié pendant votre essai, ou trop d'essais en une minute). Patientez une minute, ou remettez l'espace à zéro.",
    space: {
      title: "Votre espace d'essai", none: "Vous n'avez pas encore d'espace personnel. Il se crée tout seul à votre première action, par exemple quand vous choisissez un profil.",
      mine: "Votre espace est ouvert. Sans activité, il s'efface après {time}. Il peut aussi disparaître plus tôt si le serveur redémarre.",
      button: "Tout remettre à zéro", confirm: "Je veux effacer tout ce que j'ai fait dans cet essai",
    },
    accounts: {
      title: "Choisir un profil", lead: "Ces personnes n'existent pas. Un clic vous connecte par le vrai parcours de connexion ; la démonstration remplit seulement le mot de passe et le code à votre place.",
      enter: "Entrer comme : {name}", current: "profil actuel", address: "Adresse", password: "Mot de passe de tous les profils", code: "Code du moment",
      codeNote: "Pour vous connecter à la main, les profils de l'équipe demandent aussi un code à 6 chiffres. Dans la réalité, il s'affiche sur le téléphone de la personne. Il change toutes les 30 secondes.",
      refresh: "Afficher les codes actuels", blocked: "aucun", none: "pas de code",
      list: {
        particulier: { role: "Particulier", can: "Espace personnel, sécurité du compte, téléchargement et suppression des données, conversations avec Lawgan." },
        redaction: { role: "Rédaction juridique", can: "Écrire une fiche, citer ses sources, la soumettre. Une fiche l'attend." },
        relecture: { role: "Relecture juridique", can: "Vérifier les sources, relire, demander des corrections. Une fiche l'attend." },
        validation: { role: "Validation juridique", can: "Contrôler chaque citation, remplir la liste de contrôle, valider. Une fiche l'attend." },
        publication: { role: "Publication", can: "Mettre en ligne une fiche validée par d'autres, puis la voir dans la bibliothèque." },
        coordination: { role: "Coordination éditoriale", can: "Répartir le travail, suivre les retards, traiter les signalements de Lawgan." },
        pays: { role: "Administration Belgique", can: "Gérer les accès et le réseau professionnel pour un seul pays." },
        audit: { role: "Audit (lecture seule)", can: "Consulter le journal et l'atelier sans rien pouvoir modifier." },
        administration: { role: "Administration générale", can: "Comptes et rôles, coupures d'urgence, état du service, invitations." },
      },
    },
    tour: {
      title: "Visite guidée : publier une fiche de A à Z", lead: "Comptez une dizaine de minutes. Chaque étape demande une personne différente : c'est une vraie règle de la plateforme, pas un décor.",
      steps: [
        "Entrez comme « Rédaction juridique ». Dans l'atelier, ouvrez « Quitter une colocation », modifiez une phrase, puis envoyez la fiche à la vérification des sources.",
        "Revenez ici et entrez comme « Relecture juridique ». Ouvrez la même fiche, confirmez les sources, passez-la en relecture, puis approuvez-la.",
        "Entrez comme « Validation juridique ». Contrôlez chaque citation, remplissez la liste de contrôle, puis validez.",
        "Entrez comme « Publication ». Mettez la fiche en ligne.",
        "Ouvrez la bibliothèque : votre fiche y est. Posez ensuite à Lawgan une question sur ce sujet.",
      ],
    },
    inbox: { title: "E-mails simulés", lead: "Aucun e-mail ne part. Ceux que la plateforme aurait envoyés s'affichent ici, pour votre espace seulement.", empty: "Aucun e-mail pour l'instant. Créez un compte ou demandez un nouveau mot de passe pour en voir un.", to: "Pour", open: "Ouvrir le lien de cet e-mail" },
    honest: {
      title: "Ce qui fonctionne, ce qui est simulé, ce qui n'existe pas", lead: "Nous préférons le dire clairement.",
      real: "Fonctionne vraiment",
      realList: ["Site en français, néerlandais et anglais", "Recherche, filtres et fiches de la bibliothèque", "Inscription, connexion, double authentification, espace personnel", "Export et suppression de ses données", "Atelier : rédaction, relecture, validation à plusieurs personnes, publication, versions, journal", "Lawgan : questions de précision, réponse, sources citées, signalement", "Préorientation vers un organisme", "Rôles, comptes, coupures d'urgence, état du service"],
      simulated: "Simulé ou fictif",
      simulatedList: ["Toutes les fiches, règles, sources, personnes et organisations", "Les validations : aucun juriste n'a rien validé", "Lawgan sans intelligence artificielle : il choisit et assemble des extraits de fiches fictives", "Les e-mails : affichés ici, jamais envoyés", "Les codes de sécurité : affichés ici au lieu d'un téléphone", "La vérification des professionnels : profils inventés"],
      absent: "N'existe pas encore",
      absentList: ["Modèles de lettres et calculateurs de délais", "Prise de contact ou rendez-vous avec un professionnel", "Envoi de courrier ou dépôt de dossier auprès d'un organisme", "Paiement ou abonnement", "Réponses d'une véritable intelligence artificielle", "Pays autres que la Belgique"],
    },
  },
  signUp: {
    notice: "Démonstration : inventez tout. L'adresse proposée est fictive et l'e-mail de confirmation s'affiche dans les e-mails simulés de la page « Essayer Loi Claire ».",
    hint: "Adresse fictive seulement, terminée par @demo.invalid.", refused: "N'utilisez pas une vraie adresse : elle doit finir par @demo.invalid.", inbox: "Lire l'e-mail simulé et confirmer le compte",
  },
  site: {
    territory: { active: "démonstration", explain: "Dans cette démonstration, seule la Belgique contient des fiches, toutes fictives. Changer de langue traduit l'interface : le droit applicable dépend du territoire, pas de la langue." },
    status: { preview: "Démonstration publique — contenu fictif." },
    home: {
      metaDescription: "Essayez la plateforme Loi Claire sans inscription : bibliothèque, Lawgan, atelier et administration, avec des données fictives.",
      lead: "Loi Claire aide à comprendre sa situation, ses options et ses démarches, à partir de sources officielles. Essayez ici toute la plateforme, sans inscription, sur des exemples fictifs.",
      searchHint: "La recherche porte sur des fiches FICTIVES. N'écrivez aucune information personnelle.",
      searchHintDemo: "La recherche porte sur des fiches FICTIVES. N'écrivez aucune information personnelle. Vous pouvez aussi interroger Lawgan.",
      lawganText: "Posez une question à Lawgan : il demande ce qui lui manque, répond à partir des fiches, cite chaque source et oriente vers un professionnel quand il le faut. Ici, les fiches sont fictives et aucune intelligence artificielle n'est connectée.",
      lawganStatusDemo: "À essayer — fiches fictives, sans intelligence artificielle.", lawganCta: "Essayer Lawgan",
      servicesTitle: "Ce que vous pouvez essayer, et ce qui n'existe pas encore",
      available: "Fonctionne ici", demoColumn: "Simulé ou fictif", preparing: "N'existe pas encore",
      servicesAvailable: ["Recherche, filtres et fiches", "Compte, connexion et espace personnel", "Atelier éditorial et administration", "Interface en français, néerlandais et anglais"],
      servicesDemo: ["Contenus juridiques, personnes et organismes", "Validations par des juristes", "Lawgan, sans intelligence artificielle", "E-mails, affichés sans être envoyés"],
      servicesPreparingDemo: ["Fiches réelles validées par des juristes", "Modèles de documents et calculateurs de délais", "Mise en relation avec un professionnel", "Paiement"],
      ctaTitle: "Essayez tous les métiers de la plateforme", ctaText: "Particulier, rédaction, validation, publication, administration : choisissez un profil fictif, sans inscription. Vos essais restent dans votre copie personnelle, puis s'effacent.",
      ctaButton: "Choisir un profil", ctaSecondary: "Poser une question à Lawgan",
      limits: [
        "Loi Claire n'est pas un cabinet d'avocats et ne vous représente pas.",
        "Cette démonstration ne contient aucune information juridique réelle.",
        "Elle n'écrit à personne : aucun e-mail, courrier ou dossier ne part.",
        "Elle ne montre aucun utilisateur, avocat ou partenaire réel.",
      ],
    },
    library: { lead: "Cherchez, filtrez et ouvrez les fiches comme dans le futur service. Celles-ci sont inventées. Une fiche que vous publiez dans l'atelier apparaît aussi ici, pour vous seulement." },
    lawgan: { status: "Lawgan est coupé dans votre espace d'essai. Remettez l'espace à zéro ou rétablissez-le depuis l'administration." },
    about: { stage: "Loi Claire est un projet en préparation. Ce site en est une démonstration publique, entièrement utilisable avec des données fictives. Aucune fiche réelle n'est encore validée." },
    contact: { noForm: "Il n'y a volontairement aucun formulaire de contact sur cette démonstration." },
    faq: { items: [
      { q: "Est-ce que je peux utiliser ces fiches ?", a: "Non. Toutes les fiches de cette démonstration sont inventées. Pour une vraie question, adressez-vous à un avocat, un notaire ou un service d'aide juridique." },
      { q: "Faut-il s'inscrire ou demander un accès ?", a: "Non. Ouvrez la page « Essayer Loi Claire », choisissez un profil fictif et entrez." },
      { q: "Lawgan est-il une intelligence artificielle ?", a: "Pas ici. Il suit de vraies étapes (comprendre, chercher, vérifier, citer), mais sa réponse est faite d'extraits de fiches fictives choisis automatiquement. Aucun modèle d'IA n'est connecté." },
      { q: "Les autres visiteurs voient-ils ce que je fais ?", a: "Non. Chaque visiteur travaille dans sa propre copie de la base de données." },
      { q: "Des juristes ont-ils validé ce contenu ?", a: "Non. Les validations affichées sont des essais faits par des personnages fictifs." },
      { q: "Que faites-vous de mes données ?", a: "Ce que vous écrivez reste dans votre copie, effacée après une période sans activité, à votre demande ou au redémarrage du serveur. N'écrivez rien de réel." },
    ] },
    footer: { disclaimer: "Démonstration : contenu juridique fictif, sans aucune valeur.", preview: "Démonstration publique — données fictives, effacées régulièrement." },
    errors: { notFound: "Cette page n'existe pas dans la démonstration." },
  },
  ui: { legal: {
    draft: "Texte propre à cette démonstration, non relu par un juriste.",
    terms: [
      "Ce site est une démonstration publique et gratuite du projet Loi Claire. Il ne fournit aucun service juridique.",
      "Tout son contenu est fictif : fiches, règles, délais, sources, organismes, personnes et réponses de Lawgan. Il ne doit servir à aucune décision.",
      "Utilisez seulement des informations inventées. N'écrivez ni donnée personnelle, ni situation réelle, ni contenu illégal ou blessant.",
      "Votre copie d'essai est temporaire et peut disparaître à tout moment. N'y gardez rien d'important.",
      "Les tentatives d'intrusion, l'envoi massif de demandes et la présentation de ces exemples comme du droit réel sont interdits.",
      "Le site peut être modifié ou arrêté à tout moment.",
    ],
    privacy: [
      "Ce que vous écrivez (compte fictif, messages à Lawgan, fiches) est enregistré dans une copie de démonstration réservée à votre navigateur. N'y mettez aucune donnée personnelle.",
      "Effacement : la copie entière est supprimée après une période sans activité, au plus tard six heures après sa création, dès que vous la remettez à zéro, ou quand le serveur redémarre. Aucune sauvegarde n'en est faite.",
      "Cookies : un cookie relie votre navigateur à votre copie, d'autres gardent votre connexion, votre territoire et vos conversations. Tous servent au fonctionnement. Il n'y a ni mesure d'audience, ni publicité.",
      "Adresse IP : elle est nécessaire pour vous répondre et pour limiter les abus. Le serveur la garde en mémoire vive ; elle peut aussi figurer dans votre copie, avec vos sessions, et disparaît avec elle. L'hébergeur peut en conserver une trace technique selon ses propres règles.",
      "Aucune donnée n'est vendue, ni transmise à une intelligence artificielle, à un organisme ou à un professionnel.",
      "La personne qui publie cette démonstration et l'hébergeur sont indiqués dans les mentions légales. Vous pouvez y trouver l'adresse à laquelle poser une question.",
    ],
  } },
  lawgan: { chat: {
    lead: "Décrivez une situation inventée. Lawgan pose les questions utiles, puis explique ce que disent les fiches fictives, avec leurs sources fictives.",
    demoBanner: "Mode démonstration : les fiches, règles et organismes utilisés sont FICTIFS. Rien ici n'est du droit réel.",
    anonymousNote: "Ces conversations restent dans votre copie d'essai et s'effacent avec elle.", accountNote: "Ces conversations restent dans votre copie d'essai et s'effacent avec elle.",
    placeholder: "Ex. : mon propriétaire refuse de me rendre ma garantie locative en Wallonie",
    phases: { searching: "Je cherche dans les fiches fictives…" },
    cite: { verified: "vérification fictive le {date}", source: "Source fictive", open: "Lien inactif : source inventée" },
    resource: { verifiedOn: "Organisme imaginaire, vérification fictive du {date}" },
    disclaimer: "Démonstration : cette réponse vient de fiches fictives. Ce n'est pas une consultation juridique et elle n'est pas nécessairement à jour.",
    report: { explain: "Seules cette réponse et votre question apparaîtront dans l'atelier de votre copie d'essai. Personne d'autre ne les reçoit.", sent: "Signalement enregistré. Vous le trouverez dans l'atelier de votre copie, comme « Coordination éditoriale »." },
    engine: { extractive: "Aucune intelligence artificielle n'est connectée. Lawgan choisit et assemble automatiquement des extraits de fiches fictives." },
  } },
};

const nl: InteractiveMessages = {
  banner: {
    strong: "LOI CLAIRE — OPENBARE DEMONSTRATIE.",
    text: "De getoonde accounts, gegevens, instanties en situaties zijn fictief. De juridische antwoorden en inhoud van deze demonstratie vormen geen juridisch advies en zijn niet noodzakelijk actueel.",
    as: "U test als:", visitor: "bezoeker zonder account", change: "Profiel kiezen, gesimuleerde e-mails lezen, alles terugzetten",
  },
  page: {
    title: "Loi Claire uitproberen", description: "Kies een fictief profiel en test het hele platform, zonder registratie of toestemming.",
    lead: "Kies een profiel: u bent meteen binnen. U mag alles wijzigen, publiceren of verwijderen. U werkt in een kopie van het platform die voor u is gemaakt: andere bezoekers zien niet wat u doet, en u ziet niet wat zij doen.",
    privacy: "Vul geen echte informatie in: geen naam, geen echt adres, geen echte situatie.",
    expired: "Uw testruimte is afgelopen en de gegevens zijn gewist. Kies een profiel om een nieuwe te openen.",
    reset: "Klaar: uw testruimte staat weer in de beginstand.",
    noSignIn: "Dit account aanvaardt de automatische aanmelding niet meer (wachtwoord, tweestapsverificatie of toegang gewijzigd tijdens uw test, of te veel pogingen in één minuut). Wacht een minuut of zet de ruimte terug op nul.",
    space: {
      title: "Uw testruimte", none: "U hebt nog geen eigen ruimte. Ze wordt vanzelf gemaakt bij uw eerste actie, bijvoorbeeld wanneer u een profiel kiest.",
      mine: "Uw ruimte is open. Zonder activiteit wordt ze gewist na {time}. Ze kan ook vroeger verdwijnen als de server herstart.",
      button: "Alles terugzetten", confirm: "Ik wil alles wissen wat ik in deze test heb gedaan",
    },
    accounts: {
      title: "Een profiel kiezen", lead: "Deze personen bestaan niet. Met één klik wordt u aangemeld via de echte aanmeldprocedure; de demonstratie vult alleen het wachtwoord en de code voor u in.",
      enter: "Binnengaan als: {name}", current: "huidig profiel", address: "Adres", password: "Wachtwoord van alle profielen", code: "Huidige code",
      codeNote: "Wie zich zelf wil aanmelden met een teamprofiel, heeft ook een code van 6 cijfers nodig. In werkelijkheid verschijnt die op de telefoon van de persoon. Ze verandert om de 30 seconden.",
      refresh: "Huidige codes tonen", blocked: "geen", none: "geen code",
      list: {
        particulier: { role: "Particulier", can: "Persoonlijke ruimte, accountbeveiliging, gegevens downloaden en wissen, gesprekken met Lawgan." },
        redaction: { role: "Juridische redactie", can: "Een fiche schrijven, bronnen citeren en indienen. Er ligt een fiche klaar." },
        relecture: { role: "Juridische nalezing", can: "Bronnen controleren, nalezen, verbeteringen vragen. Er ligt een fiche klaar." },
        validation: { role: "Juridische validatie", can: "Elke verwijzing controleren, de controlelijst invullen, valideren. Er ligt een fiche klaar." },
        publication: { role: "Publicatie", can: "Een door anderen gevalideerde fiche online zetten en ze daarna in de bibliotheek bekijken." },
        coordination: { role: "Redactiecoördinatie", can: "Werk verdelen, vertragingen opvolgen, meldingen over Lawgan behandelen." },
        pays: { role: "Beheer België", can: "Toegangen en het professionele netwerk beheren voor één land." },
        audit: { role: "Audit (alleen lezen)", can: "Het logboek en de redactie bekijken zonder iets te kunnen wijzigen." },
        administration: { role: "Algemeen beheer", can: "Accounts en rollen, noodonderbrekingen, toestand van de dienst, uitnodigingen." },
      },
    },
    tour: {
      title: "Rondleiding: een fiche publiceren van A tot Z", lead: "Reken op een tiental minuten. Elke stap vraagt een andere persoon: dat is een echte regel van het platform, geen decor.",
      steps: [
        "Ga binnen als ‘Juridische redactie’. Open in de redactie ‘Quitter une colocation’, wijzig een zin en stuur de fiche naar de broncontrole.",
        "Kom hier terug en ga binnen als ‘Juridische nalezing’. Open dezelfde fiche, bevestig de bronnen, zet ze in nalezing en keur ze goed.",
        "Ga binnen als ‘Juridische validatie’. Controleer elke verwijzing, vul de controlelijst in en valideer.",
        "Ga binnen als ‘Publicatie’. Zet de fiche online.",
        "Open de bibliotheek in het Frans: uw fiche staat erin. Stel Lawgan daarna in het Frans een vraag over dit onderwerp.",
      ],
    },
    inbox: { title: "Gesimuleerde e-mails", lead: "Er vertrekt geen enkele e-mail. Wat het platform zou hebben verstuurd, verschijnt hier, alleen voor uw ruimte.", empty: "Nog geen e-mails. Maak een account aan of vraag een nieuw wachtwoord om er een te zien.", to: "Aan", open: "De link in deze e-mail openen" },
    honest: {
      title: "Wat werkt, wat gesimuleerd is, wat niet bestaat", lead: "We zeggen het liever duidelijk.",
      real: "Werkt echt",
      realList: ["Site in het Frans, Nederlands en Engels", "Zoeken, filters en fiches van de bibliotheek", "Registratie, aanmelding, tweestapsverificatie, persoonlijke ruimte", "Eigen gegevens exporteren en wissen", "Redactie: schrijven, nalezen, valideren door meerdere personen, publiceren, versies, logboek", "Lawgan: verduidelijkende vragen, antwoord, geciteerde bronnen, melding", "Doorverwijzing naar een instantie", "Rollen, accounts, noodonderbrekingen, toestand van de dienst"],
      simulated: "Gesimuleerd of fictief",
      simulatedList: ["Alle fiches, regels, bronnen, personen en organisaties", "De validaties: geen enkele jurist heeft iets gevalideerd", "Lawgan zonder artificiële intelligentie: hij kiest en combineert uittreksels uit fictieve fiches", "De e-mails: hier getoond, nooit verstuurd", "De beveiligingscodes: hier getoond in plaats van op een telefoon", "De controle van professionals: verzonnen profielen"],
      absent: "Bestaat nog niet",
      absentList: ["Modelbrieven en termijnberekeningen", "Contact of een afspraak met een professional", "Post versturen of een dossier indienen bij een instantie", "Betaling of abonnement", "Antwoorden van echte artificiële intelligentie", "Andere landen dan België"],
    },
  },
  signUp: {
    notice: "Demonstratie: verzin alles. Het voorgestelde adres is fictief en de bevestigingsmail verschijnt bij de gesimuleerde e-mails op de pagina ‘Loi Claire uitproberen’.",
    hint: "Alleen een fictief adres dat eindigt op @demo.invalid.", refused: "Gebruik geen echt adres: het moet eindigen op @demo.invalid.", inbox: "De gesimuleerde e-mail lezen en het account bevestigen",
  },
  site: {
    territory: { active: "demonstratie", explain: "In deze demonstratie bevat alleen België fiches, allemaal fictief. Een andere taal kiezen vertaalt de interface: het toepasselijke recht hangt af van het grondgebied, niet van de taal." },
    status: { preview: "Openbare demonstratie — fictieve inhoud." },
    home: {
      metaDescription: "Probeer het platform Loi Claire zonder registratie: bibliotheek, Lawgan, redactie en beheer, met fictieve gegevens.",
      lead: "Loi Claire helpt mensen hun situatie, hun opties en de nodige stappen te begrijpen, op basis van officiële bronnen. Probeer hier het hele platform, zonder registratie, met fictieve voorbeelden.",
      searchHint: "De zoekopdracht doorzoekt FICTIEVE fiches. Vul geen persoonlijke informatie in.",
      searchHintDemo: "De zoekopdracht doorzoekt FICTIEVE fiches. Vul geen persoonlijke informatie in. U kunt ook Lawgan een vraag stellen.",
      lawganText: "Stel Lawgan een vraag: hij vraagt wat hij nog moet weten, antwoordt op basis van de fiches, citeert elke bron en verwijst door naar een professional wanneer dat nodig is. Hier zijn de fiches fictief en is er geen artificiële intelligentie aangesloten.",
      lawganStatusDemo: "Uit te proberen — fictieve fiches, zonder artificiële intelligentie.", lawganCta: "Lawgan uitproberen",
      servicesTitle: "Wat u kunt uitproberen, en wat nog niet bestaat",
      available: "Werkt hier", demoColumn: "Gesimuleerd of fictief", preparing: "Bestaat nog niet",
      servicesAvailable: ["Zoeken, filters en fiches", "Account, aanmelding en persoonlijke ruimte", "Redactie en beheer", "Interface in het Frans, Nederlands en Engels"],
      servicesDemo: ["Juridische inhoud, personen en instanties", "Validaties door juristen", "Lawgan, zonder artificiële intelligentie", "E-mails, getoond maar niet verstuurd"],
      servicesPreparingDemo: ["Echte fiches, gevalideerd door juristen", "Modeldocumenten en termijnberekeningen", "Contact met een professional", "Betaling"],
      ctaTitle: "Probeer alle rollen van het platform", ctaText: "Particulier, redactie, validatie, publicatie, beheer: kies een fictief profiel, zonder registratie. Uw tests blijven in uw eigen kopie en worden daarna gewist.",
      ctaButton: "Een profiel kiezen", ctaSecondary: "Lawgan een vraag stellen",
      limits: [
        "Loi Claire is geen advocatenkantoor en vertegenwoordigt u niet.",
        "Deze demonstratie bevat geen enkele echte juridische informatie.",
        "Ze schrijft naar niemand: er vertrekt geen e-mail, brief of dossier.",
        "Ze toont geen enkele echte gebruiker, advocaat of partner.",
      ],
    },
    library: { lead: "Zoek, filter en open de fiches zoals in de toekomstige dienst. Deze zijn verzonnen. Een fiche die u in de redactie publiceert, verschijnt ook hier, alleen voor u." },
    lawgan: { status: "Lawgan is uitgeschakeld in uw testruimte. Zet de ruimte terug op nul of schakel Lawgan opnieuw in via het beheer." },
    about: { stage: "Loi Claire is een project in voorbereiding. Deze site is er een openbare demonstratie van, volledig bruikbaar met fictieve gegevens. Er is nog geen enkele echte fiche gevalideerd." },
    contact: { noForm: "Deze demonstratie heeft bewust geen contactformulier." },
    faq: { items: [
      { q: "Mag ik deze fiches gebruiken?", a: "Nee. Alle fiches in deze demonstratie zijn verzonnen. Richt u voor een echte vraag tot een advocaat, een notaris of een dienst voor juridische bijstand." },
      { q: "Moet ik me registreren of toegang vragen?", a: "Nee. Open de pagina ‘Loi Claire uitproberen’, kies een fictief profiel en ga binnen." },
      { q: "Is Lawgan artificiële intelligentie?", a: "Hier niet. Hij volgt echte stappen (begrijpen, zoeken, controleren, citeren), maar zijn antwoord bestaat uit automatisch gekozen uittreksels uit fictieve fiches. Er is geen AI-model aangesloten." },
      { q: "Zien andere bezoekers wat ik doe?", a: "Nee. Elke bezoeker werkt in een eigen kopie van de databank." },
      { q: "Hebben juristen deze inhoud gevalideerd?", a: "Nee. De getoonde validaties zijn tests door fictieve personages." },
      { q: "Wat doet u met mijn gegevens?", a: "Wat u schrijft, blijft in uw kopie. Die wordt gewist na een periode zonder activiteit, op uw vraag of wanneer de server herstart. Schrijf niets dat echt is." },
    ] },
    footer: { disclaimer: "Demonstratie: fictieve juridische inhoud zonder enige waarde.", preview: "Openbare demonstratie — fictieve gegevens, regelmatig gewist." },
    errors: { notFound: "Deze pagina bestaat niet in de demonstratie." },
  },
  ui: { legal: {
    draft: "Tekst voor deze demonstratie, niet nagelezen door een jurist.",
    terms: [
      "Deze site is een openbare en gratis demonstratie van het project Loi Claire. Ze levert geen juridische dienst.",
      "Alle inhoud is fictief: fiches, regels, termijnen, bronnen, instanties, personen en antwoorden van Lawgan. Ze mag voor geen enkele beslissing dienen.",
      "Gebruik alleen verzonnen informatie. Schrijf geen persoonsgegevens, echte situaties of illegale of kwetsende inhoud.",
      "Uw testkopie is tijdelijk en kan op elk moment verdwijnen. Bewaar er niets belangrijks in.",
      "Inbraakpogingen, massale aanvragen en het voorstellen van deze voorbeelden als echt recht zijn verboden.",
      "De site kan op elk moment worden gewijzigd of stopgezet.",
    ],
    privacy: [
      "Wat u schrijft (fictief account, berichten aan Lawgan, fiches) wordt bewaard in een demonstratiekopie die alleen bij uw browser hoort. Zet er geen persoonsgegevens in.",
      "Wissen: de volledige kopie wordt verwijderd na een periode zonder activiteit, uiterlijk zes uur na het aanmaken, zodra u ze terugzet op nul, of wanneer de server herstart. Er wordt geen back-up van gemaakt.",
      "Cookies: één cookie koppelt uw browser aan uw kopie, andere bewaren uw aanmelding, uw grondgebied en uw gesprekken. Ze dienen allemaal voor de werking. Er is geen publieksmeting en geen reclame.",
      "IP-adres: het is nodig om u te antwoorden en misbruik te beperken. De server houdt het bij in het werkgeheugen; het kan ook in uw kopie staan, bij uw sessies, en verdwijnt samen met die kopie. De hostingprovider kan er volgens zijn eigen regels een technisch spoor van bewaren.",
      "Er worden geen gegevens verkocht of doorgegeven aan artificiële intelligentie, een instantie of een professional.",
      "Wie deze demonstratie publiceert en wie ze host, staat in de juridische informatie. Daar vindt u ook het adres voor vragen.",
    ],
  } },
  lawgan: { chat: {
    lead: "Beschrijf een verzonnen situatie. Lawgan stelt de nuttige vragen en legt daarna uit wat de fictieve fiches zeggen, met hun fictieve bronnen.",
    demoBanner: "Demonstratiemodus: de gebruikte fiches, regels en instanties zijn FICTIEF. Niets hier is echt recht.",
    anonymousNote: "Deze gesprekken blijven in uw testkopie en worden samen ermee gewist.", accountNote: "Deze gesprekken blijven in uw testkopie en worden samen ermee gewist.",
    placeholder: "Bv.: mijn verhuurder in Wallonië betaalt mijn huurwaarborg niet terug",
    phases: { searching: "Ik zoek in de fictieve fiches…" },
    cite: { verified: "fictieve controle op {date}", source: "Fictieve bron", open: "Link niet actief: verzonnen bron" },
    resource: { verifiedOn: "Denkbeeldige instantie, fictieve controle van {date}" },
    disclaimer: "Demonstratie: dit antwoord komt uit fictieve fiches. Het is geen juridisch advies en is niet noodzakelijk actueel.",
    report: { explain: "Alleen dit antwoord en uw vraag verschijnen in de redactie van uw testkopie. Niemand anders ontvangt ze.", sent: "Melding bewaard. U vindt ze in de redactie van uw kopie, als ‘Redactiecoördinatie’." },
    engine: { extractive: "Er is geen artificiële intelligentie aangesloten. Lawgan kiest en combineert automatisch uittreksels uit fictieve fiches." },
  } },
};

const en: InteractiveMessages = {
  banner: {
    strong: "LOI CLAIRE — PUBLIC DEMONSTRATION.",
    text: "The accounts, data, organisations and situations shown are fictitious. The legal answers and content in this demonstration are not legal advice and are not necessarily up to date.",
    as: "You are trying it as:", visitor: "visitor without an account", change: "Choose a profile, read simulated emails, reset everything",
  },
  page: {
    title: "Try Loi Claire", description: "Choose a fictitious profile and test the whole platform, with no registration or authorisation.",
    lead: "Choose a profile and you are in straight away. You can edit, publish or delete anything. You work in a copy of the platform made for you: other visitors cannot see what you do, and you cannot see what they do.",
    privacy: "Do not enter anything real: not your name, not a real address, not a real situation.",
    expired: "Your trial space has ended and its data has been erased. Choose a profile to open a new one.",
    reset: "Done: your space is back to its starting point.",
    noSignIn: "This account no longer accepts automatic sign-in (its password, two-step verification or access changed during your trial, or there were too many attempts in one minute). Wait a minute, or reset the space.",
    space: {
      title: "Your trial space", none: "You do not have a personal space yet. It is created on its own at your first action, for example when you choose a profile.",
      mine: "Your space is open. Without activity it is erased after {time}. It can also disappear sooner if the server restarts.",
      button: "Reset everything", confirm: "I want to erase everything I did in this trial",
    },
    accounts: {
      title: "Choose a profile", lead: "These people do not exist. One click signs you in through the real sign-in process; the demonstration only fills in the password and code for you.",
      enter: "Enter as: {name}", current: "current profile", address: "Address", password: "Password for every profile", code: "Current code",
      codeNote: "To sign in by hand, team profiles also need a 6-digit code. In real life it appears on the person's phone. It changes every 30 seconds.",
      refresh: "Show the current codes", blocked: "none", none: "no code",
      list: {
        particulier: { role: "Member of the public", can: "Personal space, account security, downloading and deleting data, conversations with Lawgan." },
        redaction: { role: "Legal writing", can: "Write a sheet, cite its sources, submit it. One sheet is waiting." },
        relecture: { role: "Legal review", can: "Check the sources, review, request changes. One sheet is waiting." },
        validation: { role: "Legal validation", can: "Check every citation, complete the checklist, validate. One sheet is waiting." },
        publication: { role: "Publication", can: "Put online a sheet validated by others, then see it in the library." },
        coordination: { role: "Editorial coordination", can: "Share out the work, follow delays, handle reports about Lawgan." },
        pays: { role: "Belgium administration", can: "Manage access and the professional network for a single country." },
        audit: { role: "Audit (read only)", can: "Look at the log and the studio without being able to change anything." },
        administration: { role: "General administration", can: "Accounts and roles, emergency switches, service status, invitations." },
      },
    },
    tour: {
      title: "Guided tour: publish a sheet from start to finish", lead: "Allow about ten minutes. Each step needs a different person: this is a real rule of the platform, not a stage set.",
      steps: [
        "Enter as “Legal writing”. In the studio, open “Quitter une colocation”, change a sentence, then send the sheet to source checking.",
        "Come back here and enter as “Legal review”. Open the same sheet, confirm the sources, move it to review, then approve it.",
        "Enter as “Legal validation”. Check every citation, complete the checklist, then validate.",
        "Enter as “Publication”. Put the sheet online.",
        "Open the library in French: your sheet is there. Then ask Lawgan, in French, a question on the subject.",
      ],
    },
    inbox: { title: "Simulated emails", lead: "No email is ever sent. The ones the platform would have sent appear here, for your space only.", empty: "No email yet. Create an account or ask for a new password to see one.", to: "To", open: "Open the link in this email" },
    honest: {
      title: "What works, what is simulated, what does not exist", lead: "We would rather say it plainly.",
      real: "Really works",
      realList: ["Site in French, Dutch and English", "Library search, filters and sheets", "Sign-up, sign-in, two-step verification, personal space", "Exporting and deleting your data", "Studio: writing, review, validation by several people, publication, versions, log", "Lawgan: clarifying questions, answer, cited sources, reporting", "Referral to an organisation", "Roles, accounts, emergency switches, service status"],
      simulated: "Simulated or fictitious",
      simulatedList: ["Every sheet, rule, source, person and organisation", "The validations: no lawyer has validated anything", "Lawgan without artificial intelligence: it picks and assembles excerpts from fictitious sheets", "Emails: shown here, never sent", "Security codes: shown here instead of on a phone", "The vetting of professionals: invented profiles"],
      absent: "Does not exist yet",
      absentList: ["Letter templates and deadline calculators", "Contacting or booking a professional", "Sending post or filing a case with an organisation", "Payment or subscription", "Answers from real artificial intelligence", "Countries other than Belgium"],
    },
  },
  signUp: {
    notice: "Demonstration: make everything up. The suggested address is fictitious and the confirmation email appears among the simulated emails on the “Try Loi Claire” page.",
    hint: "Fictitious address only, ending in @demo.invalid.", refused: "Do not use a real address: it must end in @demo.invalid.", inbox: "Read the simulated email and confirm the account",
  },
  site: {
    territory: { active: "demonstration", explain: "In this demonstration only Belgium has sheets, all fictitious. Changing language translates the interface: the applicable law depends on the territory, not on the language." },
    status: { preview: "Public demonstration — fictitious content." },
    home: {
      metaDescription: "Try the Loi Claire platform without registering: library, Lawgan, studio and administration, with fictitious data.",
      lead: "Loi Claire helps people understand their situation, their options and the steps to take, based on official sources. Try the whole platform here, without registering, on fictitious examples.",
      searchHint: "Search covers FICTITIOUS sheets. Do not enter any personal information.",
      searchHintDemo: "Search covers FICTITIOUS sheets. Do not enter any personal information. You can also ask Lawgan.",
      lawganText: "Ask Lawgan a question: it asks for what it is missing, answers from the sheets, cites every source and points to a professional when needed. Here the sheets are fictitious and no artificial intelligence is connected.",
      lawganStatusDemo: "Ready to try — fictitious sheets, no artificial intelligence.", lawganCta: "Try Lawgan",
      servicesTitle: "What you can try, and what does not exist yet",
      available: "Works here", demoColumn: "Simulated or fictitious", preparing: "Does not exist yet",
      servicesAvailable: ["Search, filters and sheets", "Account, sign-in and personal space", "Editorial studio and administration", "Interface in French, Dutch and English"],
      servicesDemo: ["Legal content, people and organisations", "Validations by lawyers", "Lawgan, without artificial intelligence", "Emails, shown but never sent"],
      servicesPreparingDemo: ["Real sheets validated by lawyers", "Document templates and deadline calculators", "Being put in touch with a professional", "Payment"],
      ctaTitle: "Try every role on the platform", ctaText: "Member of the public, writing, validation, publication, administration: choose a fictitious profile, without registering. Your trials stay in your own copy, then are erased.",
      ctaButton: "Choose a profile", ctaSecondary: "Ask Lawgan a question",
      limits: [
        "Loi Claire is not a law firm and does not represent you.",
        "This demonstration contains no real legal information.",
        "It writes to nobody: no email, letter or file is ever sent.",
        "It shows no real user, lawyer or partner.",
      ],
    },
    library: { lead: "Search, filter and open the sheets as in the future service. These are invented. A sheet you publish in the studio also appears here, for you only." },
    lawgan: { status: "Lawgan is switched off in your trial space. Reset the space or switch it back on from the administration." },
    about: { stage: "Loi Claire is a project in preparation. This site is a public demonstration of it, fully usable with fictitious data. No real sheet has been validated yet." },
    contact: { noForm: "This demonstration deliberately has no contact form." },
    faq: { items: [
      { q: "Can I use these sheets?", a: "No. Every sheet in this demonstration is invented. For a real question, contact a lawyer, a notary or a legal aid service." },
      { q: "Do I need to register or ask for access?", a: "No. Open the “Try Loi Claire” page, choose a fictitious profile and enter." },
      { q: "Is Lawgan artificial intelligence?", a: "Not here. It follows real steps (understand, search, check, cite), but its answer is made of excerpts from fictitious sheets, chosen automatically. No AI model is connected." },
      { q: "Can other visitors see what I do?", a: "No. Each visitor works in their own copy of the database." },
      { q: "Have lawyers validated this content?", a: "No. The validations shown are trials carried out by fictitious characters." },
      { q: "What do you do with my data?", a: "What you write stays in your copy, which is erased after a period without activity, at your request or when the server restarts. Do not write anything real." },
    ] },
    footer: { disclaimer: "Demonstration: fictitious legal content with no value whatsoever.", preview: "Public demonstration — fictitious data, erased regularly." },
    errors: { notFound: "This page does not exist in the demonstration." },
  },
  ui: { legal: {
    draft: "Text specific to this demonstration, not reviewed by a lawyer.",
    terms: [
      "This site is a free public demonstration of the Loi Claire project. It provides no legal service.",
      "All its content is fictitious: sheets, rules, deadlines, sources, organisations, people and Lawgan's answers. It must not be used for any decision.",
      "Use invented information only. Do not enter personal data, real situations, or illegal or hurtful content.",
      "Your trial copy is temporary and can disappear at any time. Do not keep anything important in it.",
      "Intrusion attempts, mass requests and presenting these examples as real law are forbidden.",
      "The site can be changed or stopped at any time.",
    ],
    privacy: [
      "What you write (fictitious account, messages to Lawgan, sheets) is stored in a demonstration copy reserved for your browser. Do not put any personal data in it.",
      "Erasure: the entire copy is deleted after a period without activity, at the latest six hours after it was created, as soon as you reset it, or when the server restarts. No backup is made.",
      "Cookies: one cookie links your browser to your copy; others keep your sign-in, your territory and your conversations. All are needed for the site to work. There is no audience measurement and no advertising.",
      "IP address: it is needed to answer you and to limit abuse. The server keeps it in working memory; it can also appear in your copy, with your sessions, and disappears with it. The hosting provider may keep a technical trace under its own rules.",
      "No data is sold, or passed on to artificial intelligence, an organisation or a professional.",
      "The person publishing this demonstration and the hosting provider are named in the legal notice, along with an address for questions.",
    ],
  } },
  lawgan: { chat: {
    lead: "Describe an invented situation. Lawgan asks the questions that matter, then explains what the fictitious sheets say, with their fictitious sources.",
    demoBanner: "Demonstration mode: the sheets, rules and organisations used are FICTITIOUS. Nothing here is real law.",
    anonymousNote: "These conversations stay in your trial copy and are erased with it.", accountNote: "These conversations stay in your trial copy and are erased with it.",
    placeholder: "E.g. a shop refuses to repair the faulty product I bought",
    phases: { searching: "Searching the fictitious sheets…" },
    cite: { verified: "fictitious check on {date}", source: "Fictitious source", open: "Inactive link: invented source" },
    resource: { verifiedOn: "Imaginary organisation, fictitious check of {date}" },
    disclaimer: "Demonstration: this answer comes from fictitious sheets. It is not legal advice and is not necessarily up to date.",
    report: { explain: "Only this answer and your question will appear in the studio of your trial copy. Nobody else receives them.", sent: "Report saved. You will find it in the studio of your copy, as “Editorial coordination”." },
    engine: { extractive: "No artificial intelligence is connected. Lawgan automatically picks and assembles excerpts from fictitious sheets." },
  } },
};

export const INTERACTIVE: Record<Locale, InteractiveMessages> = { fr, nl, en };
