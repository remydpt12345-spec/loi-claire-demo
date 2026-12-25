/**
 * Adresses des pages, traduites par langue (ex. /fr/bibliotheque, /nl/bibliotheek, /en/library).
 * En interne, chaque page vit sous son chemin français (dossiers de `app/[locale]`) : le proxy réécrit
 * l'adresse traduite vers ce chemin. Les liens sont toujours produits par `href()` (jamais écrits à la main).
 */
export type Locale = "fr" | "nl" | "en";

export const ROUTES = {
  home: { fr: "", nl: "", en: "" },
  rights: { fr: "comprendre-mes-droits", nl: "mijn-rechten-begrijpen", en: "understand-your-rights" },
  library: { fr: "bibliotheque", nl: "bibliotheek", en: "library" },
  lawgan: { fr: "lawgan", nl: "lawgan", en: "lawgan" },
  documents: { fr: "documents-et-demarches", nl: "documenten-en-procedures", en: "documents-and-procedures" },
  professionals: { fr: "professionnels-et-organismes", nl: "professionals-en-instanties", en: "professionals-and-organisations" },
  about: { fr: "a-propos", nl: "over-ons", en: "about" },
  method: { fr: "methode-et-sources", nl: "methode-en-bronnen", en: "method-and-sources" },
  contact: { fr: "contact", nl: "contact", en: "contact" },
  faq: { fr: "faq", nl: "veelgestelde-vragen", en: "faq" },
  terms: { fr: "conditions", nl: "gebruiksvoorwaarden", en: "terms" },
  privacy: { fr: "confidentialite", nl: "privacybeleid", en: "privacy" },
  legalNotice: { fr: "mentions-legales", nl: "juridische-informatie", en: "legal-notice" },
  signIn: { fr: "connexion", nl: "aanmelden", en: "sign-in" },
  signUp: { fr: "inscription", nl: "registreren", en: "sign-up" },
  verify: { fr: "verifier-email", nl: "e-mail-bevestigen", en: "verify-email" },
  forgot: { fr: "mot-de-passe-oublie", nl: "wachtwoord-vergeten", en: "forgot-password" },
  reset: { fr: "reinitialiser", nl: "wachtwoord-herstellen", en: "reset-password" },
  account: { fr: "compte", nl: "account", en: "account" },
  admin: { fr: "admin", nl: "beheer", en: "admin" },
  demo: { fr: "demonstration", nl: "demonstratie", en: "demonstration" },
  studio: { fr: "atelier", nl: "redactie", en: "studio" },
} as const;

export const ACCOUNT_SUB = {
  security: { fr: "securite", nl: "beveiliging", en: "security" },
  sessions: { fr: "sessions", nl: "sessies", en: "sessions" },
  mfa: { fr: "double-authentification", nl: "tweestapsverificatie", en: "two-step-verification" },
  data: { fr: "donnees", nl: "gegevens", en: "data" },
} as const;

export type RouteKey = keyof typeof ROUTES;
export type AccountSub = keyof typeof ACCOUNT_SUB;

/** Pages publiques indexables (plan du site, alternatives hreflang). */
export const PUBLIC_ROUTES: RouteKey[] = [
  "home", "rights", "library", "lawgan", "documents", "professionals", "about", "method", "contact", "faq",
  "terms", "privacy", "legalNotice",
];

export function href(locale: Locale, key: RouteKey, ...rest: string[]): string {
  const seg = ROUTES[key][locale];
  const tail = rest.filter(Boolean).map(encodeURIComponent).join("/");
  return `/${locale}${seg ? `/${seg}` : ""}${tail ? `/${tail}` : ""}`;
}

export function accountHref(locale: Locale, sub?: AccountSub): string {
  return href(locale, "account") + (sub ? `/${ACCOUNT_SUB[sub][locale]}` : "");
}

/** Atelier éditorial (outil interne, jamais indexé) : /fr/atelier/fiche/<id>, /nl/redactie/versie… (sous-chemins internes). */
export function studioHref(locale: Locale, ...rest: string[]): string {
  return href(locale, "studio", ...rest);
}

export function libraryEntryHref(locale: Locale, countryIso2: string, slug: string): string {
  return href(locale, "library", countryIso2.toLowerCase(), slug);
}

const FIRST: Record<Locale, Map<string, string>> = { fr: new Map(), nl: new Map(), en: new Map() };
const SUB: Record<Locale, Map<string, string>> = { fr: new Map(), nl: new Map(), en: new Map() };
for (const l of ["fr", "nl", "en"] as const) {
  for (const r of Object.values(ROUTES)) if (r[l]) FIRST[l].set(r[l], r.fr);
  for (const r of Object.values(ACCOUNT_SUB)) SUB[l].set(r[l], r.fr);
}

/** Adresse traduite → chemin interne (français). Renvoie null si rien n'est à réécrire. */
export function toInternal(pathname: string): string | null {
  const parts = pathname.split("/");
  const locale = parts[1] as Locale;
  if (locale !== "nl" && locale !== "en") return null;
  const first = parts[2];
  if (!first) return null;
  const mapped = FIRST[locale].get(first);
  if (!mapped || mapped === first) {
    if (!(mapped === "compte" && parts[3])) return null;
  }
  const out = [...parts];
  if (mapped) out[2] = mapped;
  if (mapped === "compte" && parts[3]) out[3] = SUB[locale].get(parts[3]) ?? parts[3];
  const result = out.join("/");
  return result === pathname ? null : result;
}

/** Même page dans une autre langue (pour le sélecteur de langue). */
export function switchLocale(pathname: string, target: Locale): string {
  const parts = pathname.split("/");
  const from = parts[1] as Locale;
  if (!["fr", "nl", "en"].includes(from)) return `/${target}`;
  const internal = toInternal(pathname) ?? pathname;
  const ip = internal.split("/");
  const key = (Object.keys(ROUTES) as RouteKey[]).find((k) => ROUTES[k].fr === ip[2] && ip[2]);
  const out = [`/${target}`];
  if (key) out.push(ROUTES[key][target]);
  else if (ip[2]) out.push(ip[2]);
  if (ip[3]) {
    const sub = key === "account" ? (Object.values(ACCOUNT_SUB).find((s) => s.fr === ip[3])?.[target] ?? ip[3]) : ip[3];
    out.push(sub, ...ip.slice(4));
  }
  return out.join("/").replace(/\/+$/, "") || `/${target}`;
}
