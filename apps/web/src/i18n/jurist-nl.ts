import type { JuristMessages } from "./jurist-fr";
export const juristNl: JuristMessages = {
  nav: { toReview: "Te herzien fiches" },
  close: "Sluiten",
  compare: {
    title: "Twee versies vergelijken", link: "Vergelijken", with: "Deze versie vergelijken met", go: "Vergelijken", before: "Voor", after: "Na", original: "Origineel", translation: "Vertaling",
    same: "Geen wijziging in deze rubriek.", unchanged: "{n} rubriek(en) zonder wijziging", added: "Toegevoegd", removed: "Verwijderd",
    rules: "Gestructureerde regels", citations: "Geciteerde bronnen", noDifference: "Geen verschil.",
    issues: "Mogelijke betekenisverschillen", noIssue: "De automatische controle vond geen verschil. Deze controle vervangt niet de nalezing door een jurist die beide talen beheerst.",
    blocking: "Blokkeert de validatie", warning: "Na te kijken",
    codes: {
      not_translated: "Niet-vertaalde tekst", section_missing: "Rubriek ontbreekt in de vertaling", section_added: "Rubriek ontbreekt in het origineel", duration_differs: "Andere duur",
      percentage_differs: "Ander percentage", amount_differs: "Ander bedrag", article_differs: "Ander artikel", date_differs: "Andere datum", number_differs: "Ander getal",
      items_differ: "Ander aantal punten in de lijst", exception_lost: "Uitzondering verloren", hedge_lost: "Nuance verloren (\"in principe\")", right_widened: "Recht verruimd (\"altijd\", \"gegarandeerd\")",
      negation_differs: "Andere ontkenning", modality_differs: "Andere verplichting", personal_advice: "Persoonlijk advies",
      validity_differs: "Andere geldigheidsperiode", statement_missing: "Gestructureerde regel ontbreekt", statement_added: "Gestructureerde regel toegevoegd", statement_differs: "Andere gestructureerde regel",
      deadline_differs: "Andere gestructureerde termijn", original_superseded: "Het origineel is vervangen",
    },
  },
  obs: {
    title: "Opmerkingen", intro: "Een blokkerende of belangrijke opmerking moet vóór de validatie door een jurist worden afgesloten. Niets wordt gewist.", none: "Geen opmerkingen.",
    add: "Opmerking toevoegen", section: "Rubriek", severity: "Ernst", severities: { blocking: "Blokkerend", major: "Belangrijk", minor: "Klein" },
    body: "Opmerking", suggestion: "Voorgestelde verbetering (optioneel)", sections: { title: "Titel", legal_issue: "Juridisch probleem", sources: "Bronnen", translation: "Vertaling" },
    answer: "Antwoorden", answerKind: "Antwoord", kinds: { corrected: "Verbeterd", declined: "Niet gevolgd" }, response: "Uitleg", resolve: "Opmerking afsluiten", resolution: "Besluit van de jurist",
    open: "Open", answered: "Antwoord ontvangen", closed: "Afgesloten", by: "door",
  },
  review: {
    reservations: "Voorbehoud bij de validatie", reservationsHint: "Grenzen van de validatie. Verplicht om een als blokkerend gemeld vertaalverschil te aanvaarden.",
    record: "Validatiedossier", recordHint: "Identiteit, hoedanigheid, exacte tekst en bronnen, zoals ze waren op het ogenblik van de handeling.", empty: "Geen juridische nalezing of validatie geregistreerd.",
    capacity: "Hoedanigheid", register: "Registerverwijzing", languages: "Werktalen", version: "Onderzochte versie", fingerprint: "Vingerafdruk van de tekst", sources: "Onderzochte bronnen", observations: "Opmerkingen op die datum",
    current: "Slaat op de huidige tekst", outdated: "Tekst sindsdien gewijzigd: een nieuwe validatie is nodig", unverified: "Hoedanigheid niet geverifieerd op die datum", noneF: "Geen",
  },
  susp: {
    title: "Schorsing", on: "Geschorste fiche: niet zichtbaar op de site en niet in Lawgan.", off: "Fiche niet geschorst.", reason: "Reden", suspend: "Fiche schorsen",
    lift: "Schorsing opheffen", liftHint: "Voorbehouden aan een validator die de fiche niet heeft geschreven.", suspended: "Geschorst", lifted: "Schorsing opgeheven",
  },
  source: {
    identity: "Identiteit van de tekst", authority: "Uitvaardigende overheid", actDate: "Datum van de tekst", identifier: "Officiële identificatie (ELI, NUMAC, ECLI)", save: "Identiteit opslaan",
    provisions: "Artikelen", provisionsHint: "Officiële tekst, artikel per artikel overgenomen, met een eigen geldigheidsperiode. Een geverifieerde tekst wordt niet meer gewijzigd.", none: "Geen artikel geregistreerd.",
    on: "Van toepassing op", show: "Tonen", all: "Alle periodes", noneOn: "Geen geregistreerde tekst is op die datum van toepassing.",
    add: "Artikel toevoegen", version: "Versie van de bron", article: "Artikel (bv. 37/2)", heading: "Opschrift (optioneel)", body: "Exacte officiële tekst", from: "Inwerkingtreding", to: "Einde geldigheid (optioneel)",
    transitional: "Overgangsbepalingen", closePrevious: "De vorige periode van hetzelfde artikel op die datum afsluiten", verify: "Ik heb deze tekst met de officiële tekst vergeleken", verified: "Geverifieerd", unverified: "Niet geverifieerd", mine: "Door u ingevoerd: iemand anders moet dit verifiëren.",
    end: "Deze periode beëindigen", repealed: "Artikel opgeheven", repealedBy: "Opheffende tekst", repealedOn: "Opgeheven op",
  },
  amend: {
    title: "Wetswijzigingen", intro: "Een gemelde wijziging staat vast zodra iemand anders ze in de officiële tekst heeft gelezen. Vanaf de inwerkingtreding worden de betrokken fiches verborgen tot een jurist ze heeft onderzocht.",
    none: "Geen wijziging gemeld.", report: "Wijziging melden", kind: "Aard", kinds: { amendment: "Wijziging", replacement: "Vervanging", repeal: "Opheffing", annulment: "Vernietiging", erratum: "Rechtzetting" },
    name: "Opschrift van de wijzigende tekst", reference: "Officiële verwijzing", url: "Adres (https)", evidence: "Bewijs", evidences: { official_text: "Officiële tekst gelezen", official_information: "Officiële informatiepagina", secondary: "Secundaire bron" },
    published: "Bekendmaking", effective: "Inwerkingtreding", article: "Betrokken artikel (leeg: hele tekst)", states: { reported: "Gemeld, niet bevestigd", confirmed: "Bevestigd", withdrawn: "Terzijde gelegd" },
    confirm: "Bevestigen op de officiële tekst", withdraw: "Terzijde leggen", reason: "Reden", impacts: "Betrokken fiches", noImpact: "Geen betrokken fiche.",
    outcome: "Besluit", outcomes: { no_impact: "Geen gevolg voor de fiche", needs_revision: "Fiche te herzien" }, pending: "Te onderzoeken", review: "Onderzoek opslaan", comment: "Uitleg", onVersion: "Wijzigingen die deze versie raken",
    update: "Bewijs en datums aanvullen", save: "Opslaan",
  },
  revise: {
    title: "Te herzien fiches", intro: "Alle versies die op een beslissing wachten, de ernstigste eerst.", empty: "Geen fiche vraagt een beslissing.", reason: "Reden", due: "Geplande herziening",
    reasons: {
      suspended: "Geschorst", blocking_alert: "Blokkerende melding", amendment: "Wettekst gewijzigd", review_overdue: "Herzieningsdatum verstreken", observation: "Open opmerking",
      original_superseded: "Origineel vervangen", open_alert: "Open melding", review_due: "Herziening binnen 30 dagen",
    },
  },
  opening: {
    title: "Opening van Lawgan", closed: "Lawgan blijft gesloten: niet alle criteria zijn vervuld.", ready: "Alle criteria van het beleid zijn vervuld. De opening blijft een beslissing van de directie.",
    intro: "Criteria gecontroleerd op de werkelijke staat van de databank. Als een criterium niet langer vervuld is, sluit Lawgan opnieuw.", policy: "Beleid versie {v}, status: {s}", statuses: { proposition: "voorstel, niet goedgekeurd", approuvee: "goedgekeurd" },
    criterion: "Criterium", state: "Staat", measured: "Meting", missing: "Wat ontbreekt", states: { met: "Vervuld", unmet: "Niet vervuld", undecided: "Te beslissen" }, more: "en {n} andere",
    criteria: {
      policy_approved: "Beleid goedgekeurd door de directie", total_cards: "Totaal aantal fiches", domain_cards: "Aantal fiches per aangekondigd domein", required_topics: "Onmisbare onderwerpen behandeld",
      professional_validation: "Validatie door een geverifieerde professional", primary_sources: "Minstens één wettelijke bron per fiche", source_freshness: "Bronnen recent gecontroleerd",
      exceptions_and_deadlines: "Uitzonderingen en termijnen behandeld", validity_periods: "Geldigheidsperiodes actueel", translations: "Drie talen volledig en actueel", orientation: "Geverifieerde diensten om door te verwijzen",
      reliability: "Aandeel gepubliceerde fiches dat nog betrouwbaar is", open_reports: "Open meldingen", manual_confirmations: "Menselijke controles bevestigd",
    },
  },
  policy: {
    title: "Vereisten voor de scheiding van rollen", intro: "De auteur valideert nooit de eigen tekst. De directie kan deze twee vereisten toevoegen.", on: "Actief", off: "Niet actief",
    keys: { distinct_reviewer_validator: "Nalezer en validator zijn twee verschillende personen", distinct_publisher: "Wie publiceert, is niet wie heeft gevalideerd" },
    enable: "Activeren", disable: "Deactiveren", reason: "Reden van de beslissing",
  },
  titles: {
    label: "Weer te geven titel", hint: "Advocaat, notaris en gerechtsdeurwaarder: de verificatie vereist het officiële register, het adres ervan en de verwijzing naar de inschrijving. Een verklaring of een stuk alleen volstaat niet.", registerPage: "Geraadpleegde registerpagina",
    keys: {
      lawyer_verified: "Advocaat — inschrijving geverifieerd", lawyer_declared: "Advocaat volgens verklaring, inschrijving niet geverifieerd", notary_verified: "Notaris — titel geverifieerd", notary_declared: "Notaris volgens verklaring, titel niet geverifieerd",
      bailiff_verified: "Gerechtsdeurwaarder — titel geverifieerd", bailiff_declared: "Gerechtsdeurwaarder volgens verklaring, titel niet geverifieerd", magistrate_verified: "Magistraat — functie geverifieerd", magistrate_declared: "Magistraat volgens verklaring, functie niet geverifieerd",
      jurist_diploma_checked: "Jurist — diploma gecontroleerd (geen advocatentitel)", jurist_declared: "Jurist volgens verklaring, diploma niet gecontroleerd",
      mediator_see_credentials: "Bemiddeling: zie de kwalificaties hieronder", expert_see_credentials: "Expertise: zie de kwalificaties hieronder", other_declared: "Verklaard beroep, zonder beschermde titel",
    },
  },
};
