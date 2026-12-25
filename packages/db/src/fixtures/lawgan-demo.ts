import type { Sql } from "../client.ts";
import type { Tx } from "../actor.ts";
import { DEMO, runCircuit } from "./demo.ts";

/**
 * Corpus de DÉMONSTRATION de Lawgan (lot 6) — POUR LES BASES DE TEST, E2E ET DE DÉMONSTRATION UNIQUEMENT
 * (`*_test`, `*_e2e`, `*_demo`). Tout est FICTIF et le dit : titres préfixés « [FICTIF] », règles « de démonstration »,
 * délais et montants inventés pour éprouver la mécanique (citations, juridictions, versions, langues), sources fictives
 * en example.test. Rien ici n'est du droit belge. Les fiches passent par le VRAI circuit éditorial (aucun contournement).
 *
 * Cas couverts :
 *  - garantie locative : même sujet, deux juridictions (Wallonie : délai fictif de 30 jours ; Bruxelles : 45 jours) ;
 *  - heures supplémentaires : français seulement (repli de langue pour une question en néerlandais ou en anglais) ;
 *  - produit défectueux : français et anglais ;
 *  - une version périmée (validité terminée) qui ne doit jamais servir ;
 *  - deux fiches volontairement CONTRADICTOIRES (préavis fictif de 15 ou 30 jours) : Lawgan doit le signaler.
 */
export const LAWGAN_DEMO = {
  rentWal: "demo-lawgan-garantie-locative-wallonie",
  rentBru: "demo-lawgan-garantie-locative-bruxelles",
  overtime: "demo-lawgan-heures-supplementaires",
  product: "demo-lawgan-produit-defectueux",
  expired: "demo-lawgan-regle-perimee",
  noticeA: "demo-lawgan-preavis-version-a",
  noticeB: "demo-lawgan-preavis-version-b",
};

type Lang = "fr" | "nl" | "en";
export interface DemoText {
  title: string; summary: string; legal_issue: string; rights: string;
  sections: Partial<Record<"situation" | "rule" | "conditions" | "exceptions" | "procedure" | "deadlines" | "documents_needed" | "competent_bodies", string>>;
  keywords: string[];
}
export interface DemoFiche {
  slug: string; category: string; jurisdiction: string; validFrom: string; validTo?: string;
  source: { title: string; excerpt: string; pinpoint: string; supporting: string; section: string };
  texts: Partial<Record<Lang, DemoText>>;
}

const F = "[FICTIF]";
export const FICHES: DemoFiche[] = [
  {
    slug: LAWGAN_DEMO.rentWal, category: "logement", jurisdiction: "BE-WAL-REG", validFrom: "2024-01-01",
    source: { title: "Texte officiel FICTIF de démonstration n° 1 (logement, Wallonie)", pinpoint: "art. D-1", section: "rule",
      excerpt: "Disposition fictive D-1 : la garantie est restituée dans les 30 jours de démonstration suivant la fin du bail.",
      supporting: "La garantie est restituée dans les 30 jours de démonstration suivant la fin du bail." },
    texts: {
      fr: {
        title: `${F} Garantie locative non restituée en Wallonie (démonstration)`,
        summary: "Fiche fictive de démonstration : explique ce que prévoit la règle fictive D-1 sur la restitution de la garantie locative.",
        legal_issue: "Le bailleur peut-il garder la garantie locative après la fin du bail ?",
        rights: "Le locataire a droit, selon la règle fictive D-1, à la restitution de la garantie, sauf dégâts constatés. Le bailleur doit justifier toute retenue.",
        keywords: ["garantie locative", "caution", "fin de bail", "propriétaire", "bailleur", "dépôt"],
        sections: {
          situation: "Le bail est terminé et le bailleur ne rend pas la garantie locative.",
          rule: "Selon la règle fictive D-1, la garantie est restituée dans les 30 jours de démonstration suivant la fin du bail.",
          conditions: "La règle fictive D-1 s'applique si le logement est rendu et si l'état des lieux de sortie a été fait.",
          exceptions: "Le bailleur peut retenir une partie de la garantie, selon la règle fictive D-1, seulement pour des dégâts constatés dans l'état des lieux de sortie.",
          procedure: "Envoyer d'abord une mise en demeure écrite au bailleur. Sans réponse, saisir le juge de paix fictif de démonstration.",
          deadlines: "Le délai fictif de restitution est de 30 jours de démonstration après la fin du bail.",
          documents_needed: "Le bail, l'état des lieux d'entrée, l'état des lieux de sortie et la preuve du versement de la garantie.",
          competent_bodies: "Le juge de paix fictif de démonstration du lieu du logement.",
        },
      },
      nl: {
        title: `${F} Huurwaarborg niet terugbetaald in Wallonië (demonstratie)`,
        summary: "Fictieve demonstratiefiche over de fictieve regel D-1 over de terugbetaling van de huurwaarborg.",
        legal_issue: "Mag de verhuurder de huurwaarborg houden na het einde van de huur?",
        rights: "De huurder heeft volgens de fictieve regel D-1 recht op terugbetaling van de waarborg, behalve bij vastgestelde schade.",
        keywords: ["huurwaarborg", "waarborg", "einde huur", "verhuurder"],
        sections: {
          situation: "De huur is beëindigd en de verhuurder geeft de huurwaarborg niet terug.",
          conditions: "De fictieve regel D-1 geldt als de woning is teruggegeven en als de plaatsbeschrijving bij vertrek is opgemaakt.",
          exceptions: "De verhuurder mag volgens de fictieve regel D-1 een deel van de waarborg houden, alleen voor schade die in de plaatsbeschrijving bij vertrek is vastgesteld.",
          documents_needed: "Het huurcontract, de plaatsbeschrijving bij intrede, de plaatsbeschrijving bij vertrek en het bewijs van storting van de waarborg.",
          competent_bodies: "De fictieve vrederechter van demonstratie van de plaats van de woning.",
          rule: "Volgens de fictieve regel D-1 wordt de waarborg terugbetaald binnen 30 demonstratiedagen na het einde van de huur.",
          procedure: "Stuur eerst een schriftelijke ingebrekestelling naar de verhuurder. Zonder antwoord: de fictieve vrederechter van demonstratie.",
          deadlines: "De fictieve termijn voor terugbetaling is 30 demonstratiedagen na het einde van de huur.",
        },
      },
      en: {
        title: `${F} Rental deposit not returned in Wallonia (demonstration)`,
        summary: "Fictitious demonstration sheet on fictitious rule D-1 about returning the rental deposit.",
        legal_issue: "Can the landlord keep the rental deposit after the lease ends?",
        rights: "Under fictitious rule D-1 the tenant is entitled to the deposit back, except for recorded damage.",
        keywords: ["rental deposit", "deposit", "end of lease", "landlord"],
        sections: {
          situation: "The lease has ended and the landlord does not return the rental deposit.",
          conditions: "Fictitious rule D-1 applies if the home has been handed back and if the exit inventory has been made.",
          exceptions: "Under fictitious rule D-1, the landlord may keep part of the deposit, only for damage recorded in the exit inventory.",
          documents_needed: "The lease, the entry inventory, the exit inventory and the proof of payment of the deposit.",
          competent_bodies: "The fictitious demonstration justice of the peace for the place where the home is located.",
          rule: "Under fictitious rule D-1, the deposit is returned within 30 demonstration days after the end of the lease.",
          procedure: "First send the landlord a formal written notice. Without an answer, go to the fictitious demonstration justice of the peace.",
          deadlines: "The fictitious time limit for returning the deposit is 30 demonstration days after the end of the lease.",
        },
      },
    },
  },
  {
    slug: LAWGAN_DEMO.rentBru, category: "logement", jurisdiction: "BE-BRU-REG", validFrom: "2024-01-01",
    source: { title: "Texte officiel FICTIF de démonstration n° 2 (logement, Bruxelles)", pinpoint: "art. B-7", section: "rule",
      excerpt: "Disposition fictive B-7 : la garantie est restituée dans les 45 jours de démonstration suivant la fin du bail.",
      supporting: "La garantie est restituée dans les 45 jours de démonstration suivant la fin du bail." },
    texts: {
      fr: {
        title: `${F} Garantie locative non restituée à Bruxelles (démonstration)`,
        summary: "Fiche fictive de démonstration : la règle fictive B-7 sur la restitution de la garantie locative à Bruxelles.",
        legal_issue: "Le bailleur peut-il garder la garantie locative après la fin du bail à Bruxelles ?",
        rights: "Selon la règle fictive B-7, le locataire a droit à la restitution de la garantie, sauf dégâts constatés.",
        // Mots-clés multilingues saisis par la rédaction : permettent le repli de langue (fiche seulement en français).
        keywords: ["garantie locative", "caution", "fin de bail", "propriétaire", "bailleur", "huurwaarborg", "verhuurder", "rental deposit"],
        sections: {
          rule: "Selon la règle fictive B-7, la garantie est restituée dans les 45 jours de démonstration suivant la fin du bail.",
          deadlines: "Le délai fictif de restitution est de 45 jours de démonstration après la fin du bail.",
          procedure: "Envoyer une mise en demeure écrite au bailleur, puis saisir le juge de paix fictif de démonstration.",
        },
      },
    },
  },
  {
    slug: LAWGAN_DEMO.overtime, category: "travail", jurisdiction: "BE-FED", validFrom: "2024-01-01",
    source: { title: "Texte officiel FICTIF de démonstration n° 3 (travail)", pinpoint: "art. T-3", section: "rule",
      excerpt: "Disposition fictive T-3 : chaque heure supplémentaire est compensée par un sursalaire fictif de démonstration.",
      supporting: "Chaque heure supplémentaire est compensée par un sursalaire fictif de démonstration." },
    texts: {
      fr: {
        title: `${F} Heures supplémentaires non payées (démonstration)`,
        summary: "Fiche fictive de démonstration sur la règle fictive T-3 relative aux heures supplémentaires.",
        legal_issue: "Mon employeur doit-il payer mes heures supplémentaires ?",
        rights: "Selon la règle fictive T-3, le travailleur a droit à une compensation pour chaque heure supplémentaire prestée à la demande de l'employeur.",
        keywords: ["heures supplémentaires", "sursalaire", "employeur", "salaire", "overuren"],
        sections: {
          rule: "Selon la règle fictive T-3, chaque heure supplémentaire est compensée par un sursalaire fictif de démonstration.",
          conditions: "La règle fictive T-3 vise les heures prestées à la demande de l'employeur, au-delà de l'horaire prévu au contrat.",
          procedure: "Noter les heures prestées, puis demander par écrit le paiement à l'employeur. Le syndicat fictif de démonstration peut aider.",
          deadlines: "La demande fictive doit être faite dans un délai de démonstration d'un an.",
          documents_needed: "Le contrat de travail, les fiches de paie et un relevé des heures prestées.",
        },
      },
    },
  },
  {
    slug: LAWGAN_DEMO.product, category: "consommation", jurisdiction: "BE-FED", validFrom: "2024-01-01",
    source: { title: "Texte officiel FICTIF de démonstration n° 4 (consommation)", pinpoint: "art. C-2", section: "rule",
      excerpt: "Disposition fictive C-2 : le vendeur répare ou remplace le bien défectueux pendant la garantie fictive de démonstration.",
      supporting: "Le vendeur répare ou remplace le bien défectueux pendant la garantie fictive de démonstration." },
    texts: {
      fr: {
        title: `${F} Produit défectueux après l'achat (démonstration)`,
        summary: "Fiche fictive de démonstration sur la règle fictive C-2 relative aux produits défectueux.",
        legal_issue: "Que faire si un produit acheté tombe en panne ?",
        rights: "Selon la règle fictive C-2, l'acheteur peut demander la réparation ou le remplacement du bien défectueux.",
        keywords: ["produit défectueux", "panne", "garantie", "vendeur", "achat", "remboursement"],
        sections: {
          rule: "Selon la règle fictive C-2, le vendeur répare ou remplace le bien défectueux pendant la garantie fictive de démonstration.",
          exceptions: "La règle fictive C-2 ne couvre pas les dégâts causés par une mauvaise utilisation.",
          procedure: "Contacter le vendeur par écrit avec la preuve d'achat et décrire le défaut.",
          deadlines: "La garantie fictive de démonstration dure deux ans de démonstration.",
        },
      },
      en: {
        title: `${F} Defective product after purchase (demonstration)`,
        summary: "Fictitious demonstration sheet on fictitious rule C-2 about defective products.",
        legal_issue: "What can I do if a product I bought breaks down?",
        rights: "Under fictitious rule C-2, the buyer may ask for repair or replacement of the defective item.",
        keywords: ["defective product", "broken", "warranty", "seller", "purchase", "refund"],
        sections: {
          exceptions: "Fictitious rule C-2 does not cover damage caused by misuse.",
          rule: "Under fictitious rule C-2, the seller repairs or replaces the defective item during the fictitious demonstration warranty.",
          procedure: "Contact the seller in writing with the proof of purchase and describe the defect.",
          deadlines: "The fictitious demonstration warranty lasts two demonstration years.",
        },
      },
    },
  },
  {
    slug: LAWGAN_DEMO.expired, category: "logement", jurisdiction: "BE-WAL-REG", validFrom: "2020-01-01", validTo: "2023-12-31",
    source: { title: "Texte officiel FICTIF de démonstration n° 5 (abrogé)", pinpoint: "art. X-9", section: "rule",
      excerpt: "Disposition fictive X-9 (périmée) : la garantie est restituée dans les 99 jours de démonstration.",
      supporting: "La garantie est restituée dans les 99 jours de démonstration." },
    texts: {
      fr: {
        title: `${F} Ancienne règle périmée sur la garantie locative (démonstration)`,
        summary: "Version fictive périmée : ne doit jamais être utilisée par Lawgan.",
        legal_issue: "Ancienne règle fictive sur la garantie locative.",
        rights: "Règle fictive périmée X-9.",
        keywords: ["garantie locative", "caution", "ancienne règle"],
        sections: { rule: "Selon la règle fictive périmée X-9, la garantie est restituée dans les 99 jours de démonstration.", deadlines: "Délai fictif périmé de 99 jours de démonstration." },
      },
    },
  },
  ...(["A", "B"] as const).map((v): DemoFiche => ({
    slug: v === "A" ? LAWGAN_DEMO.noticeA : LAWGAN_DEMO.noticeB, category: "travail", jurisdiction: "BE-FED", validFrom: "2024-01-01",
    source: { title: `Texte officiel FICTIF de démonstration n° ${v === "A" ? 6 : 7} (préavis)`, pinpoint: `art. P-${v}`, section: "deadlines",
      excerpt: `Disposition fictive P-${v} : le préavis de démonstration est de ${v === "A" ? 15 : 30} jours.`,
      supporting: `Le préavis de démonstration est de ${v === "A" ? 15 : 30} jours.` },
    texts: { fr: {
      title: `${F} Préavis de démonstration en cas de démission (version ${v})`,
      summary: `Fiche fictive de démonstration ${v} sur le préavis de démonstration.`,
      legal_issue: "Quel préavis de démonstration respecter quand on démissionne ?",
      rights: `Selon la règle fictive P-${v}, le travailleur qui démissionne respecte un préavis de démonstration.`,
      keywords: ["préavis", "démission", "démissionner", "quitter son emploi", "préavis de démonstration"],
      sections: {
        rule: `Selon la règle fictive P-${v}, le travailleur qui démissionne respecte un préavis de démonstration.`,
        deadlines: `Le préavis de démonstration est de ${v === "A" ? 15 : 30} jours.`,
      },
    } },
  })),
];

const act = (tx: Tx, who: string) => tx`select set_config('lc.actor', ${who}, true)`;

/** Charge le corpus fictif de Lawgan. Exige le jeu de démonstration de base (comptes fictifs vérifiés, pays actif). */
export async function loadLawganDemoFixture(sql: Sql, fiches: DemoFiche[] = FICHES): Promise<void> {
  const db = (await sql<{ db: string }[]>`select current_database() as db`)[0]!.db;
  if (!/_(test|e2e|demo(_\d+)?)$/.test(db)) throw new Error(`Corpus fictif de Lawgan refusé sur la base « ${db} » (réservé aux bases de test et de démonstration)`);
  await sql.begin(async (tx) => {
    const [be] = await tx<{ id: string }[]>`select id from content.countries where iso2 = 'BE'`;
    for (const f of fiches) {
      if ((await tx`select 1 from content.legal_contents where slug = ${f.slug}`).length) continue;
      await act(tx, DEMO.writer);
      const [cat] = await tx<{ id: string }[]>`select id from content.legal_categories where slug = ${f.category}`;
      const [jur] = await tx<{ id: string }[]>`select id from content.jurisdictions where code = ${f.jurisdiction}`;
      const [src] = await tx<{ id: string }[]>`
        insert into content.legal_sources (country_id, kind, title, reference, publisher, url, language_code, created_by)
        values (${be!.id}, 'legislation', ${f.source.title}, 'Référence fictive de démonstration', 'Éditeur fictif de démonstration',
                ${`https://example.test/lawgan/${f.slug}`}, 'fr', ${DEMO.writer}) returning id`;
      const [sv] = await tx<{ id: string }[]>`
        insert into content.legal_source_versions (source_id, version_label, in_force_from, excerpt, retrieved_at)
        values (${src!.id}, 'démo-1', '2020-01-01', ${f.source.excerpt}, now()) returning id`;
      await act(tx, DEMO.validator);
      await tx`update content.legal_source_versions set verification_status = 'verified', verification_note = 'Corpus fictif de démonstration' where id = ${sv!.id}`;
      await act(tx, DEMO.writer);
      const [c] = await tx<{ id: string }[]>`
        insert into content.legal_contents (country_id, category_id, slug, created_by) values (${be!.id}, ${cat!.id}, ${f.slug}, ${DEMO.writer}) returning id`;
      await tx`insert into content.legal_content_jurisdictions (content_id, jurisdiction_id) values (${c!.id}, ${jur!.id})`;
      let frId: string | null = null;
      for (const lang of ["fr", "nl", "en"] as const) {
        const t = f.texts[lang];
        if (!t) continue;
        await act(tx, DEMO.writer);
        const [v]: { id: string }[] = await tx<{ id: string }[]>`
          insert into content.legal_content_versions (content_id, language_code, version_no, title, summary, legal_issue, rights_obligations,
            sections, keywords, valid_from, valid_to, translation_of_id, origin)
          values (${c!.id}, ${lang}, 1, ${t.title}, ${t.summary}, ${t.legal_issue}, ${t.rights}, ${tx.json(t.sections)}, ${t.keywords},
                  ${f.validFrom}, ${f.validTo ?? null}, ${frId}, ${frId ? "translation" : "editorial"})
          returning id`;
        await tx`insert into content.legal_content_version_sources (version_id, source_version_id, section, pinpoint, supporting_excerpt)
                 values (${v!.id}, ${sv!.id}, ${f.source.section}, ${f.source.pinpoint}, ${f.source.supporting})`;
        await runCircuit(tx, v!.id, DEMO);
        frId ??= v!.id;
      }
    }
  });
}
