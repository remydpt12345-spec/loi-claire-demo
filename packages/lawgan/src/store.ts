import type { Sql } from "@loi-claire/db";
import { open, openJson, seal, sealJson, type Keyring } from "./crypto.ts";
import { redact } from "./detect.ts";
import type { AssistantMessage, ConversationState, Kind } from "./types.ts";

/**
 * Date renvoyée par la base → ISO. Dans le rendu des pages du site, le pilote renvoie les horodatages en TEXTE
 * (constaté sur la version construite) ; ailleurs en objet Date. Les deux formes sont acceptées.
 */
const iso = (v: Date | string): string => new Date(v).toISOString();


/**
 * Historique des conversations. Isolation stricte : CHAQUE lecture ou écriture exige le propriétaire (compte
 * vérifié côté serveur, ou empreinte du jeton anonyme) et filtre dessus en SQL ; une conversation d'autrui est
 * introuvable (même réponse qu'une conversation inexistante). Textes chiffrés ; jamais réutilisés comme corpus.
 * Conservation : anonyme 24 h ; avec compte, 24 mois après la dernière activité (puis purge automatique).
 */
export type Owner = { userId: string } | { anonKeyHash: string };
const ownerCond = (sql: Sql, o: Owner) => ("userId" in o ? sql`user_id = ${o.userId}` : sql`anon_key_hash = ${o.anonKeyHash}`);
const expiry = (sql: Sql, o: Owner) => ("userId" in o ? sql`now() + interval '24 months'` : sql`now() + interval '24 hours'`);
export const RETENTION = { anonymousHours: 24, accountMonths: 24 } as const;

export interface StoredMessage { id: string; role: "user" | "assistant"; kind: Kind | "question"; createdAt: string; text?: string; answer?: AssistantMessage; reported: boolean }
export interface ConversationSummary { id: string; title: string; updatedAt: string; country: string | null; domain: string | null; expiresAt: string }

export async function createConversation(sql: Sql, k: Keyring, o: Owner, state: ConversationState, title: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into private.lawgan_conversations (user_id, anon_key_hash, language_code, title_enc, state_enc, expires_at)
    values (${"userId" in o ? o.userId : null}, ${"anonKeyHash" in o ? o.anonKeyHash : null}, ${state.lang},
            ${seal(k, redact(title).text.slice(0, 80))}, ${sealJson(k, state)}, ${expiry(sql, o)}) returning id`;
  return row!.id;
}

export async function loadConversation(sql: Sql, k: Keyring, o: Owner, id: string): Promise<{ id: string; state: ConversationState; title: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await sql<{ id: string; state_enc: string; title_enc: string }[]>`
    select id, state_enc, title_enc from private.lawgan_conversations where id = ${id} and ${ownerCond(sql, o)} and expires_at > now()`;
  return row ? { id: row.id, state: openJson<ConversationState>(k, row.state_enc), title: open(k, row.title_enc) } : null;
}

export async function saveState(sql: Sql, k: Keyring, o: Owner, id: string, state: ConversationState, jurisdiction: string | null): Promise<void> {
  await sql`update private.lawgan_conversations
               set state_enc = ${sealJson(k, state)}, language_code = ${state.lang}, country_iso2 = ${state.country}, jurisdiction_code = ${jurisdiction},
                   domain = ${state.domain}, updated_at = now(), expires_at = ${expiry(sql, o)}
             where id = ${id} and ${ownerCond(sql, o)}`;
}

export async function addUserMessage(sql: Sql, k: Keyring, conversationId: string, text: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into private.lawgan_messages (conversation_id, role, kind, content_enc) values (${conversationId}, 'user', 'question', ${seal(k, text)}) returning id`;
  return row!.id;
}

/**
 * Liste de codes (signaux) → littéral de tableau PostgreSQL, converti explicitement en text[] (de même, le JSON est envoyé
 * en texte et converti en jsonb par la requête). La conversion automatique
 * des tableaux par le pilote dépend du chargement des types à la connexion, qui n'a pas lieu dans la version construite
 * du site (erreur constatée en test de bout en bout). Seuls des codes [a-z_] sont admis : aucune injection possible.
 */
export function codeArray(codes: readonly string[]): string {
  for (const c of codes) if (!/^[a-z_]+$/.test(c)) throw new Error("Code de signal invalide");
  return `{${codes.join(",")}}`;
}

export async function addAssistantMessage(sql: Sql, k: Keyring, conversationId: string, m: AssistantMessage, retrieval: unknown[]): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into private.lawgan_messages (conversation_id, role, kind, content_enc, retrieval, flags, provider, model, prompt_version, tokens_in, tokens_out, cost_usd, latency_ms)
    values (${conversationId}, 'assistant', ${m.kind}, ${sealJson(k, m)}, ${JSON.stringify(retrieval)}::text::jsonb, ${codeArray(m.flags)}::text[], ${m.meta.provider}, ${m.meta.model},
            ${m.meta.promptVersion}, ${m.meta.tokensIn}, ${m.meta.tokensOut}, ${m.meta.costUsd}, ${m.meta.latencyMs})
    returning id`;
  return row!.id;
}

export async function listConversations(sql: Sql, k: Keyring, o: Owner, limit = 50): Promise<ConversationSummary[]> {
  const rows = await sql<{ id: string; title_enc: string; updated_at: Date | string; country_iso2: string | null; domain: string | null; expires_at: Date | string }[]>`
    select id, title_enc, updated_at, country_iso2, domain, expires_at from private.lawgan_conversations
     where ${ownerCond(sql, o)} and expires_at > now() order by updated_at desc limit ${limit}`;
  return rows.map((r) => ({ id: r.id, title: open(k, r.title_enc), updatedAt: iso(r.updated_at), country: r.country_iso2, domain: r.domain, expiresAt: iso(r.expires_at) }));
}

export async function messages(sql: Sql, k: Keyring, o: Owner, conversationId: string): Promise<StoredMessage[] | null> {
  if (!(await loadConversation(sql, k, o, conversationId))) return null;
  const rows = await sql<{ id: string; role: "user" | "assistant"; kind: Kind; content_enc: string; created_at: Date | string; reported: boolean }[]>`
    select m.id, m.role, m.kind, m.content_enc, m.created_at, exists (select 1 from private.lawgan_reports r where r.message_id = m.id) as reported
      from private.lawgan_messages m where m.conversation_id = ${conversationId} order by m.created_at, m.role desc`;
  return rows.map((r) => r.role === "user"
    ? { id: r.id, role: r.role, kind: "question", createdAt: iso(r.created_at), text: open(k, r.content_enc), reported: false }
    : { id: r.id, role: r.role, kind: r.kind, createdAt: iso(r.created_at), answer: openJson<AssistantMessage>(k, r.content_enc), reported: r.reported === true });
}

/** Suppression demandée par l'utilisateur : la conversation, ses messages et ses signalements disparaissent. */
export async function deleteConversation(sql: Sql, o: Owner, id: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const rows = await sql`delete from private.lawgan_conversations where id = ${id} and ${ownerCond(sql, o)} returning id`;
  return rows.length > 0;
}

/** Export (droit d'accès) : toutes les conversations du compte, déchiffrées, au format JSON. */
export async function exportConversations(sql: Sql, k: Keyring, userId: string) {
  const o: Owner = { userId };
  const out = [];
  for (const c of await listConversations(sql, k, o, 1000)) out.push({ ...c, messages: await messages(sql, k, o, c.id) });
  return out;
}

/** Purge des conversations arrivées à expiration (tâche planifiée ; jamais de suppression d'autre chose). */
export async function purgeExpired(sql: Sql): Promise<number> {
  const rows = await sql`delete from private.lawgan_conversations where expires_at <= now() returning id`;
  return rows.length;
}

export const REPORT_REASONS = ["wrong_law", "wrong_jurisdiction", "missing_source", "unclear", "outdated", "harmful", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Signalement d'une réponse : seule LA question et LA réponse concernées sont copiées (chiffrées) pour l'équipe. */
export async function reportMessage(sql: Sql, k: Keyring, o: Owner, conversationId: string, messageId: string, reason: ReportReason, comment: string | null): Promise<boolean> {
  if (!REPORT_REASONS.includes(reason) || !/^[0-9a-f-]{36}$/i.test(messageId)) return false;
  const msgs = await messages(sql, k, o, conversationId);
  const i = msgs?.findIndex((m) => m.id === messageId && m.role === "assistant") ?? -1;
  if (!msgs || i < 0) return false;
  const question = [...msgs.slice(0, i)].reverse().find((m) => m.role === "user")?.text ?? "";
  const answer = msgs[i]!.answer!;
  const [conv] = await sql<{ country_iso2: string | null }[]>`select country_iso2 from private.lawgan_conversations where id = ${conversationId}`;
  const rows = await sql`
    insert into private.lawgan_reports (conversation_id, message_id, country_iso2, reason, excerpt_enc, comment_enc)
    values (${conversationId}, ${messageId}, ${conv?.country_iso2 ?? null}, ${reason},
            ${sealJson(k, { question: redact(question).text, answer })}, ${comment ? seal(k, redact(comment).text.slice(0, 2000)) : null})
    on conflict (message_id) do nothing returning id`;
  return rows.length > 0;
}

export interface ReportView { id: string; reason: ReportReason; status: string; country: string | null; createdAt: string; question: string; answer: AssistantMessage; comment: string | null; resolution: string | null }

/** Liste pour l'équipe éditoriale (la permission est vérifiée par l'appelant, côté serveur). */
export async function listReports(sql: Sql, k: Keyring, f: { status?: string; countries?: string[] | "all" } = {}): Promise<ReportView[]> {
  const rows = await sql<{ id: string; reason: ReportReason; status: string; country_iso2: string | null; created_at: Date | string; excerpt_enc: string; comment_enc: string | null; resolution: string | null }[]>`
    select id, reason, status, country_iso2, created_at, excerpt_enc, comment_enc, resolution from private.lawgan_reports
     where ${f.status ? sql`status = ${f.status}` : sql`true`}
       and ${f.countries && f.countries !== "all" ? sql`country_iso2 in ${sql(f.countries.length ? f.countries : ["--"])}` : sql`true`}
     order by created_at desc limit 200`;
  return rows.map((r) => {
    const x = openJson<{ question: string; answer: AssistantMessage }>(k, r.excerpt_enc);
    return { id: r.id, reason: r.reason, status: r.status, country: r.country_iso2, createdAt: iso(r.created_at), question: x.question, answer: x.answer,
      comment: r.comment_enc ? open(k, r.comment_enc) : null, resolution: r.resolution };
  });
}

export async function handleReport(sql: Sql, id: string, by: string, status: "in_progress" | "closed", resolution: string | null): Promise<boolean> {
  const rows = await sql`update private.lawgan_reports set status = ${status}, resolution = ${resolution?.slice(0, 2000) ?? null}, handled_by = ${by}, handled_at = now()
                         where id = ${id} returning id`;
  return rows.length > 0;
}

/** Réponses déjà données aujourd'hui aux conversations de ce jeton anonyme (plafond quotidien anonyme). */
export async function anonAnswersToday(sql: Sql, anonKeyHash: string): Promise<number> {
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from private.lawgan_messages m join private.lawgan_conversations c on c.id = m.conversation_id
     where c.anon_key_hash = ${anonKeyHash} and m.role = 'assistant' and m.created_at >= date_trunc('day', now())`;
  return r!.n;
}
