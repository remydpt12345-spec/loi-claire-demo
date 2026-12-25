import { z } from "zod";

/**
 * Configuration de l'application, lue depuis les variables d'environnement et validée au démarrage.
 * Règle : aucun secret dans le dépôt. En local : fichier `.env` (ignoré par git) copié depuis `.env.example`.
 * En préproduction / production : gestionnaire de secrets de l'hébergeur.
 */
export const APP_ENVS = ["development", "test", "demonstration", "public_demo", "interactive_demo", "preproduction", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];
/**
 * Environnements hébergés (accessibles depuis internet) : règles strictes. `demonstration` reste sur un poste (atelier et
 * Lawgan de démonstration ouverts) ; `public_demo` est la démonstration en ligne : lecture seule, tout le reste fermé ;
 * `interactive_demo` est la démonstration en ligne UTILISABLE : comptes, atelier, administration et Lawgan ouverts, mais
 * chaque visiteur travaille dans sa propre copie jetable d'une base fictive (apps/demo-interactive).
 */
export const isHosted = (e: string) => e === "production" || e === "preproduction" || e === "public_demo" || e === "interactive_demo";
/** Nom de base accepté pour la démonstration publique (certains hébergeurs ajoutent un numéro : loi_claire_demo_1234). */
export const PUBLIC_DEMO_DATABASE = /_demo(_\d+)?$/;

const flag = (dflt: "true" | "false") => z.enum(["true", "false"]).default(dflt).transform((v) => v === "true");

const schema = z
  .object({
    APP_ENV: z.enum(APP_ENVS).default("development"),
    DATABASE_URL: z.string().url().refine((u) => u.startsWith("postgres://") || u.startsWith("postgresql://"), {
      message: "DATABASE_URL doit être une adresse PostgreSQL",
    }),
    /** Clé de chiffrement applicatif des champs sensibles : 32 octets en base64. */
    DATA_ENCRYPTION_KEY: z
      .string()
      .refine((k) => Buffer.from(k, "base64").length === 32, { message: "DATA_ENCRYPTION_KEY doit faire 32 octets (base64)" }),
    /** URL publique du site (sert aux liens canoniques et aux e-mails). */
    PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
    /**
     * Indexation par les moteurs de recherche. Désactivée par défaut : la plateforme n'est pas lancée.
     * Ne peut être activée qu'en production (une préproduction ou un poste de développement ne doit jamais être indexé).
     */
    SITE_INDEXING: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /**
     * Qui peut entrer : `public` (tout le monde) ou `private_beta` (comptes invités et équipe seulement).
     * Hébergé, la valeur par défaut est la bêta privée ; `public` exige la décision PUBLIC_OPENING_APPROVED.
     */
    SITE_ACCESS: z.enum(["public", "private_beta"]).optional(),
    PUBLIC_OPENING_APPROVED: flag("false"),
    /** Nombre maximal d'accès bêta ouverts en même temps, et durée d'un accès en jours. */
    BETA_MAX_TESTERS: z.coerce.number().int().min(1).max(500).default(30),
    BETA_ACCESS_DAYS: z.coerce.number().int().min(1).max(365).default(60),
    /**
     * En-tête qui porte la vraie adresse du visiteur, ÉCRIT PAR LE SERVEUR WEB (Caddy, Nginx : `x-real-ip` ; Cloudflare :
     * `cf-connecting-ip`). Obligatoire hébergé : sinon les protections contre les essais répétés se contournent.
     */
    CLIENT_IP_HEADER: z.enum(["x-forwarded-for", "x-real-ip", "cf-connecting-ip"]).default("x-forwarded-for"),
    /** Site et base sur le même serveur : autorise une base « localhost » hors développement. */
    DATABASE_SAME_SERVER: flag("false"),
    /** Lawgan : coupure générale. Désactivé tant que des contenus validés et l'évaluation ne sont pas en place. */
    LAWGAN_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /**
     * Décision humaine d'ouverture de Lawgan hors développement. Tant qu'elle n'est pas prise (corpus validé suffisant,
     * banc de contrôle réussi, textes légaux relus — voir docs/lancement), Lawgan ne peut pas être ouvert en
     * préproduction ni en production, même avec LAWGAN_ENABLED=true : la configuration refuse de démarrer.
     */
    LAWGAN_OPENING_APPROVED: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /**
     * Seuil de corpus : Lawgan reste fermé tant que le nombre de fiches publiées, validées et FIABLES aujourd'hui
     * (source officielle en vigueur, révision à jour, aucune alerte bloquante) est inférieur à ce nombre.
     * Hors développement, il doit être fixé explicitement par une décision humaine (aucune valeur par défaut).
     */
    LAWGAN_MIN_FICHES: z.coerce.number().int().min(1).max(100000).optional(),
    /** Budget mensuel des appels IA, en dollars US (décision de direction : 50 $ en bêta). */
    AI_MONTHLY_BUDGET_USD: z.coerce.number().nonnegative().max(10_000).default(50),
    /** Clé secrète de l'authentification (signature des cookies, chiffrement du second facteur, empreintes HMAC). */
    BETTER_AUTH_SECRET: z.string().min(32, { message: "BETTER_AUTH_SECRET doit faire au moins 32 caractères" }),
    /**
     * Fournisseur d'e-mails. `dev_outbox` : boîte locale (développement/test seulement) ; `disabled` : aucun envoi
     * (les parcours qui exigent un e-mail échouent honnêtement). Un fournisseur réel s'ajoute derrière l'interface
     * `EmailSender` (voir docs/technique/emails.md).
     */
    EMAIL_PROVIDER: z.enum(["dev_outbox", "disabled", "smtp"]).default("disabled"),
    EMAIL_FROM: z.string().default("Loi Claire <no-reply@loi-claire.invalid>"),
    /** Adresse réellement lue par une personne : les messages de sécurité invitent à répondre. */
    EMAIL_REPLY_TO: z.string().email().optional(),
    /** Serveur SMTP du fournisseur (tous en proposent un). Chiffrement toujours exigé. */
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    /** Plafond d'envois par heure, tous destinataires confondus (dépense, réputation du domaine). */
    EMAIL_HOURLY_LIMIT: z.coerce.number().int().min(1).max(100000).default(200),
    /** Destinataire des alertes techniques (`exploitation.sh verifier --alerter`). */
    OPS_ALERT_EMAIL: z.string().email().optional(),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    MISTRAL_API_KEY: z.string().min(1).optional(),
    /**
     * Lawgan (lot 6). Fournisseur du modèle de langage : `none` (défaut) = AUCUN appel payant ; Lawgan répond alors
     * uniquement par extraits vérifiés des fiches validées (mode « extractif », coût nul). `anthropic` (principal) ou
     * `mistral` (secondaire) exigent la clé correspondante et un budget mensuel strictement positif.
     */
    LAWGAN_PROVIDER: z.enum(["none", "anthropic", "mistral"]).default("none"),
    LAWGAN_FALLBACK_PROVIDER: z.enum(["none", "anthropic", "mistral"]).default("none"),
    LAWGAN_MODEL: z.string().min(1).max(80).optional(),
    LAWGAN_FALLBACK_MODEL: z.string().min(1).max(80).optional(),
    /** Niveau d'effort du modèle principal (contrôle la profondeur de raisonnement et la dépense). */
    LAWGAN_EFFORT: z.enum(["low", "medium", "high"]).default("medium"),
    /** Prix d'un modèle absent de la table interne, en $ par million de jetons : {"modele":[entree,sortie]}. */
    LAWGAN_PRICES: z.string().optional(),
    LAWGAN_USER_DAILY_LIMIT: z.coerce.number().int().min(0).max(1000).default(30),
    LAWGAN_ANON_DAILY_LIMIT: z.coerce.number().int().min(0).max(1000).default(10),
    LAWGAN_MINUTE_LIMIT: z.coerce.number().int().min(1).max(600).default(20),
    /** Conversations sans compte (conservées 24 h, jamais exportées ni réutilisées). */
    LAWGAN_ALLOW_ANONYMOUS: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
    /** Mode démonstration (corpus FICTIF) : interdit en préproduction et en production. */
    LAWGAN_DEMO: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
    /** Aperçu de démonstration (base *_demo, données FICTIVES) : bandeau sur chaque page ; interdit en préproduction et production. */
    DEMO_PREVIEW: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
    /** Démonstration publique : qui la publie, comment le joindre, qui l'héberge (mentions légales et page contact). */
    DEMO_PUBLISHER: z.string().trim().min(2).max(200).optional(),
    DEMO_CONTACT_EMAIL: z.string().email().optional(),
    DEMO_HOST: z.string().trim().min(2).max(300).optional(),
  })
  .superRefine((env, ctx) => {
    const strict = isHosted(env.APP_ENV);
    const add = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(env.PUBLIC_SITE_URL).hostname);
    const publicDemo = env.APP_ENV === "public_demo";
    const interactive = env.APP_ENV === "interactive_demo";
    // Seule exception : la répétition de la démonstration publique sur un poste (localhost), avec les vrais verrous.
    if (strict && env.PUBLIC_SITE_URL.startsWith("http://") && !((publicDemo || interactive) && local)) {
      ctx.addIssue({ code: "custom", path: ["PUBLIC_SITE_URL"], message: "HTTPS obligatoire hors développement" });
    }
    if (env.SITE_ACCESS === "public" && env.APP_ENV === "preproduction") add("SITE_ACCESS", "La préproduction n'est jamais publique");
    if (env.SITE_ACCESS === "public" && env.APP_ENV === "production" && !env.PUBLIC_OPENING_APPROVED) {
      add("SITE_ACCESS", "L'ouverture au public exige la décision écrite PUBLIC_OPENING_APPROVED=true (voir docs/lancement/conditions-de-mise-en-service.md)");
    }
    if (env.SITE_INDEXING && strict && env.SITE_ACCESS !== "public") add("SITE_INDEXING", "Aucune indexation tant que le site est en bêta privée");
    if (strict && env.CLIENT_IP_HEADER === "x-forwarded-for") {
      add("CLIENT_IP_HEADER", "Hébergé, indiquer x-real-ip ou cf-connecting-ip (en-tête écrit par le serveur web, voir docs/exploitation/10)");
    }
    if (env.APP_ENV === "demonstration") {
      if (!local) add("PUBLIC_SITE_URL", "La démonstration tourne sur un poste (localhost), jamais sur internet");
      if (!/_demo$/.test(new URL(env.DATABASE_URL).pathname)) add("DATABASE_URL", "La démonstration exige une base dont le nom finit par _demo");
      if (!env.DEMO_PREVIEW) add("DEMO_PREVIEW", "La démonstration affiche toujours son bandeau : DEMO_PREVIEW=true");
      if (env.EMAIL_PROVIDER === "smtp") add("EMAIL_PROVIDER", "La démonstration n'envoie jamais de vrai e-mail");
    } else if (publicDemo) {
      for (const k of ["DEMO_PUBLISHER", "DEMO_CONTACT_EMAIL", "DEMO_HOST"] as const) {
        if (!local && !env[k]) add(k, "En ligne, la démonstration doit dire qui la publie, comment le joindre et qui l'héberge");
      }
      // Une démonstration en ligne ne peut RIEN ouvrir : chaque réglage qui ouvrirait un vrai service empêche le démarrage.
      if (!PUBLIC_DEMO_DATABASE.test(new URL(env.DATABASE_URL).pathname)) add("DATABASE_URL", "La démonstration publique exige sa propre base, dont le nom finit par _demo");
      if (!env.DEMO_PREVIEW) add("DEMO_PREVIEW", "La démonstration affiche toujours son bandeau : DEMO_PREVIEW=true");
      if (env.EMAIL_PROVIDER !== "disabled") add("EMAIL_PROVIDER", "La démonstration publique n'envoie aucun e-mail : EMAIL_PROVIDER=disabled");
      if (env.LAWGAN_ENABLED || env.LAWGAN_OPENING_APPROVED) add("LAWGAN_ENABLED", "Lawgan reste fermé dans la démonstration publique, sans exception");
      if (env.LAWGAN_PROVIDER !== "none" || env.LAWGAN_FALLBACK_PROVIDER !== "none") add("LAWGAN_PROVIDER", "Aucune IA dans la démonstration publique");
      if (env.ANTHROPIC_API_KEY || env.MISTRAL_API_KEY) add("ANTHROPIC_API_KEY", "Aucune clé d'IA ne doit se trouver sur le serveur de démonstration");
      if (env.SITE_ACCESS === "private_beta") add("SITE_ACCESS", "La démonstration publique n'a pas de comptes : pas de bêta privée ici");
      if (env.PUBLIC_OPENING_APPROVED) add("PUBLIC_OPENING_APPROVED", "Cette décision concerne le vrai service, jamais la démonstration");
    } else if (interactive) {
      // Tout est utilisable, rien n'est réel : base fictive, e-mails simulés, aucune IA, aucune clé, personne identifiée.
      for (const k of ["DEMO_PUBLISHER", "DEMO_CONTACT_EMAIL", "DEMO_HOST"] as const) {
        if (!local && !env[k]) add(k, "En ligne, la démonstration doit dire qui la publie, comment le joindre et qui l'héberge");
      }
      if (!PUBLIC_DEMO_DATABASE.test(new URL(env.DATABASE_URL).pathname)) add("DATABASE_URL", "La démonstration interactive exige sa propre base, dont le nom finit par _demo");
      if (!env.DEMO_PREVIEW) add("DEMO_PREVIEW", "La démonstration affiche toujours son bandeau : DEMO_PREVIEW=true");
      if (env.EMAIL_PROVIDER !== "dev_outbox") add("EMAIL_PROVIDER", "La démonstration interactive simule les e-mails : EMAIL_PROVIDER=dev_outbox, jamais un vrai envoi");
      if (env.SMTP_HOST || env.SMTP_PASSWORD) add("SMTP_HOST", "Aucun accès à un vrai service d'e-mail sur le serveur de démonstration");
      if (!env.LAWGAN_DEMO) add("LAWGAN_DEMO", "Lawgan ne fonctionne ici que sur le corpus fictif : LAWGAN_DEMO=true");
      if (env.LAWGAN_OPENING_APPROVED) add("LAWGAN_OPENING_APPROVED", "Cette décision concerne le vrai Lawgan, jamais la démonstration");
      if (env.LAWGAN_PROVIDER !== "none" || env.LAWGAN_FALLBACK_PROVIDER !== "none") add("LAWGAN_PROVIDER", "Aucune IA connectée dans la démonstration interactive");
      if (env.ANTHROPIC_API_KEY || env.MISTRAL_API_KEY) add("ANTHROPIC_API_KEY", "Aucune clé d'IA ne doit se trouver sur le serveur de démonstration");
      if (env.SITE_ACCESS === "private_beta") add("SITE_ACCESS", "La démonstration interactive s'ouvre sans invitation : pas de bêta privée ici");
      if (env.PUBLIC_OPENING_APPROVED) add("PUBLIC_OPENING_APPROVED", "Cette décision concerne le vrai service, jamais la démonstration");
    } else if (env.DEMO_PREVIEW) {
      add("DEMO_PREVIEW", "L'aperçu de démonstration exige APP_ENV=demonstration, public_demo ou interactive_demo : il est interdit ailleurs");
    }
    if (env.EMAIL_PROVIDER === "smtp") {
      for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_REPLY_TO"] as const) if (!env[k]) add(k, `${k} est obligatoire avec EMAIL_PROVIDER=smtp`);
      if (![465, 587, 2465, 2587].includes(env.SMTP_PORT)) add("SMTP_PORT", "Ports chiffrés seulement : 465, 587, 2465 ou 2587");
      if (/\.invalid>?$/.test(env.EMAIL_FROM)) add("EMAIL_FROM", "Indiquer une vraie adresse d'expédition du domaine");
    }
    if (env.SITE_INDEXING && env.APP_ENV !== "production") {
      ctx.addIssue({ code: "custom", path: ["SITE_INDEXING"], message: "L'indexation n'est autorisée qu'en production" });
    }
    if (strict && !interactive && env.EMAIL_PROVIDER === "dev_outbox") {
      ctx.addIssue({ code: "custom", path: ["EMAIL_PROVIDER"], message: "La boîte d'envoi locale est interdite hors développement" });
    }
    if (strict && !interactive && env.LAWGAN_ENABLED && !env.LAWGAN_OPENING_APPROVED) {
      ctx.addIssue({ code: "custom", path: ["LAWGAN_ENABLED"], message: "Lawgan reste fermé hors développement tant que LAWGAN_OPENING_APPROVED n'est pas décidé (voir docs/lancement)" });
    }
    if (strict && !interactive && env.LAWGAN_ENABLED && env.LAWGAN_MIN_FICHES === undefined) {
      ctx.addIssue({ code: "custom", path: ["LAWGAN_MIN_FICHES"], message: "Hors développement, le seuil de corpus de Lawgan doit être fixé par une décision humaine" });
    }
    if (strict && !interactive && env.LAWGAN_DEMO) {
      ctx.addIssue({ code: "custom", path: ["LAWGAN_DEMO"], message: "Le mode démonstration de Lawgan est interdit hors développement et test" });
    }
    for (const [key, provider] of [["LAWGAN_PROVIDER", env.LAWGAN_PROVIDER], ["LAWGAN_FALLBACK_PROVIDER", env.LAWGAN_FALLBACK_PROVIDER]] as const) {
      if (provider === "anthropic" && !env.ANTHROPIC_API_KEY) ctx.addIssue({ code: "custom", path: [key], message: "Fournisseur anthropic sans ANTHROPIC_API_KEY" });
      if (provider === "mistral" && !env.MISTRAL_API_KEY) ctx.addIssue({ code: "custom", path: [key], message: "Fournisseur mistral sans MISTRAL_API_KEY" });
      if (provider !== "none" && env.AI_MONTHLY_BUDGET_USD <= 0) ctx.addIssue({ code: "custom", path: [key], message: "Un fournisseur payant exige AI_MONTHLY_BUDGET_USD > 0" });
    }
    if (env.LAWGAN_PRICES) {
      try {
        const p = JSON.parse(env.LAWGAN_PRICES) as unknown;
        const ok = p && typeof p === "object" && Object.values(p).every((v) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && n >= 0));
        if (!ok) throw new Error();
      } catch {
        ctx.addIssue({ code: "custom", path: ["LAWGAN_PRICES"], message: "LAWGAN_PRICES doit être un objet JSON {\"modele\":[entree,sortie]}" });
      }
    }
    if (strict && /dev-only/.test(env.DATABASE_URL)) add("DATABASE_URL", "Mot de passe de développement interdit hors développement");
    if (strict && !env.DATABASE_SAME_SERVER && /localhost|127\.0\.0\.1/.test(env.DATABASE_URL)) {
      add("DATABASE_URL", "Base locale interdite hors développement (même serveur que le site : DATABASE_SAME_SERVER=true)");
    }
  })
  .transform((env) => ({ ...env, SITE_ACCESS: env.SITE_ACCESS ?? (isHosted(env.APP_ENV) && env.APP_ENV !== "public_demo" && env.APP_ENV !== "interactive_demo" ? "private_beta" as const : "public" as const) }));

export type Env = z.infer<typeof schema>;

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Configuration invalide :\n- ${issues.join("\n- ")}`);
    this.name = "EnvError";
  }
}

/** Valide un ensemble de variables. Le message d'erreur ne contient jamais la valeur d'un secret. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvError(result.error.issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`));
  }
  return result.data;
}

let cached: Env | undefined;
/** Configuration du processus courant (mise en cache). */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
