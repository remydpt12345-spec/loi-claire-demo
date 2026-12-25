// Retire du paquet ce qui n'appartient pas à la démonstration : vrai plan de travail, brouillons, organismes réels, anciennes fiches.
// Lancé par exporter.sh dans la copie temporaire, jamais dans le dépôt de travail. S'arrête si quelque chose de réel subsiste.
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "");
if (!process.argv[2] || existsSync(path.join(root, ".git")) || !existsSync(path.join(root, "render.yaml"))) throw new Error("À lancer seulement sur la copie temporaire du paquet.");
const at = (p) => path.join(root, p), data = "packages/editorial/data";
rmSync(at(`${data}/v1`), { recursive: true });
rmSync(at(`${data}/candidates`), { recursive: true });
rmSync(at("packages/lawgan/data"), { recursive: true });
cpSync(at(`${data}/demo/plan-demo.json`), at(`${data}/plan/corpus-be.json`));
cpSync(at(`${data}/demo/vide.json`), at(`${data}/candidates/fiches-be-lot2.json`));
const policy = JSON.parse(readFileSync(at(`${data}/politique-ouverture-lawgan.json`), "utf8"));
policy._lisez_moi = "Politique FICTIVE de démonstration : jamais approuvée, elle n'ouvre rien.";
for (const d of policy.domains) d.proposedTopics = [];
writeFileSync(at(`${data}/politique-ouverture-lawgan.json`), JSON.stringify(policy, null, 1));

const files = readdirSync(root, { recursive: true }).filter((f) => statSync(at(f)).isFile() && !f.endsWith("pnpm-lock.yaml"));
const bad = [];
for (const f of files) {
  const text = readFileSync(at(f), "utf8");
  for (const [m] of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:be|com|eu|fr|nl|org|net|io)\b/g)) if (m !== "marie.dupont@exemple.be") bad.push(`${f} : ${m}`);
  if (/BEGIN [A-Z ]*PRIVATE KEY|sk-ant-[a-zA-Z0-9]{8}|gh[pousr]_[A-Za-z0-9]{20}|AKIA[0-9A-Z]{16}|rnd_[A-Za-z0-9]{20}/.test(text)) bad.push(`${f} : secret possible`);
  if (/r[ée]my\b|maison m[èe]re/i.test(text) && !f.endsWith("neutraliser.mjs")) bad.push(`${f} : nom interne`);
  if (/(^|\/)\.env(\.|$)/.test(f)) bad.push(`${f} : fichier de réglages`);
}
if (bad.length) { console.error(`Paquet refusé :\n${bad.join("\n")}`); process.exit(1); }
console.log(`Paquet contrôlé : ${files.length} fichiers, ni secret, ni adresse e-mail réelle, ni brouillon réel.`);
