import nodemailer, { type Transporter } from "nodemailer";
import type { EmailSender, OutgoingEmail, SendResult } from "./sender";

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  replyTo: string;
  hourlyLimit: number;
  /** Autorité de certification supplémentaire : tests seulement. Le contrôle du certificat n'est jamais désactivé. */
  ca?: string;
}

/**
 * Envoi par SMTP chiffré. Tous les fournisseurs proposent ce protocole : en changer = changer quatre variables.
 * - TLS obligatoire : direct sur 465/2465, STARTTLS exigé ailleurs. Un serveur sans chiffrement est refusé.
 * - `accepted: true` seulement si le serveur a accepté le message pour ce destinataire.
 * - Aucune réponse du serveur n'est journalisée (elle contient souvent l'adresse) : un code court suffit.
 */
export class SmtpSender implements EmailSender {
  readonly provider = "smtp";
  readonly background = true;
  readonly hourlyLimit: number;
  private readonly transport: Transporter;
  constructor(private readonly cfg: SmtpConfig) {
    this.hourlyLimit = cfg.hourlyLimit;
    const direct = cfg.port === 465 || cfg.port === 2465;
    this.transport = nodemailer.createTransport({
      host: cfg.host, port: cfg.port, secure: direct, requireTLS: !direct,
      auth: { user: cfg.user, pass: cfg.password },
      tls: { minVersion: "TLSv1.2", ...(cfg.ca ? { ca: cfg.ca } : {}) },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
      disableFileAccess: true, disableUrlAccess: true, logger: false,
    });
  }

  async send(email: OutgoingEmail): Promise<SendResult> {
    try {
      const info = await this.transport.sendMail({
        from: this.cfg.from, replyTo: this.cfg.replyTo, to: { name: "", address: email.to },
        subject: email.subject, text: email.text, html: email.html,
        headers: { "Auto-Submitted": "auto-generated", "X-Auto-Response-Suppress": "All" },
      });
      if (!info.messageId || !info.accepted?.length) return { accepted: false, errorCode: "smtp_not_accepted" };
      return { accepted: true, providerMessageId: String(info.messageId).slice(0, 200) };
    } catch (e) {
      return classify(e);
    }
  }
}

/** Erreur passagère (réseau, 4xx) : on réessaie. Refus définitif (5xx, mot de passe, chiffrement) : inutile d'insister. */
function classify(e: unknown): SendResult {
  const { code, responseCode } = e as { code?: string; responseCode?: number };
  if (responseCode) return { accepted: false, errorCode: `smtp_${responseCode}`, transient: responseCode >= 400 && responseCode < 500 };
  if (code === "EAUTH") return { accepted: false, errorCode: "smtp_auth" };
  if (code === "ETLS") return { accepted: false, errorCode: "smtp_tls" };
  if (code === "EENVELOPE") return { accepted: false, errorCode: "smtp_address" };
  return { accepted: false, errorCode: code === "ETIMEDOUT" ? "smtp_timeout" : "smtp_connection", transient: true };
}
