/**
 * Point d'entrée HTTP unique de l'authentification. Il entoure le routeur de Better Auth et :
 * - retire tout jeton de session des réponses JSON (le jeton ne vit que dans le cookie httpOnly, illisible par
 *   un script : une faille XSS ne peut pas le voler) ;
 * - empêche la mise en cache des réponses ;
 * - n'accepte que les méthodes GET et POST, et les POST seulement depuis l'origine du site.
 */
const TOKEN_KEYS = new Set(["token", "sessionToken"]);

function strip(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => strip(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (TOKEN_KEYS.has(k)) continue;
    out[k] = strip(v, depth + 1);
  }
  return out;
}

export async function handleAuthRequest(
  handler: (r: Request) => Promise<Response>, req: Request, allowedOrigin: string, requiredIpHeader?: string,
): Promise<Response> {
  if (req.method !== "GET" && req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  // Sans l'adresse du visiteur, les limites contre les essais répétés ne valent rien : mieux vaut refuser que laisser passer.
  if (requiredIpHeader && !req.headers.get(requiredIpHeader)) {
    console.error(`[auth] en-tête ${requiredIpHeader} absent : serveur web mal configuré`);
    return new Response(JSON.stringify({ code: "PROXY_MISCONFIGURED" }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  // Double protection CSRF : toute écriture doit venir de notre propre site (en plus du contrôle de Better Auth).
  if (req.method === "POST" && req.headers.get("origin") !== new URL(allowedOrigin).origin) {
    return new Response(JSON.stringify({ code: "INVALID_ORIGIN" }), { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  const res = await handler(req);
  const headers = new Headers(res.headers);
  headers.set("cache-control", "no-store");
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) {
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
  const text = await res.text();
  let body = text;
  try {
    body = JSON.stringify(strip(JSON.parse(text)));
  } catch {
    /* réponse non JSON malgré l'en-tête : renvoyée telle quelle */
  }
  headers.delete("content-length");
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
}
