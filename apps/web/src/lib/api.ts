import "server-only";
import { NextResponse } from "next/server";
import { AccessDenied } from "@loi-claire/auth";
import { current, lc, type Current } from "./auth";

const NO_STORE = { "cache-control": "no-store" };

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** Toute écriture doit venir de notre propre site (protection CSRF, en plus du cookie SameSite=Lax). */
export function sameOrigin(req: Request): boolean {
  return req.headers.get("origin") === new URL(lc().siteUrl).origin;
}

/**
 * Enveloppe des routes API privées : origine contrôlée pour les écritures, session obligatoire,
 * erreurs d'accès traduites en 403, jamais de détail technique ni de donnée personnelle dans la réponse.
 */
export function privateRoute(handler: (req: Request, me: Current, params: Record<string, string>) => Promise<Response>) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    if (req.method !== "GET" && !sameOrigin(req)) return json({ code: "INVALID_ORIGIN" }, 403);
    const me = await current(req.headers);
    if (!me) return json({ code: "UNAUTHENTICATED" }, 401);
    try {
      return await handler(req, me, await ctx.params);
    } catch (e) {
      if (e instanceof AccessDenied) return json({ code: "FORBIDDEN", reason: e.reason }, 403);
      // Identifiant mal formé, élément lié absent ou déjà présent : demande invalide, pas une panne du site.
      if (["22P02", "23503", "23505"].includes((e as { code?: string }).code ?? "")) return json({ code: "INVALID_VALUE" }, 400);
      console.error("[api] erreur", (e as Error).name);
      return json({ code: "SERVER_ERROR" }, 500);
    }
  };
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
