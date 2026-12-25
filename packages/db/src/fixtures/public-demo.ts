import type { Sql } from "../client.ts";
import { activateDemoCountry, createDemoPeople } from "./demo.ts";
import { FICHES, LAWGAN_DEMO, loadLawganDemoFixture, type DemoFiche, type DemoText } from "./lawgan-demo.ts";

/**
 * Corpus de la DÉMONSTRATION PUBLIQUE (base `*_demo` seulement) : six fiches FICTIVES, chacune complète en français,
 * néerlandais et anglais. Règles, délais, numéros d'article et sources sont inventés et le disent dans chaque phrase
 * qui énonce une règle. Rien ici n'est du droit belge. Le préfixe du titre est écrit dans la langue de la fiche.
 */
type Lang = "fr" | "nl" | "en";
const PREFIX: Record<Lang, string> = { fr: "[FICTIF]", nl: "[FICTIEF]", en: "[FICTITIOUS]" };

/** Traductions absentes du corpus de test (qui en a besoin incomplet pour éprouver le repli de langue). */
const EXTRA: Record<string, Partial<Record<Lang, DemoText>>> = {
  [LAWGAN_DEMO.rentBru]: {
    fr: {
      title: "[FICTIF] Garantie locative non restituée à Bruxelles (démonstration)",
      summary: "Fiche fictive de démonstration : la règle fictive B-7 sur la restitution de la garantie locative à Bruxelles.",
      legal_issue: "Le bailleur peut-il garder la garantie locative après la fin du bail à Bruxelles ?",
      rights: "Selon la règle fictive B-7, le locataire a droit à la restitution de la garantie, sauf dégâts constatés.",
      keywords: ["garantie locative", "caution", "fin de bail", "propriétaire", "bailleur"],
      sections: {
        rule: "Selon la règle fictive B-7, la garantie est restituée dans les 45 jours de démonstration suivant la fin du bail.",
        deadlines: "Le délai fictif de restitution est de 45 jours de démonstration après la fin du bail.",
        procedure: "Envoyer une mise en demeure écrite au bailleur, puis saisir le juge de paix fictif de démonstration.",
      },
    },
    nl: {
      title: "[FICTIEF] Huurwaarborg niet terugbetaald in Brussel (demonstratie)",
      summary: "Fictieve demonstratiefiche: de fictieve regel B-7 over de terugbetaling van de huurwaarborg in Brussel.",
      legal_issue: "Mag de verhuurder de huurwaarborg houden na het einde van de huur in Brussel?",
      rights: "Volgens de fictieve regel B-7 heeft de huurder recht op terugbetaling van de waarborg, behalve bij vastgestelde schade.",
      keywords: ["huurwaarborg", "waarborg", "einde huur", "verhuurder"],
      sections: {
        rule: "Volgens de fictieve regel B-7 wordt de waarborg terugbetaald binnen 45 demonstratiedagen na het einde van de huur.",
        deadlines: "De fictieve termijn voor terugbetaling is 45 demonstratiedagen na het einde van de huur.",
        procedure: "Stuur een schriftelijke ingebrekestelling naar de verhuurder en ga daarna naar de fictieve vrederechter van demonstratie.",
      },
    },
    en: {
      title: "[FICTITIOUS] Rental deposit not returned in Brussels (demonstration)",
      summary: "Fictitious demonstration guide: fictitious rule B-7 on returning the rental deposit in Brussels.",
      legal_issue: "Can the landlord keep the rental deposit after the lease ends in Brussels?",
      rights: "Under fictitious rule B-7, the tenant is entitled to the deposit back, except for recorded damage.",
      keywords: ["rental deposit", "deposit", "end of lease", "landlord"],
      sections: {
        rule: "Under fictitious rule B-7, the deposit is returned within 45 demonstration days after the end of the lease.",
        deadlines: "The fictitious time limit for returning the deposit is 45 demonstration days after the end of the lease.",
        procedure: "Send the landlord a formal written notice, then go to the fictitious demonstration justice of the peace.",
      },
    },
  },
  [LAWGAN_DEMO.overtime]: {
    nl: {
      title: "[FICTIEF] Onbetaalde overuren (demonstratie)",
      summary: "Fictieve demonstratiefiche over de fictieve regel T-3 over overuren.",
      legal_issue: "Moet mijn werkgever mijn overuren betalen?",
      rights: "Volgens de fictieve regel T-3 heeft de werknemer recht op een vergoeding voor elk overuur dat op vraag van de werkgever is gepresteerd.",
      keywords: ["overuren", "overloon", "werkgever", "loon"],
      sections: {
        rule: "Volgens de fictieve regel T-3 wordt elk overuur vergoed met een fictief demonstratie-overloon.",
        conditions: "De fictieve regel T-3 geldt voor uren die op vraag van de werkgever zijn gepresteerd, boven het uurrooster in het contract.",
        procedure: "Noteer de gepresteerde uren en vraag de werkgever daarna schriftelijk om betaling. De fictieve demonstratievakbond kan helpen.",
        deadlines: "De fictieve vraag moet worden ingediend binnen een demonstratietermijn van één jaar.",
        documents_needed: "Het arbeidscontract, de loonfiches en een overzicht van de gepresteerde uren.",
      },
    },
    en: {
      title: "[FICTITIOUS] Unpaid overtime (demonstration)",
      summary: "Fictitious demonstration guide on fictitious rule T-3 about overtime.",
      legal_issue: "Does my employer have to pay my overtime?",
      rights: "Under fictitious rule T-3, the worker is entitled to compensation for each hour of overtime worked at the employer's request.",
      keywords: ["overtime", "extra hours", "employer", "wages", "salary"],
      sections: {
        rule: "Under fictitious rule T-3, each hour of overtime is compensated by a fictitious demonstration bonus.",
        conditions: "Fictitious rule T-3 covers hours worked at the employer's request, beyond the schedule in the contract.",
        procedure: "Write down the hours worked, then ask the employer for payment in writing. The fictitious demonstration trade union can help.",
        deadlines: "The fictitious request must be made within a demonstration time limit of one year.",
        documents_needed: "The employment contract, the payslips and a record of the hours worked.",
      },
    },
  },
  [LAWGAN_DEMO.product]: {
    nl: {
      title: "[FICTIEF] Defect product na aankoop (demonstratie)",
      summary: "Fictieve demonstratiefiche over de fictieve regel C-2 over defecte producten.",
      legal_issue: "Wat kan ik doen als een gekocht product stukgaat?",
      rights: "Volgens de fictieve regel C-2 kan de koper herstelling of vervanging van het defecte goed vragen.",
      keywords: ["defect product", "stuk", "garantie", "verkoper", "aankoop", "terugbetaling"],
      sections: {
        rule: "Volgens de fictieve regel C-2 herstelt of vervangt de verkoper het defecte goed tijdens de fictieve demonstratiegarantie.",
        exceptions: "De fictieve regel C-2 dekt geen schade door verkeerd gebruik.",
        procedure: "Neem schriftelijk contact op met de verkoper, met het aankoopbewijs, en beschrijf het gebrek.",
        deadlines: "De fictieve demonstratiegarantie duurt twee demonstratiejaren.",
      },
    },
  },
};

const NEW: DemoFiche[] = [
  {
    slug: "demo-publique-facture-contestee", category: "dettes", jurisdiction: "BE-FED", validFrom: "2024-01-01",
    source: { title: "Texte officiel FICTIF de démonstration n° 8 (dettes)", pinpoint: "art. F-4", section: "rule",
      excerpt: "Disposition fictive F-4 : une facture contestée par écrit est suspendue pendant 20 jours de démonstration.",
      supporting: "Une facture contestée par écrit est suspendue pendant 20 jours de démonstration." },
    texts: {
      fr: {
        title: "[FICTIF] Contester une facture que l'on estime fausse (démonstration)",
        summary: "Fiche fictive de démonstration sur la règle fictive F-4 relative aux factures contestées.",
        legal_issue: "Que faire quand on reçoit une facture que l'on estime fausse ?",
        rights: "Selon la règle fictive F-4, la personne qui conteste par écrit peut demander le détail de la facture.",
        keywords: ["facture", "contester", "rappel", "dette", "impayé"],
        sections: {
          situation: "Une facture arrive avec un montant que vous ne reconnaissez pas.",
          rule: "Selon la règle fictive F-4, une facture contestée par écrit est suspendue pendant 20 jours de démonstration.",
          exceptions: "La règle fictive F-4 ne s'applique pas à une facture déjà payée.",
          procedure: "Écrire au créancier fictif en expliquant le désaccord, et garder une copie de la lettre.",
          deadlines: "Le délai fictif pour contester est de 20 jours de démonstration.",
          documents_needed: "La facture, le contrat et la copie de la lettre envoyée.",
        },
      },
      nl: {
        title: "[FICTIEF] Een factuur betwisten die u fout vindt (demonstratie)",
        summary: "Fictieve demonstratiefiche over de fictieve regel F-4 over betwiste facturen.",
        legal_issue: "Wat kunt u doen als u een factuur krijgt die u fout vindt?",
        rights: "Volgens de fictieve regel F-4 kan wie schriftelijk betwist, de details van de factuur vragen.",
        keywords: ["factuur", "betwisten", "aanmaning", "schuld", "onbetaald"],
        sections: {
          situation: "U krijgt een factuur met een bedrag dat u niet herkent.",
          rule: "Volgens de fictieve regel F-4 wordt een schriftelijk betwiste factuur gedurende 20 demonstratiedagen opgeschort.",
          exceptions: "De fictieve regel F-4 geldt niet voor een factuur die al betaald is.",
          procedure: "Schrijf naar de fictieve schuldeiser, leg uit waarom u niet akkoord gaat en bewaar een kopie van de brief.",
          deadlines: "De fictieve termijn om te betwisten is 20 demonstratiedagen.",
          documents_needed: "De factuur, het contract en de kopie van de verstuurde brief.",
        },
      },
      en: {
        title: "[FICTITIOUS] Disputing an invoice you believe is wrong (demonstration)",
        summary: "Fictitious demonstration guide on fictitious rule F-4 about disputed invoices.",
        legal_issue: "What can you do when you receive an invoice you believe is wrong?",
        rights: "Under fictitious rule F-4, a person who disputes in writing may ask for the details of the invoice.",
        keywords: ["invoice", "bill", "dispute", "reminder", "debt", "unpaid"],
        sections: {
          situation: "You receive an invoice for an amount you do not recognise.",
          rule: "Under fictitious rule F-4, an invoice disputed in writing is suspended for 20 demonstration days.",
          exceptions: "Fictitious rule F-4 does not apply to an invoice that has already been paid.",
          procedure: "Write to the fictitious creditor explaining why you disagree, and keep a copy of the letter.",
          deadlines: "The fictitious time limit for disputing is 20 demonstration days.",
          documents_needed: "The invoice, the contract and the copy of the letter you sent.",
        },
      },
    },
  },
  {
    slug: "demo-publique-reponse-administration", category: "administration", jurisdiction: "BE-FED", validFrom: "2024-01-01",
    source: { title: "Texte officiel FICTIF de démonstration n° 9 (administration)", pinpoint: "art. G-1", section: "rule",
      excerpt: "Disposition fictive G-1 : l'administration fictive accuse réception d'une demande dans les 10 jours de démonstration.",
      supporting: "L'administration fictive accuse réception d'une demande dans les 10 jours de démonstration." },
    texts: {
      fr: {
        title: "[FICTIF] Une administration ne répond pas à une demande (démonstration)",
        summary: "Fiche fictive de démonstration sur la règle fictive G-1 relative aux demandes restées sans réponse.",
        legal_issue: "Que faire quand une administration ne répond pas ?",
        rights: "Selon la règle fictive G-1, la personne peut demander où en est son dossier.",
        keywords: ["administration", "sans réponse", "dossier", "demande", "commune"],
        sections: {
          situation: "Vous avez introduit une demande et vous n'avez reçu aucune réponse.",
          rule: "Selon la règle fictive G-1, l'administration fictive accuse réception d'une demande dans les 10 jours de démonstration.",
          procedure: "Envoyer un rappel écrit avec la date de la première demande, puis contacter le médiateur fictif de démonstration.",
          deadlines: "Le délai fictif pour l'accusé de réception est de 10 jours de démonstration.",
          competent_bodies: "Le médiateur fictif de démonstration.",
        },
      },
      nl: {
        title: "[FICTIEF] Een overheidsdienst antwoordt niet op een aanvraag (demonstratie)",
        summary: "Fictieve demonstratiefiche over de fictieve regel G-1 over aanvragen zonder antwoord.",
        legal_issue: "Wat kunt u doen als een overheidsdienst niet antwoordt?",
        rights: "Volgens de fictieve regel G-1 kan de persoon vragen hoever het dossier staat.",
        keywords: ["overheid", "administratie", "geen antwoord", "dossier", "aanvraag", "gemeente"],
        sections: {
          situation: "U hebt een aanvraag ingediend en u hebt geen antwoord gekregen.",
          rule: "Volgens de fictieve regel G-1 bevestigt de fictieve overheidsdienst de ontvangst van een aanvraag binnen 10 demonstratiedagen.",
          procedure: "Stuur een schriftelijke herinnering met de datum van de eerste aanvraag en neem daarna contact op met de fictieve ombudsman van demonstratie.",
          deadlines: "De fictieve termijn voor de ontvangstbevestiging is 10 demonstratiedagen.",
          competent_bodies: "De fictieve ombudsman van demonstratie.",
        },
      },
      en: {
        title: "[FICTITIOUS] A public office does not answer a request (demonstration)",
        summary: "Fictitious demonstration guide on fictitious rule G-1 about requests left unanswered.",
        legal_issue: "What can you do when a public office does not answer?",
        rights: "Under fictitious rule G-1, the person may ask about the progress of their file.",
        keywords: ["public office", "administration", "no answer", "file", "request", "municipality"],
        sections: {
          situation: "You submitted a request and received no answer.",
          rule: "Under fictitious rule G-1, the fictitious public office acknowledges a request within 10 demonstration days.",
          procedure: "Send a written reminder with the date of the first request, then contact the fictitious demonstration ombudsman.",
          deadlines: "The fictitious time limit for the acknowledgement is 10 demonstration days.",
          competent_bodies: "The fictitious demonstration ombudsman.",
        },
      },
    },
  },
];

export const PUBLIC_DEMO_FICHES: DemoFiche[] = [
  ...[LAWGAN_DEMO.rentWal, LAWGAN_DEMO.rentBru, LAWGAN_DEMO.overtime, LAWGAN_DEMO.product].map((slug) => {
    const f = FICHES.find((x) => x.slug === slug)!;
    const texts = Object.fromEntries((["fr", "nl", "en"] as const).map((l) => {
      const t = EXTRA[slug]?.[l] ?? f.texts[l]!;
      return [l, { ...t, title: t.title.replace(/^\[[^\]]+\]/, PREFIX[l]) }];
    }));
    return { ...f, texts };
  }),
  ...NEW,
];

export async function loadPublicDemoCorpus(sql: Sql): Promise<number> {
  const [be] = await sql<{ id: string }[]>`select id from content.countries where iso2 = 'BE'`;
  await sql.begin((tx) => createDemoPeople(tx, be!.id));
  await loadLawganDemoFixture(sql, PUBLIC_DEMO_FICHES);
  await sql.begin((tx) => activateDemoCountry(tx, be!.id));
  return PUBLIC_DEMO_FICHES.length;
}
