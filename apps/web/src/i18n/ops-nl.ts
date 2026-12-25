import type { OpsMessages } from "./ops-fr";

export const opsNl: OpsMessages = {
  banner: "Besloten bèta. Persoonlijke toegang, niet delen. Loi Claire geeft algemene informatie en vervangt geen advocaat.",
  gate: {
    title: "Beperkte toegang", intro: "Loi Claire is in besloten bèta. Alleen uitgenodigde personen hebben toegang.",
    ended: "Uw account bestaat, maar heeft momenteel geen toegang tot de bèta: uitnodiging niet gebruikt, periode verstreken, toegang ingetrokken of test onderbroken.",
    account: "U houdt toegang tot uw account: u kunt uw gegevens exporteren of verwijderen.", toAccount: "Mijn account openen", signIn: "Aanmelden",
  },
  signUp: {
    intro: "Tijdens de besloten bèta kunt u alleen met een uitnodiging een account aanmaken.", code: "Uitnodigingscode", codeHint: "Deze wordt automatisch ingevuld wanneer u de ontvangen link opent.",
    refused: "Deze uitnodiging is niet geldig voor dit adres. Controleer het adres of vraag een nieuwe uitnodiging.", suspended: "Registreren is momenteel niet mogelijk.",
  },
  searchSuspended: "Zoeken is momenteel niet mogelijk. U kunt de bibliotheek wel raadplegen.",
  admin: {
    link: "Beheer van de dienst en besloten bèta", title: "Beheer van de dienst", state: "Toestand van de dienst",
    levels: { ok: "In orde", warn: "Te bekijken", fail: "Probleem" }, checksNote: "De vaststellingen hieronder zijn in het Frans.",
    switches: "Noodonderbrekingen", switchesIntro: "Een onderbreking werkt meteen. Een onderbreking opheffen opent niets extra: voor Lawgan blijven alle andere voorwaarden gelden.",
    features: { lawgan: "Lawgan", sign_up: "Registraties", search: "Zoeken", beta: "Toegang van testers" },
    on: "In dienst", off: "Onderbroken", cut: "Onderbreken", restore: "Onderbreking opheffen", reason: "Reden",
    beta: "Besloten bèta", betaClosed: "De site is niet in besloten bèta: uitnodigingen hebben hier geen effect.", email: "E-mailadres", language: "Taal", invite: "Uitnodiging aanmaken", sendEmail: "De uitnodiging ook per e-mail versturen",
    linkReady: "Uitnodiging aangemaakt. Kopieer deze link nu: hij wordt niet opnieuw getoond.", bound: "Deze persoon heeft al een account: de toegang is geopend.",
    emailed: "De e-mail is aanvaard door de provider.", notEmailed: "De e-mail is niet verstuurd: bezorg de link zelf.",
    states: { invited: "Uitgenodigd", active: "Actief", expired: "Verlopen", revoked: "Ingetrokken" }, until: "Einde toegang", status: "Status", revoke: "Intrekken", nobody: "Nog geen toegang aangemaakt.", erased: "adres gewist",
    done: "Gelukt.",
    errors: { invalid_email: "Ongeldig e-mailadres.", already_invited: "Dit adres heeft al toegang of een uitnodiging.", full: "Het maximale aantal toegangen is bereikt.", not_found: "Toegang niet gevonden of al ingetrokken.", reason_required: "Geef een reden van minstens 5 tekens.", denied: "Actie geweigerd.", technical: "Technische fout: er is niets gewijzigd." },
  },
};
