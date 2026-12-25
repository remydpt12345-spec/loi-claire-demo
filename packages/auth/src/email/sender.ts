import type { Sql } from "@loi-claire/db";
import { SmtpSender, type SmtpConfig } from "./smtp";

/**
 * Couche d'abstraction des fournisseurs d'e-mails. Un fournisseur réel (voir docs/technique/emails.md)
 * se branche par SMTP (`SmtpSender`), sans code à écrire. Règle : `accepted: true` UNIQUEMENT si le
 * fournisseur a confirmé la prise en charge (réponse 2xx avec identifiant de message).
 */
export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type SendResult =
  | { accepted: true; providerMessageId: string }
  | { accepted: false; errorCode: string; /** Panne passagère : un nouvel essai a un sens. */ transient?: boolean };

export interface EmailSender {
  readonly provider: string;
  /** Envoi en arrière-plan avec nouveaux essais (fournisseur réel). */
  readonly background?: boolean;
  /** Plafond d'envois par heure, tous destinataires confondus. */
  readonly hourlyLimit?: number;
  send(email: OutgoingEmail): Promise<SendResult>;
}

/** Aucun envoi : chaque tentative est un échec explicite ("disabled"), jamais un faux succès. */
export class DisabledSender implements EmailSender {
  readonly provider = "disabled";
  async send(): Promise<SendResult> {
    return { accepted: false, errorCode: "email_disabled" };
  }
}

/**
 * Boîte d'envoi locale (développement et tests SEULEMENT) : le message est écrit en base, consultable par les tests
 * et par le développeur. La configuration refuse ce mode en préproduction et en production.
 */
export class DevOutboxSender implements EmailSender {
  readonly provider = "dev_outbox";
  constructor(private readonly sql: Sql, appEnv: string) {
    if (appEnv === "production" || appEnv === "preproduction" || appEnv === "public_demo") {
      throw new Error("La boîte d'envoi locale est interdite hors développement");
    }
  }
  async send(email: OutgoingEmail): Promise<SendResult> {
    const [row] = await this.sql<{ id: string }[]>`
      insert into private.dev_email_outbox (to_address, subject, text_body)
      values (${email.to}, ${email.subject}, ${email.text}) returning id`;
    return { accepted: true, providerMessageId: `dev-${row!.id}` };
  }
}

export interface MailEnv {
  EMAIL_PROVIDER: "dev_outbox" | "disabled" | "smtp"; APP_ENV: string; EMAIL_FROM: string; EMAIL_REPLY_TO?: string;
  SMTP_HOST?: string; SMTP_PORT: number; SMTP_USER?: string; SMTP_PASSWORD?: string; EMAIL_HOURLY_LIMIT: number;
}
/** Expéditeur correspondant à la configuration (déjà validée au démarrage). */
export function senderFromEnv(e: MailEnv, sql: Sql): EmailSender {
  if (e.EMAIL_PROVIDER !== "smtp") return createSender(e.EMAIL_PROVIDER, sql, e.APP_ENV);
  const cfg: SmtpConfig = { host: e.SMTP_HOST!, port: e.SMTP_PORT, user: e.SMTP_USER!, password: e.SMTP_PASSWORD!, from: e.EMAIL_FROM, replyTo: e.EMAIL_REPLY_TO!, hourlyLimit: e.EMAIL_HOURLY_LIMIT };
  return new SmtpSender(cfg);
}

export function createSender(provider: "dev_outbox" | "disabled", sql: Sql, appEnv: string): EmailSender {
  return provider === "dev_outbox" ? new DevOutboxSender(sql, appEnv) : new DisabledSender();
}
