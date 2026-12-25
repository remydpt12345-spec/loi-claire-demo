/**
 * Données de référence (idempotentes). Rien de juridique ici : uniquement l'organisation territoriale et
 * institutionnelle, de notoriété publique (Constitution belge, art. 1 à 5 ; codes ISO 3166-2:BE).
 * Libellés NL/EN à faire relire par un locuteur natif avant mise en production.
 */
type L = { fr: string; nl?: string; en?: string; de?: string };

export const LANGUAGES = [
  { code: "fr", name: "French", native_name: "Français", enabled: true, position: 1 },
  { code: "nl", name: "Dutch", native_name: "Nederlands", enabled: true, position: 2 },
  { code: "en", name: "English", native_name: "English", enabled: true, position: 3 },
  { code: "de", name: "German", native_name: "Deutsch", enabled: false, position: 4 },
  { code: "es", name: "Spanish", native_name: "Español", enabled: false, position: 5 },
  { code: "it", name: "Italian", native_name: "Italiano", enabled: false, position: 6 },
  { code: "pt", name: "Portuguese", native_name: "Português", enabled: false, position: 7 },
  { code: "lb", name: "Luxembourgish", native_name: "Lëtzebuergesch", enabled: false, position: 8 },
] as const;

export interface CountrySeed {
  iso2: string;
  names: L;
  default_language: string;
  languages: { code: string; official: boolean; enabled: boolean }[];
}

/** Aucun pays n'est actif au départ : l'activation exige des contenus publiés (contrôle en base). */
export const COUNTRIES: CountrySeed[] = [
  {
    iso2: "BE",
    names: { fr: "Belgique", nl: "België", en: "Belgium", de: "Belgien" },
    default_language: "fr",
    languages: [
      { code: "fr", official: true, enabled: true },
      { code: "nl", official: true, enabled: true },
      { code: "de", official: true, enabled: false },
      { code: "en", official: false, enabled: true },
    ],
  },
  {
    iso2: "FR",
    names: { fr: "France", nl: "Frankrijk", en: "France" },
    default_language: "fr",
    languages: [{ code: "fr", official: true, enabled: false }],
  },
  {
    iso2: "LU",
    names: { fr: "Luxembourg", nl: "Luxemburg", en: "Luxembourg" },
    default_language: "fr",
    languages: [
      { code: "fr", official: true, enabled: false },
      { code: "de", official: true, enabled: false },
      { code: "lb", official: true, enabled: false },
    ],
  },
  {
    iso2: "NL",
    names: { fr: "Pays-Bas", nl: "Nederland", en: "Netherlands" },
    default_language: "nl",
    languages: [{ code: "nl", official: true, enabled: false }],
  },
];

export interface TerritorySeed {
  code: string;
  kind: "region" | "province" | "language_area";
  names: L;
  parent?: string;
}

export const BE_TERRITORIES: TerritorySeed[] = [
  { code: "BE-WAL", kind: "region", names: { fr: "Wallonie", nl: "Wallonië", en: "Wallonia" } },
  { code: "BE-BRU", kind: "region", names: { fr: "Bruxelles-Capitale", nl: "Brussel-Hoofdstad", en: "Brussels-Capital" } },
  { code: "BE-VLG", kind: "region", names: { fr: "Flandre", nl: "Vlaanderen", en: "Flanders" } },
  { code: "BE-WBR", kind: "province", parent: "BE-WAL", names: { fr: "Brabant wallon", nl: "Waals-Brabant", en: "Walloon Brabant" } },
  { code: "BE-WHT", kind: "province", parent: "BE-WAL", names: { fr: "Hainaut", nl: "Henegouwen", en: "Hainaut" } },
  { code: "BE-WLG", kind: "province", parent: "BE-WAL", names: { fr: "Liège", nl: "Luik", en: "Liège" } },
  { code: "BE-WLX", kind: "province", parent: "BE-WAL", names: { fr: "Luxembourg", nl: "Luxemburg", en: "Luxembourg" } },
  { code: "BE-WNA", kind: "province", parent: "BE-WAL", names: { fr: "Namur", nl: "Namen", en: "Namur" } },
  { code: "BE-VAN", kind: "province", parent: "BE-VLG", names: { fr: "Anvers", nl: "Antwerpen", en: "Antwerp" } },
  { code: "BE-VLI", kind: "province", parent: "BE-VLG", names: { fr: "Limbourg", nl: "Limburg", en: "Limburg" } },
  { code: "BE-VOV", kind: "province", parent: "BE-VLG", names: { fr: "Flandre-Orientale", nl: "Oost-Vlaanderen", en: "East Flanders" } },
  { code: "BE-VBR", kind: "province", parent: "BE-VLG", names: { fr: "Brabant flamand", nl: "Vlaams-Brabant", en: "Flemish Brabant" } },
  { code: "BE-VWV", kind: "province", parent: "BE-VLG", names: { fr: "Flandre-Occidentale", nl: "West-Vlaanderen", en: "West Flanders" } },
  // Région de langue allemande (située en province de Liège) : code interne, pas de code ISO.
  { code: "BE-DG", kind: "language_area", parent: "BE-WLG", names: { fr: "Région de langue allemande", nl: "Duits taalgebied", en: "German-speaking area", de: "Deutsches Sprachgebiet" } },
];

export interface JurisdictionSeed {
  code: string;
  kind: "federal" | "regional" | "community";
  names: L;
  whole_country?: boolean;
  territories?: { code: string; note?: string }[];
}

export const BE_JURISDICTIONS: JurisdictionSeed[] = [
  { code: "BE-FED", kind: "federal", whole_country: true, names: { fr: "État fédéral", nl: "Federale Staat", en: "Federal State" } },
  { code: "BE-WAL-REG", kind: "regional", names: { fr: "Région wallonne", nl: "Waals Gewest", en: "Walloon Region" }, territories: [{ code: "BE-WAL" }] },
  { code: "BE-BRU-REG", kind: "regional", names: { fr: "Région de Bruxelles-Capitale", nl: "Brussels Hoofdstedelijk Gewest", en: "Brussels-Capital Region" }, territories: [{ code: "BE-BRU" }] },
  { code: "BE-VLG-REG", kind: "regional", names: { fr: "Région flamande", nl: "Vlaams Gewest", en: "Flemish Region" }, territories: [{ code: "BE-VLG" }] },
  {
    code: "BE-CFR", kind: "community",
    names: { fr: "Communauté française (Fédération Wallonie-Bruxelles)", nl: "Franse Gemeenschap", en: "French Community" },
    territories: [
      { code: "BE-WAL", note: "Région de langue française (hors région de langue allemande)" },
      { code: "BE-BRU", note: "Institutions francophones à Bruxelles" },
    ],
  },
  {
    code: "BE-VGM", kind: "community",
    names: { fr: "Communauté flamande", nl: "Vlaamse Gemeenschap", en: "Flemish Community" },
    territories: [{ code: "BE-VLG" }, { code: "BE-BRU", note: "Institutions néerlandophones à Bruxelles" }],
  },
  {
    code: "BE-DGM", kind: "community",
    names: { fr: "Communauté germanophone", nl: "Duitstalige Gemeenschap", en: "German-speaking Community", de: "Deutschsprachige Gemeinschaft" },
    territories: [{ code: "BE-DG" }],
  },
];

export const CATEGORIES: { slug: string; icon: string; names: L }[] = [
  { slug: "logement", icon: "house", names: { fr: "Logement", nl: "Wonen", en: "Housing" } },
  { slug: "travail", icon: "briefcase", names: { fr: "Travail", nl: "Werk", en: "Work" } },
  { slug: "famille", icon: "users", names: { fr: "Famille", nl: "Gezin", en: "Family" } },
  { slug: "consommation", icon: "shopping-cart", names: { fr: "Consommation", nl: "Consumentenzaken", en: "Consumer rights" } },
  { slug: "dettes", icon: "wallet", names: { fr: "Dettes", nl: "Schulden", en: "Debt" } },
  { slug: "justice", icon: "scale", names: { fr: "Justice", nl: "Justitie", en: "Justice" } },
  { slug: "administration", icon: "landmark", names: { fr: "Administration", nl: "Overheid", en: "Public administration" } },
  { slug: "assurances", icon: "shield-check", names: { fr: "Assurances", nl: "Verzekeringen", en: "Insurance" } },
  { slug: "immobilier", icon: "building", names: { fr: "Immobilier", nl: "Vastgoed", en: "Real estate" } },
  { slug: "circulation", icon: "car", names: { fr: "Circulation routière", nl: "Verkeer", en: "Road traffic" } },
  { slug: "succession", icon: "scroll-text", names: { fr: "Succession", nl: "Erfenis", en: "Inheritance" } },
  { slug: "entreprise", icon: "store", names: { fr: "Entreprise", nl: "Onderneming", en: "Business" } },
];
