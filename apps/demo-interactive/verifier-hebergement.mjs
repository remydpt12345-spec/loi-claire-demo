// Vérifie la démonstration CHEZ L'HÉBERGEUR, pendant l'essai privé : capacité, isolation, mémoire, réponse au contrôle de santé.
//   DEMO_URL=https://… DEMO_TEST_CODE=… node verifier-hebergement.mjs [espaces, 30 par défaut]
// Sans DEMO_TEST_CODE, le code doit être ajouté par le réseau de la machine d'essai (en-tête x-demo-token).
// N'écrit que des données fictives, dans des espaces qui s'effacent seuls. Aucune adresse ni aucun code n'est affiché.
const B = (process.env.DEMO_URL ?? "").replace(/\/$/, ""), N = Number(process.argv[2] ?? 30), FAMILY = Number(process.env.EN_MEME_TEMPS ?? 6);
if (!B) { console.error("DEMO_URL manquant"); process.exit(1); }
const code = process.env.DEMO_TEST_CODE, base = code ? { "x-demo-token": code } : {};
const lat = [], bad = []; let healthMax = 0, healthKo = 0, memMax = 0, done = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const quant = (a, q) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0;

const visitor = () => {
  const jar = new Map();
  return async (path, o = {}) => {
    const t = Date.now();
    const r = await fetch(B + path, { redirect: "manual", signal: AbortSignal.timeout(120_000), ...o,
      headers: { ...base, origin: process.env.DEMO_ORIGIN ?? new URL(B).origin, accept: "text/html", ...o.headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
    const text = await r.text();
    for (const c of r.headers.getSetCookie()) { const [k, ...v] = c.split(";")[0].split("="); jar.set(k, v.join("=")); }
    lat.push(Date.now() - t);
    return { status: r.status, text };
  };
};
const state = async () => { const r = await fetch(`${B}/acces/etat`, { headers: base, signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`/acces/etat : ${r.status}`); return r.json(); };
const pulse = (async () => { while (!done) { const t = Date.now(); const ok = await fetch(`${B}/sante`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.ok, () => false); const d = Date.now() - t; healthMax = Math.max(healthMax, d); if (!ok || d > 5000) healthKo++; await wait(2000); } })();
const watch = (async () => { while (!done) { await state().then((s) => { memMax = Math.max(memMax, s.boite_mo ?? s.site_mo); }, () => {}); await wait(3000); } })();
const pool = async (n, fn) => { let i = 0; await Promise.all(Array.from({ length: Math.min(FAMILY, n) }, async () => { while (i < n) await fn(i++); })); };

const first = await state();
console.log(`Avant : ${first.espaces} espace(s), ${first.boite_mo ?? "?"} Mo utilisés sur ${first.plafond_mo ?? "?"}, en marche depuis ${first.depuis_s} s`);
const a = first.adresse, relais = String(a.transmise ?? "").split(",").filter(Boolean).length;
console.log(`Adresse : ${relais} relais transmis ; adresse retenue ${a.cloudflare ? (a.retenue === a.cloudflare ? "= celle vue par Cloudflare (bon réglage)" : "DIFFÉRENTE de celle vue par Cloudflare (réglage à corriger)") : "à comparer à la main"}`);
const libres = Math.max(0, N - first.espaces);
const people = [];
await pool(libres, async (i) => { const go = visitor(); const r = await go("/api/demonstration/connexion", { method: "POST", body: new URLSearchParams({ locale: "fr", profil: "particulier" }) }); if (r.status === 303) people.push([i, go]); else bad.push(`espace ${i} : ${r.status}`); });
console.log(`Espaces ouverts : ${people.length} sur ${libres} demandés ; le serveur en compte ${(await state()).espaces}`);
const extra = await visitor()("/api/demonstration/connexion", { method: "POST", body: new URLSearchParams({ locale: "fr", profil: "particulier" }) });
console.log(`Un de plus : ${extra.status === 503 ? "refusé proprement (503)" : `réponse ${extra.status}`}`);
// Isolation : chacun crée un compte à son nom, puis personne ne doit voir celui d'un autre.
await pool(people.length, async (k) => { const [i, go] = people[k]; const r = await go("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ email: `visiteur-${i}-secret@demo.invalid`, password: "essai-de-demonstration-1", name: `Visiteur ${i}`, preferredLanguage: "fr", acceptTerms: true, acceptPrivacy: true, callbackURL: "/fr/verification" }) }); if (r.status >= 400) bad.push(`inscription ${i} : ${r.status} ${r.text.slice(0, 80)}`); });
let leaks = 0, own = 0;
await pool(people.length, async (k) => { const [i, go] = people[k]; const { status, text } = await go("/fr/demonstration"); if (status !== 200) return bad.push(`page ${i} : ${status}`);
  const seen = new Set([...text.matchAll(/visiteur-(\d+)-secret/g)].map((m) => Number(m[1]))); if (seen.has(i)) own++; leaks += [...seen].filter((x) => x !== i).length; });
console.log(`Isolation : ${own} visiteurs sur ${people.length} voient leur propre e-mail simulé ; e-mails d'un autre visiteur vus : ${leaks}`);
for (const p of ["/fr/bibliotheque", "/fr/lawgan", "/nl/bibliotheek"]) await pool(people.length, async (k) => { const r = await people[k][1](p); if (r.status !== 200) bad.push(`${p} : ${r.status}`); });
const last = await state(); done = true; await Promise.all([pulse, watch]);
console.log(`Pages : ${lat.length} demandes, ${FAMILY} à la fois ; médiane ${quant(lat, 0.5)} ms, 95 % sous ${quant(lat, 0.95)} ms, la plus lente ${Math.max(...lat)} ms`);
console.log(`Contrôle de santé : ${healthMax} ms au pire ; ${healthKo} réponse(s) hors du délai de 5 s`);
console.log(`Mémoire au plus haut : ${memMax} Mo ; redémarrage pendant l'essai : ${last.depuis_s < first.depuis_s ? "OUI" : "non"}`);
if (bad.length) console.log(`Anomalies (${bad.length}) : ${[...new Set(bad.map((x) => x.replace(/^(espace|inscription|page) \d+/, "$1")))].slice(0, 8).join(" ; ")}`);
process.exit(leaks || own !== people.length || last.depuis_s < first.depuis_s || healthKo > 2 ? 1 : 0);
