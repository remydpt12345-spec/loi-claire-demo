import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, newNonce } from "./lib/security-headers";
import { env } from "@loi-claire/config/env";
import { gate } from "./lib/gate";
import { demoDecision, isPublicDemo } from "./lib/public-demo";
import { href, toInternal } from "./lib/routes";

/** Langue préférée du navigateur parmi fr / nl / en (français par défaut, langue de référence). */
export function preferredLocale(acceptLanguage: string | null): "fr" | "nl" | "en" {
  const prefs = (acceptLanguage ?? "")
    .split(",")
    .map((p) => {
      const [tag, q] = p.trim().split(";q=");
      return { lang: (tag ?? "").slice(0, 2).toLowerCase(), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const p of prefs) if (p.lang === "fr" || p.lang === "nl" || p.lang === "en") return p.lang;
  return "fr";
}

/**
 * Pour chaque page : nonce CSP neuf, langue du document, adresse traduite réécrite vers la page interne.
 * La racine « / » redirige vers la langue du navigateur. En bêta privée, l'accès est contrôlé ici, avant tout rendu,
 * pour les pages, leurs données et les API.
 */
export async function proxy(request: NextRequest) {
  const response = await route(request);
  if (!env().SITE_INDEXING) response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}

async function route(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const demo = isPublicDemo() ? demoDecision(request.method, pathname) : "enter";
  if (demo === "read_only") return NextResponse.json({ code: "READ_ONLY_DEMO" }, { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
  if (demo === "not_found" && pathname.startsWith("/api")) return NextResponse.json({ code: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = `/${preferredLocale(request.headers.get("accept-language"))}`;
    return NextResponse.redirect(url, 307);
  }
  const decision = await gate(pathname, request.headers);
  if (pathname.startsWith("/api/")) {
    if (decision === "enter") return NextResponse.next();
    return NextResponse.json({ code: decision === "sign_in" ? "UNAUTHENTICATED" : "BETA_ACCESS_REQUIRED" }, { status: decision === "sign_in" ? 401 : 403, headers: { "Cache-Control": "no-store" } });
  }
  if (decision !== "enter") {
    const lang = pathname.split("/")[1];
    const locale = lang === "nl" || lang === "en" ? lang : "fr";
    const target = decision === "sign_in" ? `${href(locale, "signIn")}?suite=${encodeURIComponent(pathname)}` : `/${locale}/acces-reserve`;
    const res = NextResponse.redirect(new URL(target, env().PUBLIC_SITE_URL), 307);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
  const nonce = newNonce();
  const csp = buildCsp(nonce, { dev: process.env.NODE_ENV === "development" });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  // Langue de la page (pour l'attribut lang du document) : déduite du chemin, jamais d'un en-tête envoyé par le client.
  const seg = pathname.split("/")[1];
  requestHeaders.set("x-lc-locale", seg === "nl" || seg === "en" ? seg : "fr");
  requestHeaders.set("x-lc-path", pathname);
  // Démonstration publique : l'adresse fermée mène à « introuvable » ; la vraie page n'est jamais exécutée.
  const internal = demo === "not_found" ? `/${requestHeaders.get("x-lc-locale")}/page-fermee` : toInternal(pathname);
  const response = internal
    ? NextResponse.rewrite(new URL(internal + (demo === "enter" ? request.nextUrl.search : ""), request.url), { request: { headers: requestHeaders } })
    : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Les préchargements passent aussi par ici : sans réécriture, une adresse traduite préchargée serait introuvable.
  matcher: ["/((?!_next/static/|_next/image|favicon.ico$|icon.svg$|robots.txt$|sitemap.xml$).*)"],
};
