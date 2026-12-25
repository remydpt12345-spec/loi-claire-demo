import { NextResponse } from "next/server";
import { json, sameOrigin } from "@/lib/api";
import { lc } from "@/lib/auth";
import { COUNTRY_COOKIE, territories } from "@/lib/territory";

/**
 * Choix du territoire juridique (formulaire du sélecteur, fonctionne sans JavaScript).
 * Seul un territoire réellement activé en base est accepté : le navigateur ne peut pas « ouvrir » un pays.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ code: "INVALID_ORIGIN" }, 403);
  const form = await req.formData().catch(() => null);
  const iso2 = String(form?.get("pays") ?? "").toUpperCase();
  const back = String(form?.get("retour") ?? "");
  const target = /^\/(fr|nl|en)(\/[a-z0-9-]+)*$/.test(back) ? back : "/fr";
  const list = await territories();
  if (!list.some((t) => t.iso2 === iso2 && t.state === "active")) return json({ code: "TERRITORY_NOT_AVAILABLE" }, 422);
  const res = NextResponse.redirect(new URL(target, lc().siteUrl), 303);
  res.cookies.set(COUNTRY_COOKIE, iso2, { httpOnly: true, sameSite: "lax", secure: lc().siteUrl.startsWith("https://"), path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
