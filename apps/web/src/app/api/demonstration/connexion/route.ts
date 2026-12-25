import { DEMO_ACCOUNTS } from "@loi-claire/auth";
import { json, sameOrigin } from "@/lib/api";
import { back, enterAs, formLocale, landing } from "@/lib/interactive-demo";
import { href } from "@/lib/routes";
import { isInteractiveDemo } from "@/lib/scope";

/** Connexion en un clic à un profil fictif. N'existe que dans la démonstration interactive, dans l'espace du visiteur. */
export async function POST(req: Request) {
  if (!isInteractiveDemo()) return json({ code: "NOT_FOUND" }, 404);
  if (!sameOrigin(req)) return json({ code: "INVALID_ORIGIN" }, 403);
  const f = await req.formData().catch(() => null);
  const locale = formLocale(f?.get("locale") ?? null);
  const account = DEMO_ACCOUNTS.find((a) => a.key === f?.get("profil"));
  if (!account) return back(href(locale, "demo"));
  const cookies = await enterAs(account.key, req.headers);
  return cookies ? back(landing(locale, account.key), cookies) : back(`${href(locale, "demo")}?etat=refuse`);
}
