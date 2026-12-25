import { exportUserData } from "@loi-claire/auth";
import { store } from "@loi-claire/lawgan";
import { privateRoute } from "@/lib/api";
import { lc } from "@/lib/auth";
import { lawgan } from "@/lib/lawgan";

/** Export RGPD : uniquement les données de la personne connectée (dont ses conversations Lawgan, déchiffrées), en pièce jointe JSON. */
export const GET = privateRoute(async (_req, me) => {
  const data = { ...(await exportUserData(lc().ctx, me.user.id)), lawganConversations: await store.exportConversations(lc().sql, lawgan().key, me.user.id) };
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="loi-claire-mes-donnees-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
});
