import type { Locale, Messages, SiteMessages } from "./index";

/**
 * Textes de la DÉMONSTRATION PUBLIQUE (APP_ENV=public_demo). Ils remplacent les phrases du site qui parlent d'un vrai
 * service : fiches « validées », sources « officielles », comptes, données collectées. Mêmes clés dans les trois langues (test).
 */
type Deep<T> = T extends string ? string : T extends readonly unknown[] ? T : { [K in keyof T]?: Deep<T[K]> };

export interface DemoMessages {
  banner: string; bannerStrong: string; titleSuffix: string; readOnly: string;
  listNote: string; ctaTitle: string; ctaText: string; ctaLibrary: string; ctaLawgan: string;
  lawgan: { title: string; label: string; note: string; you: string; question: string; ask: string; reply: string; answerTitle: string; blocks: { title: string; text: string }[]; source: string; sheetLink: string };
  linkOff: string; publisher: string; publisherMissing: string; contact: string; contactMissing: string; contactLead: string; host: string; hostMissing: string;
  site: Deep<SiteMessages>; ui: Deep<Messages>;
}

const fr: DemoMessages = {
  bannerStrong: "Démonstration publique : contenu juridique FICTIF.",
  banner: "Fiches, règles, délais, sources et organismes sont inventés. Ne vous en servez pour aucune décision. Aucun service n'est ouvert.",
  titleSuffix: "Loi Claire (démonstration)",
  readOnly: "Cette démonstration est en lecture seule.",
  listNote: "Toutes les fiches ci-dessous sont FICTIVES. Elles montrent la présentation du futur service, pas le droit belge. N'écrivez aucune information personnelle dans la recherche.",
  ctaTitle: "Une démonstration, pas encore un service",
  ctaText: "Aucun compte, aucun paiement, aucune question à un assistant : ce site montre à quoi ressemblera Loi Claire. Le vrai service n'ouvrira qu'avec des fiches validées par des juristes.",
  ctaLibrary: "Voir les fiches fictives", ctaLawgan: "Voir l'aperçu de Lawgan",
  lawgan: {
    title: "Aperçu : à quoi ressemblera une réponse", label: "Exemple écrit à l'avance — rien n'est calculé",
    note: "Lawgan est fermé. Cet échange est un texte fixe, rédigé par l'équipe à partir d'une fiche fictive : aucune intelligence artificielle ne fonctionne sur ce site et vous ne pouvez pas poser de question.",
    you: "Vous", question: "Mon propriétaire garde ma garantie locative depuis la fin du bail.", ask: "Dans quelle Région se trouve le logement ?", reply: "En Wallonie.",
    answerTitle: "Réponse fictive, en blocs vérifiables",
    blocks: [
      { title: "La règle", text: "Selon la règle fictive D-1, la garantie est restituée dans les 30 jours de démonstration suivant la fin du bail." },
      { title: "L'exception", text: "Le bailleur peut retenir une partie de la garantie, selon la règle fictive D-1, seulement pour des dégâts constatés dans l'état des lieux de sortie." },
      { title: "La démarche", text: "Envoyer d'abord une mise en demeure écrite au bailleur, puis saisir le juge de paix fictif de démonstration." },
    ],
    source: "Source fictive citée : « Texte officiel FICTIF de démonstration n° 1 », art. D-1.", sheetLink: "Ouvrir la fiche fictive utilisée",
  },
  linkOff: "lien inactif : source inventée",
  publisher: "Démonstration publiée par", publisherMissing: "La personne qui publie cette démonstration n'est pas encore indiquée.",
  contact: "Pour toute question sur le projet :", contactMissing: "Aucune adresse de contact n'est encore indiquée.",
  contactLead: "Ce site est une démonstration. Vous pouvez contacter l'équipe au sujet du projet, pas pour une question juridique.",
  host: "Hébergement de cette démonstration :", hostMissing: "L'hébergeur de cette démonstration n'est pas encore indiqué.",
  site: {
    territory: { active: "démonstration", explain: "Ce choix est inactif dans la démonstration. Dans le vrai service, seuls les territoires dont les contenus ont été vérifiés et validés seront proposés." },
    status: { preview: "Démonstration publique — contenu fictif." },
    home: {
      eyebrow: "Démonstration publique · contenu fictif",
      metaDescription: "Démonstration publique de Loi Claire : la présentation du projet, avec des fiches fictives. Aucun service juridique n'est ouvert.",
      lead: "Loi Claire aidera chacun à comprendre sa situation, ses options et ses démarches, avec des explications appuyées sur des sources officielles. Découvrez ici sa présentation, sur des exemples fictifs.",
      searchLabel: "Essayez la recherche (fiches fictives)", searchHint: "La recherche porte sur six fiches FICTIVES. N'écrivez aucune information personnelle.",
      libraryText: "Dans le vrai service, chaque fiche indiquera ses sources officielles, sa date de vérification et sa période de validité, et rien ne sera publié sans validation par une seconde personne. Ici, tout cela est montré avec des données inventées.",
      libraryCount: "{n} fiche(s) fictive(s) à découvrir dans cette langue.", libraryCountZero: "Aucune fiche fictive dans cette langue.",
      lawganText: "Lawgan répondra uniquement à partir des fiches validées, en citant chaque source et en vous orientant vers un professionnel quand la situation l'exige. Il n'est pas un avocat.",
      lawganStatus: "Fermé — seul un exemple écrit à l'avance est visible.",
      trustTitle: "Les règles que le vrai service suivra",
      trust: [
        { title: "Sources officielles", text: "Textes de loi et publications officielles, avec la référence précise de l'article utilisé." },
        { title: "Validation à quatre yeux", text: "Toute fiche sera relue et validée par une autre personne que son auteur avant publication." },
        { title: "Dates visibles", text: "Date de vérification, période de validité et prochaine révision seront affichées sur chaque fiche." },
        { title: "Territoire explicite", text: "Fédéral, Région ou Communauté : chaque fiche dira précisément où elle s'applique." },
      ],
      servicesTitle: "Ce que montre cette démonstration, et ce qui n'est pas ouvert",
      available: "À voir ici", preparing: "Pas ouvert",
      servicesAvailable: ["Présentation du projet en français, néerlandais et anglais", "Recherche et lecture de fiches fictives", "Exemple figé d'une réponse de Lawgan", "Présentation d'organismes imaginaires"],
      servicesPreparing: ["Fiches juridiques réelles et validées", "Lawgan, l'assistant juridique sourcé", "Comptes personnels", "Modèles de documents, calculateurs et annuaire"],
      exampleNote: "Dans le vrai service, chaque bloc renverra à une fiche validée et à l'article officiel qui la fonde.",
      limits: [
        "Loi Claire n'est pas un cabinet d'avocats et ne vous représente pas.",
        "Cette démonstration ne contient aucune information juridique réelle.",
        "Elle ne collecte aucun compte, aucun message et aucun document.",
        "Elle ne montre aucun utilisateur, avocat ou partenaire : le projet n'en annonce aucun.",
      ],
    },
    rights: { lead: "Choisissez un domaine pour voir comment les fiches seront rangées. Les fiches de cette démonstration sont fictives.", count: "{n} fiche(s) fictive(s)", countZero: "pas d'exemple", territoryNote: "En Belgique, les règles changent selon la Région ou la Communauté. Dans le vrai service, chaque fiche précisera son champ d'application." },
    library: {
      metaDescription: "Démonstration : fiches fictives montrant la présentation de la future bibliothèque de Loi Claire.",
      lead: "Voici comment les fiches seront présentées. Celles-ci sont inventées.",
      verified: "Vérification fictive le", validFrom: "Validité fictive depuis le",
      searchHelp: "Essayez : « mon propriétaire ne rend pas ma garantie », « heures supplémentaires », « facture ». N'écrivez aucune information personnelle.",
      noResults: "Aucune fiche fictive ne correspond à cette recherche.", instantNone: "Aucune fiche fictive ne correspond à ces mots.", noResultsFor: "Aucune fiche fictive ne traite de « {q} ».",
      notAdvice: "Ces résultats sont fictifs : ils montrent le fonctionnement de la recherche, pas une réponse à votre question.",
    },
    entry: {
      status: "Statut", statusValue: "FICTIVE — jamais validée par un juriste", verified: "Vérification fictive le", validity: "Validité fictive", reviewDue: "Révision fictive prévue",
      translation: "Traduction de démonstration.", official: "Source FICTIVE", secondary: "Source FICTIVE", inForce: "date fictive :",
      limits: "Cette fiche est inventée. Ses règles, ses délais, ses articles et ses sources n'existent pas.",
      disclaimer: "Pour une vraie question juridique, adressez-vous à un avocat, un notaire ou un service d'aide juridique.",
      demoNote: "Fiche FICTIVE : la règle, les délais, les articles et les sources sont inventés. Aucun juriste ne l'a validée. Ne l'utilisez pour aucune décision.",
    },
    lawgan: { status: "Lawgan est fermé. Il n'ouvrira que lorsque des fiches réelles et validées seront assez nombreuses pour répondre de façon fiable.", cta: "Explorer les fiches fictives" },
    documents: { cta: "Voir les fiches fictives" },
    professionals: {
      status: "Démonstration", listTitle: "Organismes imaginaires", listLead: "Ces organismes n'existent pas. Ils montrent comment les vrais organismes seront présentés, une fois contrôlés par deux personnes.",
      demoNote: "Organismes FICTIFS : ne cherchez pas à les contacter.", verifiedOn: "Vérification fictive du {date}", noFake: "Aucun professionnel réel n'est affiché ni annoncé comme partenaire.",
    },
    about: { stage: "Loi Claire est un projet en préparation. Ce site en est une démonstration publique. La Belgique sera le premier territoire couvert, en français, néerlandais et anglais ; aucune fiche réelle n'est encore validée." },
    method: { lead: "Voici comment les fiches du vrai service seront rédigées et contrôlées. Les fiches de cette démonstration sont fictives : aucun juriste ne les a validées." },
    legalNotice: { ip: "Les fiches, règles, sources et organismes affichés sont fictifs, créés pour la démonstration. Ils ne peuvent pas être reproduits sans autorisation, ni présentés comme réels.", liability: "Le contenu juridique est inventé et n'a aucune valeur. Il ne doit servir à aucune décision." },
    contact: { text: "Ce site est une démonstration.", noForm: "Il n'y a volontairement aucun formulaire : cette démonstration ne reçoit aucune donnée." },
    faq: { items: [
      { q: "Est-ce que je peux utiliser ces fiches ?", a: "Non. Toutes les fiches de cette démonstration sont inventées. Pour une vraie question, adressez-vous à un avocat, un notaire ou un service d'aide juridique." },
      { q: "À quoi sert ce site ?", a: "À montrer à quoi ressemblera Loi Claire : la présentation des fiches, la recherche, les trois langues et la méthode de travail." },
      { q: "Puis-je poser une question à Lawgan ?", a: "Non. Lawgan est fermé et aucune intelligence artificielle ne fonctionne ici. Vous voyez seulement un exemple écrit à l'avance." },
      { q: "Puis-je créer un compte ?", a: "Non. Il n'y a ni compte, ni inscription, ni paiement dans cette démonstration." },
      { q: "Des juristes ont-ils validé ce contenu ?", a: "Non. Aucune fiche réelle n'est encore validée. Le vrai service n'ouvrira qu'avec des fiches relues et validées par des juristes." },
      { q: "Que faites-vous de mes données ?", a: "Le site ne demande et n'enregistre aucune donnée, et ne dépose aucun cookie. Évitez d'écrire des informations personnelles dans la recherche." },
    ] },
    footer: { disclaimer: "Démonstration : contenu juridique fictif, sans aucune valeur.", preview: "Démonstration publique — aucun service ouvert." },
    errors: { notFound: "Cette page n'existe pas ou n'est pas ouverte dans la démonstration.", error: "Vous pouvez réessayer dans un instant." },
  },
  ui: {
    legal: {
      draft: "Texte propre à cette démonstration, non relu par un juriste.",
      terms: [
        "Ce site est une démonstration publique et gratuite du projet Loi Claire. Il ne fournit aucun service juridique.",
        "Tout son contenu juridique est fictif : fiches, règles, délais, articles, sources et organismes. Il ne doit servir à aucune décision.",
        "Le site peut être modifié ou arrêté à tout moment.",
        "Il est interdit de présenter ces exemples comme du droit réel.",
      ],
      privacy: [
        "Ce site n'a ni compte, ni formulaire de contact, ni paiement. Il ne dépose aucun cookie et n'utilise aucun outil de mesure d'audience ni traceur publicitaire.",
        "Recherche : les mots saisis sont envoyés au site pour afficher les résultats. Loi Claire ne les enregistre pas. Ils apparaissent dans l'adresse de la page, donc dans l'historique de votre navigateur : n'écrivez aucune information personnelle.",
        "Adresse IP : elle est nécessaire pour vous répondre. Le site la garde en mémoire vive, sans l'écrire sur un disque, pour limiter les robots ; elle disparaît au plus tard au redémarrage. L'hébergeur peut en conserver une trace technique selon ses propres règles.",
        "Aucune donnée n'est vendue ni transmise à une intelligence artificielle.",
      ],
    },
  },
};

const nl: DemoMessages = {
  bannerStrong: "Openbare demonstratie: FICTIEVE juridische inhoud.",
  banner: "Fiches, regels, termijnen, bronnen en organisaties zijn verzonnen. Gebruik ze voor geen enkele beslissing. Er is geen dienst geopend.",
  titleSuffix: "Loi Claire (demonstratie)",
  readOnly: "Deze demonstratie kan alleen worden gelezen.",
  listNote: "Alle fiches hieronder zijn FICTIEF. Ze tonen hoe de toekomstige dienst eruitziet, niet het Belgische recht. Schrijf geen persoonlijke gegevens in de zoekbalk.",
  ctaTitle: "Een demonstratie, nog geen dienst",
  ctaText: "Geen account, geen betaling, geen vragen aan een assistent: deze site toont hoe Loi Claire eruit zal zien. De echte dienst opent pas met fiches die door juristen zijn gevalideerd.",
  ctaLibrary: "Fictieve fiches bekijken", ctaLawgan: "Voorbeeld van Lawgan bekijken",
  lawgan: {
    title: "Voorbeeld: zo zal een antwoord eruitzien", label: "Vooraf geschreven voorbeeld — er wordt niets berekend",
    note: "Lawgan is gesloten. Dit gesprek is een vaste tekst, door het team geschreven op basis van een fictieve fiche: op deze site werkt geen artificiële intelligentie en u kunt geen vraag stellen.",
    you: "U", question: "Mijn verhuurder houdt mijn huurwaarborg in sinds het einde van de huur.", ask: "In welk Gewest ligt de woning?", reply: "In Wallonië.",
    answerTitle: "Fictief antwoord, in controleerbare blokken",
    blocks: [
      { title: "De regel", text: "Volgens de fictieve regel D-1 wordt de waarborg terugbetaald binnen 30 demonstratiedagen na het einde van de huur." },
      { title: "De uitzondering", text: "De verhuurder mag volgens de fictieve regel D-1 een deel van de waarborg houden, alleen voor schade die in de plaatsbeschrijving bij vertrek is vastgesteld." },
      { title: "De stap", text: "Stuur eerst een schriftelijke ingebrekestelling naar de verhuurder en ga daarna naar de fictieve vrederechter van demonstratie." },
    ],
    source: "Geciteerde fictieve bron: “Texte officiel FICTIF de démonstration n° 1”, art. D-1.", sheetLink: "De gebruikte fictieve fiche openen",
  },
  linkOff: "geen link: verzonnen bron",
  publisher: "Demonstratie gepubliceerd door", publisherMissing: "Wie deze demonstratie publiceert, is nog niet vermeld.",
  contact: "Voor vragen over het project:", contactMissing: "Er is nog geen contactadres vermeld.",
  contactLead: "Deze site is een demonstratie. U kunt het team contacteren over het project, niet met een juridische vraag.",
  host: "Hosting van deze demonstratie:", hostMissing: "De hostingprovider van deze demonstratie is nog niet vermeld.",
  site: {
    territory: { active: "demonstratie", explain: "Deze keuze is niet actief in de demonstratie. In de echte dienst worden alleen gebieden aangeboden waarvan de inhoud is gecontroleerd en gevalideerd." },
    status: { preview: "Openbare demonstratie — fictieve inhoud." },
    home: {
      eyebrow: "Openbare demonstratie · fictieve inhoud",
      metaDescription: "Openbare demonstratie van Loi Claire: het project met fictieve fiches. Er is geen juridische dienst geopend.",
      lead: "Loi Claire zal iedereen helpen om de eigen situatie, de mogelijkheden en de stappen te begrijpen, met uitleg op basis van officiële bronnen. Ontdek hier hoe het eruitziet, met fictieve voorbeelden.",
      searchLabel: "Probeer de zoekfunctie (fictieve fiches)", searchHint: "U zoekt in zes FICTIEVE fiches. Schrijf geen persoonlijke gegevens.",
      libraryText: "In de echte dienst vermeldt elke fiche haar officiële bronnen, de datum van controle en de geldigheidsperiode, en wordt niets gepubliceerd zonder validatie door een tweede persoon. Hier ziet u dat met verzonnen gegevens.",
      libraryCount: "{n} fictieve fiche(s) te ontdekken in deze taal.", libraryCountZero: "Geen fictieve fiche in deze taal.",
      lawganText: "Lawgan zal alleen antwoorden op basis van gevalideerde fiches, met vermelding van elke bron, en zal u naar een professional verwijzen wanneer de situatie dat vraagt. Lawgan is geen advocaat.",
      lawganStatus: "Gesloten — alleen een vooraf geschreven voorbeeld is zichtbaar.",
      trustTitle: "De regels die de echte dienst zal volgen",
      trust: [
        { title: "Officiële bronnen", text: "Wetteksten en officiële publicaties, met de precieze verwijzing naar het gebruikte artikel." },
        { title: "Validatie door vier ogen", text: "Elke fiche zal vóór publicatie worden nagelezen en gevalideerd door iemand anders dan de auteur." },
        { title: "Zichtbare data", text: "Controledatum, geldigheidsperiode en volgende herziening zullen op elke fiche staan." },
        { title: "Duidelijk gebied", text: "Federaal, Gewest of Gemeenschap: elke fiche zal precies zeggen waar ze geldt." },
      ],
      servicesTitle: "Wat deze demonstratie toont, en wat niet open is",
      available: "Hier te zien", preparing: "Niet open",
      servicesAvailable: ["Voorstelling van het project in het Frans, Nederlands en Engels", "Fictieve fiches zoeken en lezen", "Vast voorbeeld van een antwoord van Lawgan", "Voorstelling van denkbeeldige organisaties"],
      servicesPreparing: ["Echte en gevalideerde juridische fiches", "Lawgan, de juridische assistent met bronnen", "Persoonlijke accounts", "Modeldocumenten, rekenhulpen en gids"],
      exampleNote: "In de echte dienst zal elk blok verwijzen naar een gevalideerde fiche en naar het officiële artikel waarop ze steunt.",
      limits: [
        "Loi Claire is geen advocatenkantoor en vertegenwoordigt u niet.",
        "Deze demonstratie bevat geen echte juridische informatie.",
        "Ze verzamelt geen accounts, geen berichten en geen documenten.",
        "Ze toont geen gebruikers, advocaten of partners: het project kondigt er geen aan.",
      ],
    },
    rights: { lead: "Kies een domein om te zien hoe de fiches geordend zullen zijn. De fiches in deze demonstratie zijn fictief.", count: "{n} fictieve fiche(s)", countZero: "geen voorbeeld", territoryNote: "In België verschillen de regels per Gewest of Gemeenschap. In de echte dienst zal elke fiche haar toepassingsgebied vermelden." },
    library: {
      metaDescription: "Demonstratie: fictieve fiches die tonen hoe de toekomstige bibliotheek van Loi Claire eruitziet.",
      lead: "Zo zullen de fiches eruitzien. Deze zijn verzonnen.",
      verified: "Fictieve controle op", validFrom: "Fictief geldig sinds",
      searchHelp: "Probeer: “mijn verhuurder geeft de huurwaarborg niet terug”, “overuren”, “factuur”. Schrijf geen persoonlijke gegevens.",
      noResults: "Geen fictieve fiche komt overeen met deze zoekopdracht.", instantNone: "Geen fictieve fiche komt overeen met deze woorden.", noResultsFor: "Geen fictieve fiche gaat over “{q}”.",
      notAdvice: "Deze resultaten zijn fictief: ze tonen hoe de zoekfunctie werkt, geen antwoord op uw vraag.",
    },
    entry: {
      status: "Status", statusValue: "FICTIEF — nooit door een jurist gevalideerd", verified: "Fictieve controle op", validity: "Fictieve geldigheid", reviewDue: "Fictieve herziening gepland",
      translation: "Demonstratievertaling.", official: "FICTIEVE bron", secondary: "FICTIEVE bron", inForce: "fictieve datum:",
      limits: "Deze fiche is verzonnen. De regels, termijnen, artikelen en bronnen bestaan niet.",
      disclaimer: "Voor een echte juridische vraag richt u zich tot een advocaat, een notaris of een dienst voor juridische bijstand.",
      demoNote: "FICTIEVE fiche: de regel, de termijnen, de artikelen en de bronnen zijn verzonnen. Geen jurist heeft ze gevalideerd. Gebruik ze voor geen enkele beslissing.",
    },
    lawgan: { status: "Lawgan is gesloten. Lawgan opent pas wanneer er genoeg echte, gevalideerde fiches zijn om betrouwbaar te antwoorden.", cta: "Fictieve fiches bekijken" },
    documents: { cta: "Fictieve fiches bekijken" },
    professionals: {
      status: "Demonstratie", listTitle: "Denkbeeldige organisaties", listLead: "Deze organisaties bestaan niet. Ze tonen hoe echte organisaties worden voorgesteld, zodra twee personen ze hebben gecontroleerd.",
      demoNote: "FICTIEVE organisaties: probeer ze niet te contacteren.", verifiedOn: "Fictieve controle van {date}", noFake: "Er wordt geen echte professional getoond of als partner aangekondigd.",
    },
    about: { stage: "Loi Claire is een project in voorbereiding. Deze site is er een openbare demonstratie van. België wordt het eerste gebied, in het Frans, Nederlands en Engels; er is nog geen enkele echte fiche gevalideerd." },
    method: { lead: "Zo zullen de fiches van de echte dienst worden geschreven en gecontroleerd. De fiches in deze demonstratie zijn fictief: geen jurist heeft ze gevalideerd." },
    legalNotice: { ip: "De getoonde fiches, regels, bronnen en organisaties zijn fictief en gemaakt voor de demonstratie. Ze mogen niet zonder toestemming worden overgenomen en niet als echt worden voorgesteld.", liability: "De juridische inhoud is verzonnen en heeft geen enkele waarde. Ze mag voor geen enkele beslissing worden gebruikt." },
    contact: { text: "Deze site is een demonstratie.", noForm: "Er is bewust geen formulier: deze demonstratie ontvangt geen gegevens." },
    faq: { items: [
      { q: "Kan ik deze fiches gebruiken?", a: "Nee. Alle fiches in deze demonstratie zijn verzonnen. Voor een echte vraag richt u zich tot een advocaat, een notaris of een dienst voor juridische bijstand." },
      { q: "Waarvoor dient deze site?", a: "Om te tonen hoe Loi Claire eruit zal zien: de voorstelling van de fiches, de zoekfunctie, de drie talen en de werkwijze." },
      { q: "Kan ik Lawgan een vraag stellen?", a: "Nee. Lawgan is gesloten en hier werkt geen artificiële intelligentie. U ziet alleen een vooraf geschreven voorbeeld." },
      { q: "Kan ik een account aanmaken?", a: "Nee. In deze demonstratie zijn er geen accounts, geen registratie en geen betalingen." },
      { q: "Hebben juristen deze inhoud gevalideerd?", a: "Nee. Er is nog geen enkele echte fiche gevalideerd. De echte dienst opent pas met fiches die door juristen zijn nagelezen en gevalideerd." },
      { q: "Wat doet u met mijn gegevens?", a: "De site vraagt en bewaart geen gegevens en plaatst geen cookies. Schrijf liever geen persoonlijke gegevens in de zoekbalk." },
    ] },
    footer: { disclaimer: "Demonstratie: fictieve juridische inhoud, zonder enige waarde.", preview: "Openbare demonstratie — geen dienst geopend." },
    errors: { notFound: "Deze pagina bestaat niet of is niet open in de demonstratie.", error: "U kunt het zo meteen opnieuw proberen." },
  },
  ui: {
    legal: {
      draft: "Tekst eigen aan deze demonstratie, niet nagelezen door een jurist.",
      terms: [
        "Deze site is een openbare en gratis demonstratie van het project Loi Claire. Ze levert geen juridische dienst.",
        "Alle juridische inhoud is fictief: fiches, regels, termijnen, artikelen, bronnen en organisaties. Ze mag voor geen enkele beslissing worden gebruikt.",
        "De site kan op elk moment worden gewijzigd of stopgezet.",
        "Het is verboden deze voorbeelden als echt recht voor te stellen.",
      ],
      privacy: [
        "Deze site heeft geen accounts, geen contactformulier en geen betalingen. Ze plaatst geen cookies en gebruikt geen meetinstrumenten of reclametrackers.",
        "Zoeken: de ingetypte woorden worden naar de site gestuurd om de resultaten te tonen. Loi Claire bewaart ze niet. Ze staan in het adres van de pagina, dus in de geschiedenis van uw browser: schrijf geen persoonlijke gegevens.",
        "IP-adres: het is nodig om u te antwoorden. De site houdt het in het werkgeheugen, zonder het op een schijf te schrijven, om robots te beperken; het verdwijnt ten laatste bij de herstart. De hostingprovider kan er volgens zijn eigen regels een technisch spoor van bewaren.",
        "Er worden geen gegevens verkocht of aan artificiële intelligentie doorgegeven.",
      ],
    },
  },
};

const en: DemoMessages = {
  bannerStrong: "Public demonstration: FICTITIOUS legal content.",
  banner: "Guides, rules, deadlines, sources and organisations are invented. Do not rely on them for any decision. No service is open.",
  titleSuffix: "Loi Claire (demonstration)",
  readOnly: "This demonstration is read-only.",
  listNote: "All the guides below are FICTITIOUS. They show what the future service will look like, not Belgian law. Do not enter any personal information in the search.",
  ctaTitle: "A demonstration, not yet a service",
  ctaText: "No account, no payment, no questions to an assistant: this site shows what Loi Claire will look like. The real service will only open with guides validated by legal professionals.",
  ctaLibrary: "See the fictitious guides", ctaLawgan: "See the Lawgan preview",
  lawgan: {
    title: "Preview: what an answer will look like", label: "Example written in advance — nothing is computed",
    note: "Lawgan is closed. This exchange is fixed text, written by the team from a fictitious guide: no artificial intelligence runs on this site and you cannot ask a question.",
    you: "You", question: "My landlord has kept my rental deposit since the lease ended.", ask: "In which Region is the property?", reply: "In Wallonia.",
    answerTitle: "Fictitious answer, in verifiable blocks",
    blocks: [
      { title: "The rule", text: "Under fictitious rule D-1, the deposit is returned within 30 demonstration days after the end of the lease." },
      { title: "The exception", text: "Under fictitious rule D-1, the landlord may keep part of the deposit, only for damage recorded in the exit inventory." },
      { title: "The step to take", text: "First send the landlord a formal written notice, then go to the fictitious demonstration justice of the peace." },
    ],
    source: "Fictitious source cited: “Texte officiel FICTIF de démonstration n° 1”, art. D-1.", sheetLink: "Open the fictitious guide used",
  },
  linkOff: "no link: invented source",
  publisher: "Demonstration published by", publisherMissing: "The person publishing this demonstration is not yet stated.",
  contact: "For any question about the project:", contactMissing: "No contact address is stated yet.",
  contactLead: "This site is a demonstration. You can contact the team about the project, not with a legal question.",
  host: "Hosting of this demonstration:", hostMissing: "The host of this demonstration is not yet stated.",
  site: {
    territory: { active: "demonstration", explain: "This choice is inactive in the demonstration. In the real service, only territories whose content has been checked and validated will be offered." },
    status: { preview: "Public demonstration — fictitious content." },
    home: {
      eyebrow: "Public demonstration · fictitious content",
      metaDescription: "Public demonstration of Loi Claire: the project shown with fictitious guides. No legal service is open.",
      lead: "Loi Claire will help everyone understand their situation, their options and the steps to take, with explanations based on official sources. Discover here what it looks like, with fictitious examples.",
      searchLabel: "Try the search (fictitious guides)", searchHint: "The search covers six FICTITIOUS guides. Do not enter any personal information.",
      libraryText: "In the real service, each guide will state its official sources, its verification date and its period of validity, and nothing will be published without validation by a second person. Here, this is shown with invented data.",
      libraryCount: "{n} fictitious guide(s) to discover in this language.", libraryCountZero: "No fictitious guide in this language.",
      lawganText: "Lawgan will answer only from validated guides, citing each source and referring you to a professional when the situation requires it. It is not a lawyer.",
      lawganStatus: "Closed — only an example written in advance is visible.",
      trustTitle: "The rules the real service will follow",
      trust: [
        { title: "Official sources", text: "Legislation and official publications, with the precise reference of the article used." },
        { title: "Four-eyes validation", text: "Every guide will be reviewed and validated by someone other than its author before publication." },
        { title: "Visible dates", text: "Verification date, period of validity and next review will be shown on every guide." },
        { title: "Explicit territory", text: "Federal, Region or Community: each guide will say exactly where it applies." },
      ],
      servicesTitle: "What this demonstration shows, and what is not open",
      available: "To see here", preparing: "Not open",
      servicesAvailable: ["Presentation of the project in French, Dutch and English", "Searching and reading fictitious guides", "Fixed example of a Lawgan answer", "Presentation of imaginary organisations"],
      servicesPreparing: ["Real, validated legal guides", "Lawgan, the sourced legal assistant", "Personal accounts", "Document templates, calculators and directory"],
      exampleNote: "In the real service, each block will link to a validated guide and to the official article it relies on.",
      limits: [
        "Loi Claire is not a law firm and does not represent you.",
        "This demonstration contains no real legal information.",
        "It collects no accounts, no messages and no documents.",
        "It shows no users, lawyers or partners: the project announces none.",
      ],
    },
    rights: { lead: "Choose a field to see how the guides will be organised. The guides in this demonstration are fictitious.", count: "{n} fictitious guide(s)", countZero: "no example", territoryNote: "In Belgium, rules vary by Region or Community. In the real service, each guide will state where it applies." },
    library: {
      metaDescription: "Demonstration: fictitious guides showing what the future Loi Claire library will look like.",
      lead: "This is how the guides will be presented. These ones are invented.",
      verified: "Fictitious check on", validFrom: "Fictitious validity from",
      searchHelp: "Try: “my landlord will not return my deposit”, “overtime”, “invoice”. Do not enter any personal information.",
      noResults: "No fictitious guide matches this search.", instantNone: "No fictitious guide matches these words.", noResultsFor: "No fictitious guide covers “{q}”.",
      notAdvice: "These results are fictitious: they show how the search works, not an answer to your question.",
    },
    entry: {
      status: "Status", statusValue: "FICTITIOUS — never validated by a legal professional", verified: "Fictitious check on", validity: "Fictitious validity", reviewDue: "Fictitious review due",
      translation: "Demonstration translation.", official: "FICTITIOUS source", secondary: "FICTITIOUS source", inForce: "fictitious date:",
      limits: "This guide is invented. Its rules, deadlines, articles and sources do not exist.",
      disclaimer: "For a real legal question, contact a lawyer, a notary or a legal aid service.",
      demoNote: "FICTITIOUS guide: the rule, deadlines, articles and sources are invented. No legal professional has validated it. Do not rely on it for any decision.",
    },
    lawgan: { status: "Lawgan is closed. It will only open once there are enough real, validated guides to answer reliably.", cta: "Explore the fictitious guides" },
    documents: { cta: "See the fictitious guides" },
    professionals: {
      status: "Demonstration", listTitle: "Imaginary organisations", listLead: "These organisations do not exist. They show how real organisations will be presented once two people have checked them.",
      demoNote: "FICTITIOUS organisations: do not try to contact them.", verifiedOn: "Fictitious check of {date}", noFake: "No real professional is shown or announced as a partner.",
    },
    about: { stage: "Loi Claire is a project in preparation. This site is a public demonstration of it. Belgium will be the first territory covered, in French, Dutch and English; no real guide has been validated yet." },
    method: { lead: "This is how the guides of the real service will be written and checked. The guides in this demonstration are fictitious: no legal professional has validated them." },
    legalNotice: { ip: "The guides, rules, sources and organisations shown are fictitious, created for the demonstration. They may not be reproduced without permission, nor presented as real.", liability: "The legal content is invented and has no value whatsoever. It must not be used for any decision." },
    contact: { text: "This site is a demonstration.", noForm: "There is deliberately no form: this demonstration receives no data." },
    faq: { items: [
      { q: "Can I use these guides?", a: "No. All the guides in this demonstration are invented. For a real question, contact a lawyer, a notary or a legal aid service." },
      { q: "What is this site for?", a: "To show what Loi Claire will look like: how guides are presented, the search, the three languages and the working method." },
      { q: "Can I ask Lawgan a question?", a: "No. Lawgan is closed and no artificial intelligence runs here. You only see an example written in advance." },
      { q: "Can I create an account?", a: "No. There are no accounts, no sign-up and no payments in this demonstration." },
      { q: "Have legal professionals validated this content?", a: "No. No real guide has been validated yet. The real service will only open with guides reviewed and validated by legal professionals." },
      { q: "What do you do with my data?", a: "The site asks for and stores no data, and sets no cookies. Avoid entering personal information in the search." },
    ] },
    footer: { disclaimer: "Demonstration: fictitious legal content, of no value whatsoever.", preview: "Public demonstration — no service open." },
    errors: { notFound: "This page does not exist or is not open in the demonstration.", error: "You can try again in a moment." },
  },
  ui: {
    legal: {
      draft: "Text specific to this demonstration, not reviewed by a legal professional.",
      terms: [
        "This site is a free public demonstration of the Loi Claire project. It provides no legal service.",
        "All its legal content is fictitious: guides, rules, deadlines, articles, sources and organisations. It must not be used for any decision.",
        "The site may be changed or stopped at any time.",
        "Presenting these examples as real law is forbidden.",
      ],
      privacy: [
        "This site has no accounts, no contact form and no payments. It sets no cookies and uses no audience measurement or advertising trackers.",
        "Search: the words you type are sent to the site to display the results. Loi Claire does not store them. They appear in the page address, and therefore in your browser history: do not enter any personal information.",
        "IP address: it is needed to answer you. The site keeps it in working memory, without writing it to disk, to limit bots; it disappears at the latest when the site restarts. The host may keep a technical trace of it under its own rules.",
        "No data is sold or passed on to any artificial intelligence.",
      ],
    },
  },
};

export const DEMO: Record<Locale, DemoMessages> = { fr, nl, en };

/** Remplace en profondeur ; un tableau est remplacé en entier. */
export function overlay<T>(base: T, over: unknown): T {
  if (over === undefined) return base;
  if (typeof base !== "object" || base === null || Array.isArray(base)) return over as T;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(over as object)) out[k] = overlay((base as Record<string, unknown>)[k], v);
  return out as T;
}
