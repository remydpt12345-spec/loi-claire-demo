import { DEMO, overlay, type DemoMessages } from "./demo";
import { INTERACTIVE, type InteractiveMessages } from "./interactive";
import { en } from "./en";
import { fr, type Messages } from "./fr";
import { nl } from "./nl";

export const LOCALES = ["fr", "nl", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export type { Messages };

const DICTS: Record<Locale, Messages> = { fr, nl, en };

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** Démonstration publique : lu à l'exécution, côté serveur (dans le navigateur, la variable n'existe pas). */
const publicDemo = () => process.env.APP_ENV === "public_demo";
const interactiveDemo = () => process.env.APP_ENV === "interactive_demo";
const demoCache = new Map<string, unknown>();
function cachedOverlay<T>(key: string, make: () => T): T {
  if (!demoCache.has(key)) demoCache.set(key, make());
  return demoCache.get(key) as T;
}

export function messages(locale: Locale): Messages {
  if (publicDemo()) return cachedOverlay(`ui-${locale}`, () => overlay(DICTS[locale], DEMO[locale].ui));
  if (interactiveDemo()) return cachedOverlay(`ui-i-${locale}`, () => overlay(DICTS[locale], INTERACTIVE[locale].ui));
  return DICTS[locale];
}

/** Toutes les langues ont exactement les mêmes clés (vérifié par test). */
export const _dictsForTest = DICTS;

import { siteEn } from "./site-en";
import { siteFr, type SiteMessages } from "./site-fr";
import { siteNl } from "./site-nl";
export type { SiteMessages };
const SITE: Record<Locale, SiteMessages> = { fr: siteFr, nl: siteNl, en: siteEn };
export function siteMessages(locale: Locale): SiteMessages {
  if (publicDemo()) return cachedOverlay(`site-${locale}`, () => overlay(SITE[locale], DEMO[locale].site));
  if (interactiveDemo()) return cachedOverlay(`site-i-${locale}`, () => overlay(overlay(SITE[locale], DEMO[locale].site), INTERACTIVE[locale].site));
  return SITE[locale];
}
export const _siteDictsForTest = SITE;

import { studioEn } from "./studio-en";
import { studioFr, type StudioMessages } from "./studio-fr";
import { studioNl } from "./studio-nl";
export type { StudioMessages };
const STUDIO: Record<Locale, StudioMessages> = { fr: studioFr, nl: studioNl, en: studioEn };
export function studioMessages(locale: Locale): StudioMessages {
  return STUDIO[locale];
}
export const _studioDictsForTest = STUDIO;

import { networkEn } from "./network-en";
import { networkFr, type NetworkMessages } from "./network-fr";
import { networkNl } from "./network-nl";
export type { NetworkMessages };
const NETWORK: Record<Locale, NetworkMessages> = { fr: networkFr, nl: networkNl, en: networkEn };
export function networkMessages(locale: Locale): NetworkMessages {
  return NETWORK[locale];
}
export const _networkDictsForTest = NETWORK;

import { lawganEn } from "./lawgan-en";
import { lawganFr, type LawganMessages } from "./lawgan-fr";
import { lawganNl } from "./lawgan-nl";
export type { LawganMessages };
const LAWGAN: Record<Locale, LawganMessages> = { fr: lawganFr, nl: lawganNl, en: lawganEn };
export function lawganMessages(locale: Locale): LawganMessages {
  if (interactiveDemo()) return cachedOverlay(`lawgan-i-${locale}`, () => overlay(LAWGAN[locale], INTERACTIVE[locale].lawgan));
  return LAWGAN[locale];
}
export const _lawganDictsForTest = LAWGAN;

import { workshopEn } from "./workshop-en";
import { workshopFr, type WorkshopMessages } from "./workshop-fr";
import { workshopNl } from "./workshop-nl";
export type { WorkshopMessages };
const WORKSHOP: Record<Locale, WorkshopMessages> = { fr: workshopFr, nl: workshopNl, en: workshopEn };
export function workshopMessages(locale: Locale): WorkshopMessages {
  return WORKSHOP[locale];
}
export const _workshopDictsForTest = WORKSHOP;

import { juristEn } from "./jurist-en";
import { juristFr, type JuristMessages } from "./jurist-fr";
import { juristNl } from "./jurist-nl";
export type { JuristMessages };
const JURIST: Record<Locale, JuristMessages> = { fr: juristFr, nl: juristNl, en: juristEn };
export function juristMessages(locale: Locale): JuristMessages {
  return JURIST[locale];
}
export const _juristDictsForTest = JURIST;

import { opsEn } from "./ops-en";
import { opsFr, type OpsMessages } from "./ops-fr";
import { opsNl } from "./ops-nl";
export type { OpsMessages };
const OPS: Record<Locale, OpsMessages> = { fr: opsFr, nl: opsNl, en: opsEn };
export function opsMessages(locale: Locale): OpsMessages {
  return OPS[locale];
}
export const _opsDictsForTest = OPS;

export type { DemoMessages, InteractiveMessages };
/** Textes propres à la démonstration publique. */
export const demoMessages = (locale: Locale): DemoMessages => DEMO[locale];
/** Textes propres à la démonstration interactive. */
export const interactiveMessages = (locale: Locale): InteractiveMessages => INTERACTIVE[locale];
export const _interactiveForTest = INTERACTIVE;
