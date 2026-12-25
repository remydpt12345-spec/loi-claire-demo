import { json, sameOrigin } from "@/lib/api";
import { back, formLocale } from "@/lib/interactive-demo";
import { href } from "@/lib/routes";
import { isInteractiveDemo, sandbox } from "@/lib/scope";

/** Remise à zéro : la copie du visiteur est jetée et refaite à neuf ; ses anciens cookies de connexion sont retirés. */
export async function POST(req: Request) {
  if (!isInteractiveDemo()) return json({ code: "NOT_FOUND" }, 404);
  if (!sameOrigin(req)) return json({ code: "INVALID_ORIGIN" }, 403);
  const f = await req.formData().catch(() => null);
  const locale = formLocale(f?.get("locale") ?? null);
  if (f?.get("confirmation") !== "on") return back(href(locale, "demo"));
  await sandbox()?.reset?.();
  const old = (req.headers.get("cookie") ?? "").split(";").map((c) => c.split("=")[0]!.trim()).filter((n) => n !== "lc_demo" && /^(__Secure-|__Host-)?lc[._-]/.test(n));
  return back(`${href(locale, "demo")}?etat=neuf`, old.map((n) => `${n}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${n.startsWith("__") ? "; Secure" : ""}`));
}
