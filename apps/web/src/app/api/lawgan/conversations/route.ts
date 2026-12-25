import { store } from "@loi-claire/lawgan";
import { json } from "@/lib/api";
import { lawgan, who } from "@/lib/lawgan";

/** Conversations de la personne (compte ou jeton anonyme). Jamais celles d'autrui. */
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  // Lire et supprimer SES conversations reste possible même Lawgan fermé (droits de la personne).
  const w = await who(req.headers);
  if (!w) return json({ conversations: [] });
  return json({ conversations: await store.listConversations(lawgan().deps.sql, lawgan().key, w.owner) });
}
