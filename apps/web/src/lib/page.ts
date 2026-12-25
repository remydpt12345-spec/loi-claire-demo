import "server-only";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { isLocale, messages, type Locale, type Messages } from "@/i18n";
import { current } from "./auth";
import { href, accountHref } from "@/lib/routes";

/** Début de toute page localisée : rendu dynamique (nonce CSP), langue validée, textes chargés. */
export async function pageSetup(params: Promise<{ locale: string }>) {
  await connection();
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { locale: locale as Locale, t: messages(locale) };
}

/** Page privée : sans session valide, redirection vers la connexion (retour prévu, chemin interne seulement). */
export async function requireUser(locale: Locale, next: string) {
  const me = await current();
  if (!me) redirect(`${href(locale, "signIn")}?suite=${encodeURIComponent(next)}`);
  return me;
}

/** N'accepte qu'un chemin interne à la langue courante (pas de redirection ouverte vers un autre site). */
export function safeNext(locale: Locale, raw: unknown): string {
  return typeof raw === "string" && new RegExp(`^/${locale}(/[a-z0-9-]*)*$`).test(raw) ? raw : accountHref(locale);
}

/** Titre de l'onglet dans la langue de la page. */
export const metaTitle = (pick: (t: Messages) => string, extra: Metadata = {}) =>
  async ({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> => {
    const { locale } = await params;
    return { ...extra, title: pick(messages(isLocale(locale) ? locale : "fr")) };
  };
