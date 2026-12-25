import { isSuspended } from "@loi-claire/db";
import { db } from "@/lib/db";
import { isLocale } from "@/i18n";
import { json } from "@/lib/api";
import { libraryEntryHref } from "@/lib/routes";
import { clientIp, WindowLimiter } from "@/lib/rate-limit";
import { publicSearch, publicSuggest } from "@/lib/search";
import { territories } from "@/lib/territory";

/**
 * Recherche instantanée (GET, publique, lecture seule). Ne renvoie que des fiches publiées et validées :
 * titre, résumé, domaine, adresse. Aucune donnée personnelle, aucune note interne. La question n'est pas enregistrée.
 */
const CODE = /^[A-Z]{2}(-[A-Z0-9-]{1,12})?$/;
const SLUG = /^[a-z0-9-]{2,80}$/;
/** 60 recherches par minute et par adresse : largement assez pour la recherche instantanée, pas pour un robot. */
const limiter = new WindowLimiter(60, 60_000);

export async function GET(req: Request) {
  if (!limiter.allow(clientIp(req.headers))) return json({ code: "RATE_LIMITED" }, 429);
  if (await isSuspended(db(), "search")) return json({ code: "SEARCH_SUSPENDED" }, 503);
  const u = new URL(req.url);
  const p = (k: string) => (u.searchParams.get(k) ?? "").trim();
  const q = p("q").slice(0, 200);
  const language = isLocale(p("langue")) ? (p("langue") as "fr" | "nl" | "en") : "fr";
  const active = (await territories()).filter((t) => t.state === "active").map((t) => t.iso2);
  const country = active.includes(p("pays")) ? p("pays") : undefined;
  const pick = (k: string, re: RegExp) => (re.test(p(k)) ? p(k) : undefined);
  const filters = { language, country, region: pick("region", CODE), jurisdiction: pick("juridiction", CODE), category: pick("categorie", SLUG), subcategory: p("sous-categorie").slice(0, 80) || undefined };
  if (q.length < 2 || !active.length) return json({ hits: [], suggestions: [], corrections: [] });
  const [res, sugg] = await Promise.all([publicSearch(q, filters, { instant: true, limit: 6 }), publicSuggest(q, filters, 4)]);
  return json({
    hits: res.hits.map((h) => ({ title: h.doc.title, summary: h.doc.summary.slice(0, 180), category: h.doc.category, country: h.doc.country, href: libraryEntryHref(language, h.doc.country, h.doc.slug) })),
    suggestions: sugg.filter((s) => !res.hits.some((h) => h.doc.slug === s.slug && h.doc.country === s.country)).map((s) => ({ title: s.title, href: libraryEntryHref(language, s.country, s.slug) })),
    corrections: res.corrections,
  });
}
