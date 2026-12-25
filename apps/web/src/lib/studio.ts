import "server-only";
import { activeGrants, mfaSetupRequired } from "@loi-claire/auth";
import { lawganAccess } from "./lawgan-admin";
import { countriesTouched, networkAccess, type Ctx } from "@loi-claire/editorial";
import { isLocale, messages, studioMessages, type Locale, type StudioMessages } from "@/i18n";
import { lc } from "./auth";
import { pageSetup, requireUser } from "./page";
import { studioHref } from "./routes";

/** Rôles éditoriaux : ceux qui lisent les versions non publiées. */
const EDITORIAL = "content.read_unpublished";

/**
 * Début de toute page de l'atelier : session obligatoire, rôles relus en base, second facteur exigé.
 * Le contrôle fin (pays, juridictions, statut) est refait par le service à chaque lecture et chaque action.
 */
export async function studioSetup(params: Promise<{ locale: string }>, path: string[] = []) {
  const { locale, t } = await pageSetup(params);
  const s = studioMessages(locale);
  const me = await requireUser(locale, studioHref(locale, ...path));
  const editorial = me.principal.grants.some((g) => g.permissions.has(EDITORIAL));
  const state: "ok" | "mfa" | "forbidden" = editorial && mfaSetupRequired(me.principal)
    ? "mfa"
    : activeGrants(me.principal).some((g) => g.permissions.has(EDITORIAL)) ? "ok" : "forbidden";
  const ctx: Ctx = { sql: lc().sql, principal: me.principal, audit: lc().audit };
  const net = networkAccess(ctx);
  const ok = state === "ok";
  const touches = (p: "sources.manage" | "content.validate" | "content.publish") => { const c = countriesTouched(me.principal, p); return c === "all" || c.length > 0; };
  const access = {
    editorial: ok, read: net.read, assign: net.assign, lawgan: lawganAccess(me.principal).state === "ok",
    // Affichage du menu seulement : chaque page et chaque action revérifient le droit côté serveur.
    organisms: ok && (touches("sources.manage") || touches("content.validate") || touches("content.publish")),
    audit: !mfaSetupRequired(me.principal) && countriesTouched(me.principal, "audit.read") === "all",
  };
  return { locale, t, s, me, ctx, state, access };
}

export type StudioSetup = Awaited<ReturnType<typeof studioSetup>>;

/** Libellé d'un champ multilingue de la base (noms de pays, juridictions…). */
export const label = (names: Record<string, string> | null | undefined, locale: Locale) => names?.[locale] ?? names?.fr ?? "";

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));
}

export { messages };

/** Titre d'onglet d'une page de l'atelier, dans la langue de la page. */
export const studioMeta = (pick: (s: StudioMessages) => string) =>
  async ({ params }: { params: Promise<{ locale: string }> }) => {
    const { locale } = await params;
    return { title: pick(studioMessages(isLocale(locale) ? locale : "fr")), robots: { index: false, follow: false } };
  };

/** Date (AAAA-MM-JJ) dans `days` jours : borne maximale des champs date (échéance, validité d'une vérification). */
export function dateIn(days: number): string {
  return new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
}
