import { cookies } from "next/headers";

/**
 * Brouillon de formulaire conservé après une erreur : quand le serveur refuse une saisie de l'atelier, la page revient
 * avec le message ET les valeurs déjà tapées (plus rien n'est perdu). Le brouillon vit 5 minutes dans un cookie
 * HttpOnly, limité à la page et au formulaire concernés, et n'est relu qu'en présence d'une erreur.
 * Jamais de mot de passe, de code ni de champ technique : seuls les champs explicitement listés par le formulaire.
 */
const COOKIE = "lc_brouillon";
const MAX_FIELD = 1200;
const MAX_TOTAL = 3500;
const SKIP = /^(\$|locale$|back$|_form$|confirm$|password|code$|token)/i;

export interface FormDraft { get(k: string): string | undefined; all(k: string): string[]; has(k: string): boolean }

export async function saveDraft(path: string, fd: FormData): Promise<void> {
  const form = String(fd.get("_form") ?? "");
  if (!form) return;
  const fields: [string, string][] = [];
  let total = 0;
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string" || SKIP.test(k)) continue;
    const val = v.slice(0, MAX_FIELD);
    total += k.length + val.length;
    if (total > MAX_TOTAL) break;
    fields.push([k, val]);
  }
  (await cookies()).set(COOKIE, JSON.stringify({ path, form, fields }), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 300 });
}

export async function readDraft(path: string, form: string, search: Record<string, string | string[] | undefined>): Promise<FormDraft | null> {
  if (typeof search.erreur !== "string") return null;
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as { path?: string; form?: string; fields?: [string, string][] };
    if (d.path !== path || d.form !== form || !Array.isArray(d.fields)) return null;
    const fields = d.fields.filter((f) => Array.isArray(f) && typeof f[0] === "string" && typeof f[1] === "string");
    return {
      get: (k) => fields.find((f) => f[0] === k)?.[1],
      all: (k) => fields.filter((f) => f[0] === k).map((f) => f[1]),
      has: (k) => fields.some((f) => f[0] === k),
    };
  } catch {
    return null;
  }
}
