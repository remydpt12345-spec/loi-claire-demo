import type { Sql } from "@loi-claire/db";
import type { EmailSender, SendResult } from "./sender";
import { renderEmail, type Locale, type TemplateKey } from "./templates";

export interface SendTemplatedInput {
  userId: string | null;
  to: string;
  template: TemplateKey;
  locale: Locale;
  url?: string;
  /** Lignes ajoutées au corps (alertes techniques). Jamais de donnée personnelle. */
  details?: string[];
}

/**
 * Protection contre l'inondation d'une boîte : au-delà de ce nombre d'e-mails du même modèle pour le même compte dans
 * l'heure, plus rien ne part (les limites par adresse IP ne suffisent pas si l'attaquant change d'adresse).
 */
export const RECIPIENT_LIMIT = { perTemplatePerHour: 5 };
/** Nouveaux essais après une panne passagère du fournisseur. */
export const RETRY_DELAYS_MS = [5_000, 60_000];
const MAX_PENDING = 200;

const pending = new Map<string, number>();
const inFlight = new Set<Promise<boolean>>();
const wait = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms).unref?.(); });

/**
 * Envoie un e-mail transactionnel et consigne le résultat SANS adresse ni contenu (private.email_deliveries).
 * Fournisseur réel : l'envoi se fait en arrière-plan. La réponse du site ne dépend donc pas du temps d'envoi, qui
 * révélerait si une adresse a un compte. Un arrêt du serveur pendant un envoi le perd : la personne peut le redemander.
 * Retourne true si le fournisseur a accepté (envoi direct) ou si l'envoi est pris en charge (arrière-plan).
 */
export async function sendTemplated(sql: Sql, sender: EmailSender, input: SendTemplatedInput, opts: { direct?: boolean; retryDelays?: number[] } = {}): Promise<boolean> {
  if (!sender.background || opts.direct) return deliver(sql, sender, input, opts.direct ? [] : opts.retryDelays ?? []);
  if (inFlight.size >= MAX_PENDING) { await record(sql, sender, input, { accepted: false, errorCode: "queue_full" }, 0); return false; }
  const p = deliver(sql, sender, input, opts.retryDelays ?? RETRY_DELAYS_MS)
    .catch((e) => { console.error(`[email] échec : ${(e as Error).name}`); return false; })
    .finally(() => inFlight.delete(p));
  inFlight.add(p);
  return true;
}

/** Attend la fin des envois en cours (tests, arrêt propre). */
export async function flushEmails(): Promise<void> { await Promise.all([...inFlight]); }

async function deliver(sql: Sql, sender: EmailSender, input: SendTemplatedInput, delays: number[]): Promise<boolean> {
  const key = `${input.userId}:${input.template}`;
  // Compté avant toute attente : des demandes simultanées ne passent pas ensemble sous la limite.
  const already = pending.get(key) ?? 0;
  const allPending = [...pending.values()].reduce((a, b) => a + b, 0);
  pending.set(key, already + 1);
  try {
    const refusal = await throttled(sql, sender, input, already, allPending);
    if (refusal) { await record(sql, sender, input, { accepted: false, errorCode: refusal }, 0); return false; }
    const mail = renderEmail(input.template, input.locale, input.url, input.details);
    let result: SendResult = { accepted: false, errorCode: "provider_exception" };
    let attempts = 0;
    for (;;) {
      attempts++;
      try { result = await sender.send({ to: input.to, ...mail }); } catch { result = { accepted: false, errorCode: "provider_exception" }; }
      if (result.accepted || !result.transient || attempts > delays.length) break;
      await wait(delays[attempts - 1]!);
    }
    await record(sql, sender, input, result, attempts);
    return result.accepted;
  } finally {
    const n = (pending.get(key) ?? 1) - 1;
    if (n > 0) pending.set(key, n); else pending.delete(key);
  }
}

async function throttled(sql: Sql, sender: EmailSender, input: SendTemplatedInput, already: number, allPending: number): Promise<string | null> {
  if (input.userId) {
    const [r] = await sql<{ n: number }[]>`select count(*)::int as n from private.email_deliveries
      where user_id = ${input.userId} and template = ${input.template} and created_at > now() - interval '1 hour'`;
    if (r!.n + already >= RECIPIENT_LIMIT.perTemplatePerHour) return "recipient_throttled";
  }
  if (sender.hourlyLimit) {
    const [r] = await sql<{ n: number }[]>`select count(*)::int as n from private.email_deliveries where attempts > 0 and created_at > now() - interval '1 hour'`;
    if (r!.n + allPending >= sender.hourlyLimit) return "global_throttled";
  }
  return null;
}

async function record(sql: Sql, sender: EmailSender, input: SendTemplatedInput, result: SendResult, attempts: number): Promise<void> {
  // Le compte a pu être supprimé pendant l'envoi : l'identifiant n'est gardé que s'il existe encore.
  await sql`
    insert into private.email_deliveries (user_id, template, locale, provider, status, provider_message_id, error_code, attempts)
    values ((select id from private.users where id = ${input.userId}), ${input.template}, ${input.locale}, ${sender.provider},
            ${result.accepted ? "accepted" : "failed"},
            ${result.accepted ? result.providerMessageId : null}, ${result.accepted ? null : result.errorCode}, ${attempts})`;
}
