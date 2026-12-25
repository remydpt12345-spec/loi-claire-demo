import type { Lang } from "./analyze.ts";

/**
 * Lexique de la recherche : liens entre les mots de tous les jours et les mots des fiches. Ce sont des équivalences
 * de LANGAGE (« proprio » ≈ « propriétaire »), jamais des règles de droit : le lexique ne décide d'aucune solution.
 *
 * - `expand` : mot ou expression (normalisé, sans accents) → mots ajoutés à la recherche, avec un poids réduit.
 * - `domains` : indices de domaine, pour proposer une catégorie quand aucune fiche ne correspond.
 *
 * Il est versionné avec le code (relu comme du code) ; il pourra être déplacé en base pour l'équipe éditoriale.
 */
export interface Lexicon { expand: Record<string, string[]>; domains: Record<string, string[]> }

const fr: Lexicon = {
  expand: {
    // Logement
    "proprio": ["proprietaire", "bailleur"], "bailleur": ["proprietaire"], "proprietaire": ["bailleur"], "logeur": ["proprietaire", "bailleur"],
    "caution": ["garantie locative", "garantie"], "depot": ["garantie locative"], "garantie locative": ["caution"],
    "rendre": ["restitution", "rembourser"], "rend": ["restitution", "rembourser"], "rembourse": ["remboursement", "restitution"], "restituer": ["restitution"],
    "loyer": ["location", "bail"], "louer": ["location", "bail", "locataire"], "locataire": ["bail", "location"], "appart": ["appartement", "logement"],
    "kot": ["logement", "location", "etudiant"], "studio": ["logement", "location"], "maison": ["logement"],
    "demenager": ["quitter", "preavis", "renon"], "partir": ["quitter", "preavis"], "renon": ["preavis", "quitter"], "resilier": ["preavis", "resiliation"],
    "fin du bail": ["preavis", "quitter"], "humidite": ["reparations", "logement"], "moisissure": ["reparations", "logement"], "travaux": ["reparations"],
    "voisin": ["voisinage"], "voisins": ["voisinage"], "bruit": ["nuisances", "tapage"], "bruyant": ["nuisances", "bruit"], "tapage": ["nuisances", "bruit"],
    "aboie": ["nuisances"], "fete": ["tapage", "bruit"], "musique": ["bruit", "tapage"],
    // Travail
    "patron": ["employeur"], "boss": ["employeur"], "chef": ["employeur", "superieur"], "employeur": ["patron"], "boite": ["employeur", "entreprise"],
    "boulot": ["travail"], "taf": ["travail"], "job": ["travail"], "emploi": ["travail"], "bosser": ["travail"], "bosse": ["travail"],
    "vire": ["licencie", "licenciement"], "virer": ["licencie", "licenciement"], "renvoye": ["licencie", "licenciement"], "vire du travail": ["licenciement"],
    "licencie": ["licenciement"], "faute grave": ["motif grave"], "motif grave": ["faute grave"], "demissionner": ["demission", "preavis"],
    "heures sup": ["heures supplementaires", "salaire"], "heures supplementaires": ["salaire", "remuneration"], "paye": ["salaire", "remuneration"],
    "salaire": ["remuneration"], "pas paye": ["salaire impaye", "salaire"], "harcele": ["harcelement"], "harceler": ["harcelement"], "pression": ["harcelement"],
    "malade": ["maladie", "incapacite"], "chomage": ["onem", "allocations"],
    // Consommation
    "defectueux": ["defaut", "panne", "garantie"], "casse": ["panne", "defaut", "garantie"], "marche plus": ["panne", "garantie"], "fonctionne plus": ["panne", "garantie"],
    "en panne": ["panne", "garantie"], "abime": ["defaut", "garantie"], "arnaque": ["escroquerie", "fraude"], "arnaquer": ["escroquerie", "fraude"],
    "escroc": ["escroquerie", "fraude"], "colis": ["achat", "commande", "retour"], "commande": ["achat"], "webshop": ["achat en ligne", "internet"],
    "internet": ["en ligne"], "en ligne": ["internet"], "rembourser": ["remboursement"], "remboursement": ["rembourser"], "renvoyer": ["retour", "retractation"],
    "regrette": ["retractation"], "regretter": ["retractation"], "annuler": ["retractation", "annulation"],
    "facture": ["factures", "litige", "contester"], "contester": ["contestation", "litige", "reclamation"], "contestation": ["contester", "litige"],
    "reclamation": ["plainte", "litige"], "magasin": ["vendeur"], "vendeur": ["magasin"],
    // Dettes et argent
    "dette": ["dettes"], "dettes": ["surendettement", "creancier"], "huissier": ["dettes", "saisie"], "fric": ["argent"], "thune": ["argent"],
    "pognon": ["argent"], "sous": ["argent"], "doit": ["creance", "dette"], "doit de l argent": ["creance", "rembourser"], "impaye": ["dettes", "factures impayees"],
    "impayes": ["dettes", "factures impayees"], "credit": ["dettes", "pret"], "pret": ["credit"], "fauche": ["pas d argent", "revenus"],
    // Famille et succession
    "divorce": ["divorcer", "separation"], "divorcer": ["divorce"], "separe": ["separation", "divorce"], "separer": ["separation", "divorce"], "ex": ["separation", "divorce"],
    "mari": ["epoux", "conjoint"], "femme": ["epouse", "conjoint"], "pension alimentaire": ["contribution alimentaire"], "garde": ["garde des enfants", "hebergement"],
    "mort": ["deces"], "decede": ["deces"], "decedee": ["deces"], "meurt": ["deces"], "heritage": ["succession", "heritier"], "heriter": ["succession", "heritier"],
    "desheriter": ["reserve hereditaire", "testament"], "testament": ["succession", "leguer"],
    // Police, justice, route
    "flic": ["police"], "flics": ["police"], "keufs": ["police"], "commissariat": ["police"], "convocation": ["audition", "convoque"], "convoque": ["audition", "convocation"],
    "interroge": ["audition", "interrogatoire"], "porter plainte": ["plainte", "victime"], "agresse": ["agression", "victime"], "vole": ["vol", "victime"],
    "frappe": ["coups", "agression", "victime"], "pv": ["amende", "proces verbal"], "prune": ["amende"], "contravention": ["amende"], "radar": ["amende", "vitesse"],
    "flashe": ["amende", "radar", "vitesse"], "flash": ["amende", "radar"], "exces de vitesse": ["amende", "vitesse"], "stationnement": ["amende", "parking"],
    "sac": ["sanction administrative communale"], "amende commune": ["sanction administrative communale"],
    "avocat gratuit": ["aide juridique", "pro deo"], "pro deo": ["aide juridique", "avocat gratuit"], "pas les moyens": ["aide juridique", "revenus"],
    "pas d argent": ["aide juridique", "revenus"], "tribunal": ["juge", "justice de paix"], "juge": ["tribunal"], "proces": ["tribunal", "justice"],
    // Démarches, assurances, immobilier
    "assurance": ["assureur", "sinistre"], "assureur": ["assurance"], "sinistre": ["assurance", "degats"], "degat des eaux": ["sinistre", "assurance"],
    "acheter une maison": ["achat immobilier", "compromis"], "compromis": ["achat immobilier", "notaire"], "notaire": ["acte", "succession"],
    "commune": ["administration communale"], "demenagement": ["changement d adresse", "quitter"], "recours": ["contester", "contestation"],
  },
  domains: {
    logement: ["proprietaire", "bailleur", "locataire", "loyer", "bail", "logement", "appartement", "garantie locative", "caution", "voisin", "voisinage", "kot", "renon"],
    travail: ["employeur", "patron", "travail", "salaire", "licenciement", "licencie", "heures supplementaires", "collegue", "contrat de travail", "demission", "harcelement"],
    consommation: ["achat", "produit", "magasin", "vendeur", "garantie", "panne", "defaut", "commande", "colis", "facture", "arnaque", "entreprise", "remboursement"],
    dettes: ["dettes", "dette", "huissier", "creancier", "credit", "factures impayees", "surendettement"],
    famille: ["divorce", "separation", "enfants", "mariage", "epoux", "pension alimentaire", "garde"],
    succession: ["deces", "succession", "heritage", "testament", "heritier"],
    justice: ["police", "plainte", "victime", "avocat", "tribunal", "juge", "audition"],
    circulation: ["amende", "radar", "vitesse", "voiture", "permis", "stationnement"],
    administration: ["commune", "administration", "sanction administrative", "recours"],
  },
};

const nl: Lexicon = {
  expand: {
    "huisbaas": ["verhuurder", "eigenaar"], "eigenaar": ["verhuurder"], "verhuurder": ["eigenaar"], "borg": ["huurwaarborg", "waarborg"],
    "waarborg": ["huurwaarborg"], "huurwaarborg": ["borg"], "terugbetalen": ["terugbetaling", "teruggeven"], "teruggeven": ["terugbetaling"],
    "terugbetaald": ["terugbetaling"], "huur": ["huurovereenkomst", "huurder"], "huurder": ["huur"], "kot": ["huur", "student"], "verhuizen": ["opzeg", "vertrekken"],
    "opzeggen": ["opzeg", "opzegging"], "buur": ["buren", "burenhinder"], "buren": ["burenhinder"], "lawaai": ["burenhinder", "geluid"], "herrie": ["burenhinder", "lawaai"],
    "baas": ["werkgever"], "chef": ["werkgever"], "werkgever": ["baas"], "job": ["werk"], "buitengezet": ["ontslagen", "ontslag"], "ontslagen": ["ontslag"],
    "ontslag": ["ontslagen"], "dringende reden": ["ontslag"], "overuren": ["loon", "overwerk"], "loon": ["salaris"], "niet betaald": ["loon"], "gepest": ["pesterijen"],
    "pesten": ["pesterijen"], "kapot": ["defect", "garantie"], "defect": ["garantie", "kapot"], "stuk": ["defect", "garantie"], "werkt niet meer": ["defect", "garantie"],
    "opgelicht": ["oplichting", "fraude"], "oplichter": ["oplichting"], "pakje": ["terugsturen", "aankoop"], "pakket": ["terugsturen", "aankoop"],
    "online": ["internet"], "webshop": ["online aankoop", "internet"], "spijt": ["herroeping", "terugsturen"], "factuur": ["facturen", "geschil", "betwisten"],
    "betwisten": ["geschil", "klacht"], "schuld": ["schulden"], "schulden": ["schuldoverlast", "schuldeiser"], "deurwaarder": ["schulden", "beslag"],
    "centen": ["geld"], "poen": ["geld"], "scheiden": ["echtscheiding"], "scheiding": ["echtscheiding"], "erfenis": ["nalatenschap", "erfgenaam"],
    "overleden": ["overlijden"], "dood": ["overlijden"], "onterven": ["voorbehouden erfdeel", "testament"], "flik": ["politie"], "flikken": ["politie"],
    "verhoor": ["politie", "oproeping"], "opgeroepen": ["verhoor", "oproeping"], "klacht indienen": ["klacht", "slachtoffer"], "geflitst": ["boete", "snelheid"],
    "flitspaal": ["boete", "snelheid"], "pv": ["boete", "proces verbaal"], "bekeuring": ["boete"], "gas boete": ["gemeentelijke administratieve sanctie"],
    "gratis advocaat": ["juridische bijstand", "pro deo"], "pro deo": ["juridische bijstand"], "rechtbank": ["rechter", "vrederechter"], "verzekering": ["verzekeraar", "schadegeval"],
  },
  domains: {
    logement: ["verhuurder", "huurder", "huur", "huurwaarborg", "woning", "burenhinder", "buren"],
    travail: ["werkgever", "werk", "loon", "ontslag", "overuren", "pesterijen"],
    consommation: ["aankoop", "product", "garantie", "defect", "winkel", "verkoper", "factuur", "oplichting"],
    dettes: ["schulden", "deurwaarder", "schuldeiser", "krediet"],
    famille: ["echtscheiding", "scheiding", "kinderen", "huwelijk"],
    succession: ["overlijden", "nalatenschap", "erfenis", "testament"],
    justice: ["politie", "klacht", "slachtoffer", "advocaat", "rechtbank", "verhoor"],
    circulation: ["boete", "snelheid", "auto", "rijbewijs", "parkeren"],
    administration: ["gemeente", "administratieve sanctie"],
  },
};

const en: Lexicon = {
  expand: {
    "landlady": ["landlord"], "owner": ["landlord"], "landlord": ["owner"], "deposit": ["rental deposit", "guarantee"], "rent": ["lease", "tenant"],
    "flat": ["apartment", "housing"], "tenant": ["lease", "rent"], "give back": ["return", "refund"], "won t return": ["return", "refund"], "move out": ["notice", "leave"],
    "neighbor": ["neighbour"], "neighbour": ["neighbours", "nuisance"], "noisy": ["noise", "nuisance"], "loud": ["noise", "nuisance"],
    "boss": ["employer"], "manager": ["employer"], "fired": ["dismissed", "dismissal"], "sacked": ["dismissed", "dismissal"], "laid off": ["dismissed", "dismissal"],
    "dismissed": ["dismissal"], "overtime": ["pay", "wage", "salary"], "wages": ["pay", "salary"], "unpaid": ["pay", "debts"], "bullied": ["harassment"],
    "bullying": ["harassment"], "broken": ["fault", "guarantee", "defective"], "faulty": ["defective", "guarantee"], "defective": ["guarantee", "fault"],
    "stopped working": ["defective", "guarantee"], "scam": ["fraud"], "scammed": ["scam", "fraud"], "parcel": ["purchase", "returns"], "package": ["purchase", "returns"],
    "online": ["internet"], "refund": ["reimbursement"], "regret": ["withdrawal", "cancel"], "bill": ["invoice", "dispute"], "invoice": ["dispute", "contest"],
    "contest": ["dispute", "challenge"], "debt": ["debts"], "bailiff": ["debts", "seizure"], "broke": ["debt", "money"], "divorce": ["separation"],
    "split up": ["separation", "divorce"], "died": ["death"], "dead": ["death"], "passed away": ["death"], "inheritance": ["estate", "succession"],
    "inherit": ["inheritance", "estate"], "disinherit": ["reserved portion", "will"], "cops": ["police"], "cop": ["police"], "summoned": ["interview", "police"],
    "questioned": ["interview", "police"], "report a crime": ["complaint", "victim"], "ticket": ["fine"], "speeding": ["speed", "fine"], "speed camera": ["fine", "speed"],
    "parking": ["fine"], "free lawyer": ["legal aid"], "can t afford": ["legal aid", "income"], "court": ["judge", "justice of the peace"], "insurance": ["insurer", "claim"],
  },
  domains: {
    logement: ["landlord", "tenant", "rent", "deposit", "housing", "apartment", "neighbour", "neighbor"],
    travail: ["employer", "work", "job", "dismissal", "wage", "salary", "overtime", "harassment"],
    consommation: ["purchase", "product", "guarantee", "defective", "shop", "seller", "invoice", "scam", "company"],
    dettes: ["debt", "debts", "bailiff", "creditor", "loan"],
    famille: ["divorce", "separation", "children", "marriage"],
    succession: ["death", "inheritance", "estate", "will"],
    justice: ["police", "complaint", "victim", "lawyer", "court", "interview"],
    circulation: ["fine", "speed", "car", "licence", "parking"],
    administration: ["municipality", "administrative sanction"],
  },
};

export const LEXICONS: Record<Lang, Lexicon> = { fr, nl, en };
