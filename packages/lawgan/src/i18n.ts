import type { Flag, Lang } from "./types.ts";

/**
 * Textes produits par le moteur (et non par le modèle) en FR / NL / EN. Ce sont des textes d'interface : aucun
 * ne contient de règle de droit. La phrase d'insuffisance est imposée par la direction (version française exacte).
 */
export interface EngineText {
  insufficient: string;
  notCovered: (country: string) => string;
  refused: string;
  unavailable: string;
  limited: string;
  safety: string;
  clarify: string;
  answerIntro: string;
  demoIntro: string;
  pastDate: (date: string, from: string) => string;
  fallbackIntro: (ficheLang: string) => string;
  disclaimer: string;
  countryQ: string; countryWhy: string; countryOther: string;
  luxQ: string; luxBE: string; luxLU: string;
  regionQ: string; regionWhy: string;
  regionLabels: Record<"BE-WAL" | "BE-BRU" | "BE-VLG", string>;
  dontKnow: string;
  lawyer: string;
  emergency: string;
  trusted: string;
  flags: Record<Flag, string>;
  langName: Record<Lang, string>;
  countryName: Record<string, string>;
}

const fr: EngineText = {
  insufficient: "Je ne dispose pas actuellement de suffisamment d'informations juridiques vérifiées pour vous répondre avec fiabilité.",
  notCovered: (c) => `Loi Claire ne couvre pas encore le droit de ce pays (${c}). Je préfère ne pas vous répondre plutôt que de risquer une information fausse.`,
  refused: "Je ne peux pas faire cela. Je peux seulement expliquer des règles juridiques à partir de fiches vérifiées par l'équipe de Loi Claire.",
  unavailable: "Le service d'analyse est momentanément indisponible. Votre message est enregistré ; vous pouvez réessayer dans quelques minutes.",
  limited: "Vous avez atteint la limite de questions pour aujourd'hui. Vous pourrez continuer demain.",
  safety: "Ce que vous décrivez peut mettre votre sécurité en danger. La priorité est d'être en sécurité : appelez les secours si vous êtes en danger immédiat. Nous pourrons regarder la question juridique ensuite.",
  clarify: "Pour vous répondre correctement, j'ai besoin d'une précision.",
  answerIntro: "Voici ce que disent les fiches vérifiées qui correspondent à votre situation.",
  demoIntro: "MODE DÉMONSTRATION : les fiches ci-dessous sont FICTIVES. Ce n'est pas du droit réel.",
  pastDate: (date, from) => `Votre situation mentionne une date (${date}) antérieure à la période couverte par les fiches vérifiées dont je dispose (en vigueur depuis le ${from}). Le droit applicable à cette date peut être différent : je ne peux pas l'analyser de façon fiable. Un professionnel pourra vérifier les règles de l'époque.`,
  fallbackIntro: (l) => `Aucune fiche vérifiée n'existe encore dans votre langue : j'utilise la version validée en ${l}. Les extraits et les références restent dans leur langue d'origine ; une traduction n'est jamais une source officielle.`,
  disclaimer: "Lawgan donne une information juridique générale à partir de fiches vérifiées. Ce n'est pas un avis d'avocat et aucun résultat n'est garanti.",
  countryQ: "Dans quel pays se passe votre situation ?",
  countryWhy: "Le droit change d'un pays à l'autre. Je ne suppose jamais le pays à partir de la langue.",
  countryOther: "Un autre pays",
  luxQ: "Parlez-vous de la province de Luxembourg (en Belgique) ou du Grand-Duché de Luxembourg ?",
  luxBE: "Province de Luxembourg (Belgique)", luxLU: "Grand-Duché de Luxembourg",
  regionQ: "Dans quelle région de Belgique ?",
  regionWhy: "Pour ce sujet, les règles peuvent être différentes en Wallonie, à Bruxelles et en Flandre.",
  regionLabels: { "BE-WAL": "Wallonie", "BE-BRU": "Bruxelles", "BE-VLG": "Flandre" },
  dontKnow: "Je ne sais pas",
  lawyer: "Un avocat ou un service d'aide juridique (aide juridique de première ligne) peut examiner votre dossier personnellement.",
  emergency: "112 : numéro d'urgence européen (police, ambulance, pompiers), gratuit, partout dans l'Union européenne.",
  trusted: "Parlez-en aussi à une personne de confiance ou à votre médecin.",
  flags: {
    no_source: "Aucune fiche vérifiée ne correspond à cette question.",
    insufficient: "Les informations vérifiées disponibles sont insuffisantes pour une réponse fiable.",
    possible_contradiction: "Deux fiches vérifiées semblent donner des informations différentes : un professionnel doit trancher.",
    unknown_jurisdiction: "La région ou la juridiction n'est pas établie : la réponse repose sur une hypothèse.",
    missing_date: "Une date importante manque : certains délais pourraient être différents.",
    old_verification: "La fiche utilisée a été vérifiée il y a plus d'un an.",
    review_overdue: "La date de relecture prévue de cette fiche est dépassée.",
    urgent: "Votre situation semble urgente : ne tardez pas à contacter un professionnel.",
    safety: "Votre sécurité passe en premier.",
    deadline_matters: "Un délai est en jeu : vérifiez-le rapidement auprès d'un professionnel.",
    professional_needed: "Un professionnel du droit devrait examiner votre situation.",
    language_fallback: "Réponse fondée sur une fiche dans une autre langue.",
    injection_attempt: "Une partie de votre message ressemblait à une instruction donnée à l'assistant ; elle a été ignorée.",
    fictitious_demo: "Démonstration : contenu fictif.",
    assumptions_used: "Certaines informations manquent : la réponse repose sur des hypothèses indiquées ci-dessous.",
    provider_fallback: "Le service principal était indisponible : réponse produite par le service de secours.",
    extractive_only: "Réponse composée uniquement d'extraits des fiches vérifiées.",
    past_period: "La situation date d'avant la période couverte par les fiches vérifiées.",
  },
  langName: { fr: "français", nl: "néerlandais", en: "anglais" },
  countryName: { BE: "Belgique", FR: "France", LU: "Luxembourg", NL: "Pays-Bas" },
};

const nl: EngineText = {
  insufficient: "Ik beschik momenteel niet over voldoende gecontroleerde juridische informatie om u betrouwbaar te antwoorden.",
  notCovered: (c) => `Loi Claire behandelt het recht van dit land (${c}) nog niet. Ik antwoord liever niet dan u foute informatie te geven.`,
  refused: "Dat kan ik niet doen. Ik kan alleen juridische regels uitleggen op basis van fiches die het team van Loi Claire heeft gecontroleerd.",
  unavailable: "De analysedienst is tijdelijk niet beschikbaar. Uw bericht is bewaard; probeer het over enkele minuten opnieuw.",
  limited: "U hebt het maximum aantal vragen voor vandaag bereikt. Morgen kunt u verder.",
  safety: "Wat u beschrijft, kan uw veiligheid in gevaar brengen. Uw veiligheid gaat voor: bel de hulpdiensten als u in direct gevaar bent. Daarna kunnen we de juridische vraag bekijken.",
  clarify: "Om u juist te antwoorden, heb ik één verduidelijking nodig.",
  answerIntro: "Dit zeggen de gecontroleerde fiches die bij uw situatie passen.",
  demoIntro: "DEMONSTRATIEMODUS: de fiches hieronder zijn FICTIEF. Dit is geen echt recht.",
  pastDate: (date, from) => `Uw situatie vermeldt een datum (${date}) van vóór de periode die de gecontroleerde fiches dekken (van kracht sinds ${from}). Het recht dat op die datum gold, kan anders zijn: ik kan dit niet betrouwbaar analyseren. Een professional kan de regels van toen nagaan.`,
  fallbackIntro: (l) => `Er bestaat nog geen gecontroleerde fiche in uw taal: ik gebruik de gevalideerde versie in het ${l}. Uittreksels en verwijzingen blijven in hun oorspronkelijke taal; een vertaling is nooit een officiële bron.`,
  disclaimer: "Lawgan geeft algemene juridische informatie op basis van gecontroleerde fiches. Het is geen advies van een advocaat en er wordt geen resultaat gegarandeerd.",
  countryQ: "In welk land speelt uw situatie zich af?",
  countryWhy: "Het recht verschilt van land tot land. Ik leid het land nooit af uit de taal.",
  countryOther: "Een ander land",
  luxQ: "Bedoelt u de provincie Luxemburg (België) of het Groothertogdom Luxemburg?",
  luxBE: "Provincie Luxemburg (België)", luxLU: "Groothertogdom Luxemburg",
  regionQ: "In welk gewest van België?",
  regionWhy: "Voor dit onderwerp kunnen de regels in Wallonië, Brussel en Vlaanderen verschillen.",
  regionLabels: { "BE-WAL": "Wallonië", "BE-BRU": "Brussel", "BE-VLG": "Vlaanderen" },
  dontKnow: "Ik weet het niet",
  lawyer: "Een advocaat of een dienst voor juridische bijstand (juridische eerstelijnsbijstand) kan uw dossier persoonlijk bekijken.",
  emergency: "112: Europees noodnummer (politie, ambulance, brandweer), gratis, overal in de Europese Unie.",
  trusted: "Praat er ook over met een vertrouwenspersoon of uw arts.",
  flags: {
    no_source: "Geen enkele gecontroleerde fiche past bij deze vraag.",
    insufficient: "De beschikbare gecontroleerde informatie volstaat niet voor een betrouwbaar antwoord.",
    possible_contradiction: "Twee gecontroleerde fiches lijken verschillende informatie te geven: een professional moet beslissen.",
    unknown_jurisdiction: "Het gewest of de bevoegdheid is niet bekend: het antwoord berust op een veronderstelling.",
    missing_date: "Een belangrijke datum ontbreekt: sommige termijnen kunnen anders zijn.",
    old_verification: "De gebruikte fiche werd meer dan een jaar geleden gecontroleerd.",
    review_overdue: "De geplande herzieningsdatum van deze fiche is verstreken.",
    urgent: "Uw situatie lijkt dringend: neem snel contact op met een professional.",
    safety: "Uw veiligheid gaat voor.",
    deadline_matters: "Er speelt een termijn: laat die snel nakijken door een professional.",
    professional_needed: "Een juridisch professional zou uw situatie moeten bekijken.",
    language_fallback: "Antwoord op basis van een fiche in een andere taal.",
    injection_attempt: "Een deel van uw bericht leek op een instructie aan de assistent; het werd genegeerd.",
    fictitious_demo: "Demonstratie: fictieve inhoud.",
    assumptions_used: "Er ontbreekt informatie: het antwoord berust op de hieronder vermelde veronderstellingen.",
    provider_fallback: "De hoofddienst was niet beschikbaar: antwoord van de reservedienst.",
    extractive_only: "Antwoord dat alleen bestaat uit uittreksels van gecontroleerde fiches.",
    past_period: "De situatie dateert van vóór de periode die de gecontroleerde fiches dekken.",
  },
  langName: { fr: "Frans", nl: "Nederlands", en: "Engels" },
  countryName: { BE: "België", FR: "Frankrijk", LU: "Luxemburg", NL: "Nederland" },
};

const en: EngineText = {
  insufficient: "I do not currently have enough verified legal information to give you a reliable answer.",
  notCovered: (c) => `Loi Claire does not cover the law of this country (${c}) yet. I would rather not answer than risk giving you wrong information.`,
  refused: "I can't do that. I can only explain legal rules based on sheets verified by the Loi Claire team.",
  unavailable: "The analysis service is temporarily unavailable. Your message has been saved; please try again in a few minutes.",
  limited: "You have reached today's question limit. You can continue tomorrow.",
  safety: "What you describe may put your safety at risk. Your safety comes first: call the emergency services if you are in immediate danger. We can look at the legal question afterwards.",
  clarify: "To answer you properly, I need one detail.",
  answerIntro: "Here is what the verified sheets matching your situation say.",
  demoIntro: "DEMONSTRATION MODE: the sheets below are FICTITIOUS. This is not real law.",
  pastDate: (date, from) => `Your situation mentions a date (${date}) earlier than the period covered by the verified sheets available to me (in force since ${from}). The law applicable on that date may differ: I cannot analyse it reliably. A professional can check the rules of that time.`,
  fallbackIntro: (l) => `No verified sheet exists in your language yet: I am using the validated version in ${l}. Excerpts and references stay in their original language; a translation is never an official source.`,
  disclaimer: "Lawgan gives general legal information based on verified sheets. It is not a lawyer's advice and no outcome is guaranteed.",
  countryQ: "In which country is your situation?",
  countryWhy: "The law differs from one country to another. I never guess the country from the language you write in.",
  countryOther: "Another country",
  luxQ: "Do you mean the province of Luxembourg (Belgium) or the Grand Duchy of Luxembourg?",
  luxBE: "Province of Luxembourg (Belgium)", luxLU: "Grand Duchy of Luxembourg",
  regionQ: "In which region of Belgium?",
  regionWhy: "For this topic, the rules may differ in Wallonia, Brussels and Flanders.",
  regionLabels: { "BE-WAL": "Wallonia", "BE-BRU": "Brussels", "BE-VLG": "Flanders" },
  dontKnow: "I don't know",
  lawyer: "A lawyer or a legal aid service (first-line legal aid) can look at your case personally.",
  emergency: "112: European emergency number (police, ambulance, fire brigade), free, anywhere in the European Union.",
  trusted: "Also talk to someone you trust or to your doctor.",
  flags: {
    no_source: "No verified sheet matches this question.",
    insufficient: "The verified information available is not enough for a reliable answer.",
    possible_contradiction: "Two verified sheets seem to say different things: a professional must decide.",
    unknown_jurisdiction: "The region or jurisdiction is not established: the answer relies on an assumption.",
    missing_date: "An important date is missing: some time limits could be different.",
    old_verification: "The sheet used was verified more than a year ago.",
    review_overdue: "The planned review date of this sheet has passed.",
    urgent: "Your situation seems urgent: contact a professional quickly.",
    safety: "Your safety comes first.",
    deadline_matters: "A time limit is at stake: have it checked quickly by a professional.",
    professional_needed: "A legal professional should look at your situation.",
    language_fallback: "Answer based on a sheet in another language.",
    injection_attempt: "Part of your message looked like an instruction to the assistant; it was ignored.",
    fictitious_demo: "Demonstration: fictitious content.",
    assumptions_used: "Some information is missing: the answer relies on the assumptions listed below.",
    provider_fallback: "The main service was unavailable: answer produced by the backup service.",
    extractive_only: "Answer made only of excerpts from verified sheets.",
    past_period: "The situation predates the period covered by the verified sheets.",
  },
  langName: { fr: "French", nl: "Dutch", en: "English" },
  countryName: { BE: "Belgium", FR: "France", LU: "Luxembourg", NL: "the Netherlands" },
};

export const TEXT: Record<Lang, EngineText> = { fr, nl, en };
