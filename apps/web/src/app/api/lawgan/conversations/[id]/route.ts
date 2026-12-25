import { store } from "@loi-claire/lawgan";
import { json, sameOrigin } from "@/lib/api";
import { lawgan, who } from "@/lib/lawgan";

/** Lecture et suppression d'une conversation : seulement par son propriétaire (sinon « introuvable »). */
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; // identifiant mal formé : « introuvable », jamais une erreur 500

export async function GET(req: Request, ctx: Ctx) {
  // Lire et supprimer SES conversations reste possible même Lawgan fermé (droits de la personne).
  const id = (await ctx.params).id;
  if (!ID.test(id)) return json({ code: "NOT_FOUND" }, 404);
  const w = await who(req.headers);
  const msgs = w ? await store.messages(lawgan().deps.sql, lawgan().key, w.owner, id) : null;
  return msgs ? json({ messages: msgs }) : json({ code: "NOT_FOUND" }, 404);
}

export async function DELETE(req: Request, ctx: Ctx) {
  // Lire et supprimer SES conversations reste possible même Lawgan fermé (droits de la personne).
  if (!sameOrigin(req)) return json({ code: "INVALID_ORIGIN" }, 403);
  const id = (await ctx.params).id;
  if (!ID.test(id)) return json({ code: "NOT_FOUND" }, 404);
  const w = await who(req.headers);
  const ok = w ? await store.deleteConversation(lawgan().deps.sql, w.owner, id) : false;
  return ok ? json({ ok: true }) : json({ code: "NOT_FOUND" }, 404);
}
