/** Appels aux API depuis le navigateur : même origine, JSON, cookies de session envoyés automatiquement. */
export interface ApiResult { status: number; json: Record<string, unknown> | null }

export async function post(path: string, body: unknown = {}): Promise<ApiResult> {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    let json = null;
    try { json = await r.json(); } catch { /* corps vide */ }
    return { status: r.status, json };
  } catch {
    return { status: 0, json: null };
  }
}

export async function get(path: string): Promise<ApiResult> {
  try {
    const r = await fetch(path, { credentials: "same-origin", cache: "no-store" });
    let json = null;
    try { json = await r.json(); } catch { /* corps vide */ }
    return { status: r.status, json };
  } catch {
    return { status: 0, json: null };
  }
}

export function formatDate(d: string | Date, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : `${locale}-BE`, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Brussels" }).format(new Date(d));
}

/** Description lisible et approximative du navigateur (jamais l'empreinte complète). */
export function describeAgent(ua: string | null, unknown: string): string {
  if (!ua) return unknown;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  return [browser, os].filter(Boolean).join(" · ") || unknown;
}
