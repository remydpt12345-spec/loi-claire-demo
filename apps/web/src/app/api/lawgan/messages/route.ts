import { AcknowledgementRequired, ask, type Lang } from "@loi-claire/lawgan";
import { isLocale } from "@/i18n";
import { json, readJson, sameOrigin } from "@/lib/api";
import { lawgan, lawganOpen, setAnonCookie, who } from "@/lib/lawgan";
import { href } from "@/lib/routes";
import { clientIp, WindowLimiter } from "@/lib/rate-limit";

/**
 * Envoi d'un message à Lawgan.
 *  - JSON → flux SSE : d'abord les ÉTAPES (« je cherche », « je vérifie »), puis la réponse ENTIÈRE, déjà vérifiée.
 *    Aucun morceau de réponse non vérifiée n'est jamais envoyé au navigateur.
 *  - Formulaire classique (navigateur sans JavaScript) → même traitement, puis redirection vers la conversation.
 * Origine contrôlée, propriétaire relu côté serveur ; aucun texte dans les journaux.
 */
export const dynamic = "force-dynamic";
const ID = /^[0-9a-f-]{36}$/i;
// Limite par adresse, valable même sans IA (chaque message crée des lignes chiffrées en base) : 10 par minute.
const limiter = new WindowLimiter(10, 60_000);

export async function POST(req: Request) {
  if (!(await lawganOpen())) return json({ code: "LAWGAN_DISABLED" }, 404);
  if (!sameOrigin(req)) return json({ code: "INVALID_ORIGIN" }, 403);
  if (!limiter.allow(clientIp(req.headers))) return json({ code: "RATE_LIMITED" }, 429);
  const isForm = (req.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded");
  const body: Record<string, unknown> = isForm ? Object.fromEntries((await req.formData()).entries()) : await readJson(req);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const locale: Lang = isLocale(body.locale) ? body.locale : "fr";
  const conversationId = typeof body.conversationId === "string" && ID.test(body.conversationId) ? body.conversationId : null;
  const action = body.action === "skip" ? "skip" as const : undefined;
  // Prise de connaissance de l'avertissement (IA ; ne pas confier de données identifiantes ou sensibles) : case cochée.
  const acknowledged = body.acknowledged === true || body.acknowledged === "on" || body.acknowledged === "1";
  if ((!text && !action) || text.length > 4000) return json({ code: "INVALID_TEXT" }, 400);
  const w = await who(req.headers, true);
  if (!w) return json({ code: "UNAUTHENTICATED" }, 401);
  if (w.newAnon && w.anonKey) await setAnonCookie(w.anonKey);
  const { deps } = lawgan();
  const input = { owner: w.owner, conversationId, text: text || "—", uiLang: locale, action, acknowledged };
  // Refus net AVANT tout traitement : une situation n'est jamais reçue sans prise de connaissance.
  if (!conversationId && !acknowledged) {
    if (isForm) return new Response(null, { status: 303, headers: { location: `${href(locale, "lawgan")}?avertissement=1#fin`, "cache-control": "no-store" } });
    return json({ code: "ACK_REQUIRED" }, 428);
  }

  if (isForm) {
    let ack = false;
    const r = await ask(deps, input).catch((e) => { ack = e instanceof AcknowledgementRequired; return null; });
    const target = `${href(locale, "lawgan")}${r ? `?c=${r.conversationId}` : ack ? "?avertissement=1" : "?erreur=1"}#fin`;
    return new Response(null, { status: 303, headers: { location: target, "cache-control": "no-store" } });
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const send = (event: string, data: unknown) => ctl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        const r = await ask(deps, { ...input, onPhase: (phase) => send("phase", { phase }) });
        if (!r) send("error", { code: "NOT_FOUND" });
        else send("message", r);
      } catch (e) {
        if (e instanceof AcknowledgementRequired) { send("error", { code: "ACK_REQUIRED" }); return; }
        console.error("[lawgan] échec d'une réponse", (e as Error).name);
        send("error", { code: "UNAVAILABLE" });
      } finally {
        ctl.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
