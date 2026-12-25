import { readFile } from "node:fs/promises";
import type { Sql } from "@loi-claire/db";

/**
 * Import des 18 fiches de l'ancien site (v1), en français, néerlandais et anglais.
 *
 * Règles :
 *   - le texte est repris TEL QUEL (aucune réécriture, aucun ajout de contenu juridique) ;
 *   - chaque version arrive au statut « À revalider » (to_revalidate, origine import_v1), sans auteur, sans date de
 *     vérification juridique : elle n'est jamais publiée en l'état ; la revalidation passe par une nouvelle version ;
 *   - les sources sont inscrites au registre avec un classement honnête (une page d'information n'est pas un texte
 *     de loi, un site associatif ou de presse est « secondaire ») et au statut « non vérifiée » ; aucune version de
 *     source n'est inventée (pas de date de vigueur ni d'extrait que l'ancien site ne donnait pas) ;
 *   - idempotent et non destructif : ce qui existe déjà n'est jamais modifié ni écrasé.
 * Les données d'origine sont dans data/v1/*.json (export fidèle de l'ancien fichier contenu/fiches.mjs et de ses
 * traductions). Le fichier de l'ancien éditeur, qui contient des données personnelles, n'est PAS importé.
 */
type Lang = "fr" | "nl" | "en";

interface LegacyFiche {
  id: string;
  titre: string;
  domaine?: string;
  frequence?: number;
  competences: ({ niveau: string; texte: string } | string)[];
  motsCles: string[];
  enBref: string;
  regions?: Record<string, string[]>;
  regles?: string[];
  delais?: [string, string][];
  etapes?: string[];
  contacts?: { nom: string; role: string }[];
  tribunal?: string;
  sources: { titre: string; url: string; type?: "officiel" | "info" }[];
}

/** Rattachement aux catégories de la nouvelle bibliothèque (les anciens « domaines » n'y correspondent pas tous). */
const CATEGORY: Record<string, { category: string; subcategory: string | null }> = {
  logement: { category: "logement", subcategory: "Bail d'habitation" },
  consommation: { category: "consommation", subcategory: null },
  travail: { category: "travail", subcategory: null },
  famille: { category: "famille", subcategory: "Séparation et divorce" },
  succession: { category: "succession", subcategory: null },
  voisinage: { category: "justice", subcategory: "Voisinage et commune" },
  argent: { category: "dettes", subcategory: null },
  police: { category: "justice", subcategory: "Police, plainte et victimes" },
  route: { category: "circulation", subcategory: "Amendes" },
  justice: { category: "justice", subcategory: "Tribunaux et aide juridique" },
};
/** Exception : les sanctions communales relèvent d'abord des démarches avec l'administration. */
const CATEGORY_OVERRIDE: Record<string, { category: string; subcategory: string | null }> = {
  "sanction-administrative-communale": { category: "administration", subcategory: "Sanctions administratives communales" },
  "voisin-nuisances": { category: "logement", subcategory: "Voisinage" },
};

/**
 * Priorité de revalidation (1 = urgente). Justification détaillée dans docs/juridique/corpus-belge-prioritaire.md :
 * 1 = la fiche s'appuie sur un texte récemment réformé ou sur une source qui l'annonce ; 2 = sujet très consulté ou
 * délais impératifs ; 3 = le reste.
 */
const PRIORITY: Record<string, number> = {
  "victime-porter-plainte": 1, "convoque-audition-police": 1, "deces-declaration-succession": 1, "desheriter-reserve-hereditaire": 1,
  "avocat-gratuit-aide-juridique": 1, "garantie-produit-en-panne": 1,
  "garantie-locative": 2, "quitter-logement-bail-9-ans": 2, "licencie-motif-grave": 2, "retractation-achat-en-ligne": 2,
  "amende-roulage": 2, "dettes-surendettement": 2,
};

const REGION_JURISDICTION: Record<string, string> = { wallonie: "BE-WAL-REG", bruxelles: "BE-BRU-REG", flandre: "BE-VLG-REG" };
const REGION_TERRITORY: Record<string, string> = { wallonie: "BE-WAL", bruxelles: "BE-BRU", flandre: "BE-VLG" };

type Kind = "legislation" | "regulation" | "case_law" | "official_publication" | "official_guidance" | "secondary";
interface SourceClass { kind: Kind; publisher: string; jurisdiction?: string; note: string }

const EU_NOTE = "Portail officiel de l'Union européenne : information générale, ce n'est pas un texte de droit belge. À remplacer par la source belge précise.";
const NEWS_NOTE = "Communiqué ou actualité d'une autorité : annonce, pas le texte applicable. À remplacer par la référence exacte (article, ELI ou NUMAC).";
const GUIDE_NOTE = "Information administrative officielle : utile pour comprendre, mais pas le texte de loi lui-même. Référence exacte à ajouter.";
const SECONDARY_NOTE = "Source secondaire (association, syndicat, presse ou organisation de consommateurs) : jamais présentée comme officielle.";

/** Classement des sources citées par l'ancien site. L'étiquette « officiel » de l'ancien site n'est pas reprise telle quelle. */
function classify(url: string): SourceClass {
  const u = new URL(url);
  const h = u.hostname;
  if (h.endsWith("droitsquotidiens.be")) return { kind: "secondary", publisher: "Droits Quotidiens (association)", note: SECONDARY_NOTE };
  if (h.endsWith("test-achats.be")) return { kind: "secondary", publisher: "Test-Achats (organisation de consommateurs)", note: SECONDARY_NOTE };
  if (h.endsWith("lacsc.be")) return { kind: "secondary", publisher: "CSC (organisation syndicale)", note: SECONDARY_NOTE };
  if (h.endsWith("rtbf.be")) return { kind: "secondary", publisher: "RTBF (presse)", note: SECONDARY_NOTE };
  if (h === "www.ejustice.just.fgov.be") return { kind: "official_publication", publisher: "SPF Justice — Justel", jurisdiction: "BE-FED", note: "Page d'accueil de la base de données de la législation consolidée : ne désigne aucun texte. Chaque fiche doit citer l'article exact (avec son identifiant ELI ou NUMAC)." };
  if (h.endsWith("europa.eu")) return { kind: "official_guidance", publisher: h.startsWith("e-justice") ? "Union européenne — portail e-Justice" : "Commission européenne — Your Europe", note: EU_NOTE };
  if (h.endsWith("police.be")) return { kind: "official_guidance", publisher: "Police intégrée (police.be)", note: GUIDE_NOTE + " Certaines pages sont des actualités de zones de police." };
  if (h.endsWith("justice.belgium.be")) return { kind: "official_guidance", publisher: "SPF Justice", jurisdiction: "BE-FED", note: u.pathname.includes("nouvelles") ? NEWS_NOTE : GUIDE_NOTE };
  if (h.endsWith("rechtbanken-tribunaux.be")) return { kind: "official_guidance", publisher: "Ordre judiciaire — cours et tribunaux", jurisdiction: "BE-FED", note: GUIDE_NOTE };
  if (h.endsWith("onem.be")) return { kind: "official_guidance", publisher: "ONEM (Office national de l'emploi)", jurisdiction: "BE-FED", note: NEWS_NOTE };
  if (h.endsWith("emploi.belgique.be")) return { kind: "official_guidance", publisher: "SPF Emploi, Travail et Concertation sociale", jurisdiction: "BE-FED", note: GUIDE_NOTE };
  if (h.endsWith("fin.belgium.be")) return { kind: "official_guidance", publisher: "SPF Finances", note: GUIDE_NOTE };
  if (h.endsWith("belgium.be")) return { kind: "official_guidance", publisher: "Portail belgium.be (autorités fédérales)", note: GUIDE_NOTE };
  if (h.endsWith("be.brussels")) return { kind: "official_guidance", publisher: "Région de Bruxelles-Capitale", jurisdiction: "BE-BRU-REG", note: GUIDE_NOTE + " Brochure datée : vérifier qu'elle est à jour." };
  if (h.endsWith("vlaanderen.be")) return { kind: "official_guidance", publisher: "Vlaamse overheid", jurisdiction: "BE-VLG-REG", note: "Document de présentation du décret flamand (pas le texte publié au Moniteur belge). Citer le décret lui-même." };
  if (h.endsWith("wallonie.be")) return { kind: "official_guidance", publisher: "Service public de Wallonie", jurisdiction: "BE-WAL-REG", note: GUIDE_NOTE };
  return { kind: "secondary", publisher: h, note: "Source non classée : considérée comme secondaire tant qu'elle n'a pas été examinée." };
}

function sourceLanguage(url: string): Lang {
  if (/vlaanderen\.be/.test(url) || /\/nl[/_.]|_nl\b/.test(url)) return "nl";
  if (/\/en[/_.]/.test(url)) return "en";
  return "fr";
}

const bullet = (xs: string[] | undefined) => (xs ?? []).filter(Boolean).map((x) => `- ${x}`).join("\n");

/** Conversion fidèle d'une fiche de l'ancien format vers les sections du nouveau modèle (aucun texte ajouté). */
export function toSections(f: LegacyFiche, regionNames: Record<string, string>, labels: { court: string }) {
  const regional = Object.entries(f.regions ?? {}).map(([r, lines]) => `${regionNames[r] ?? r} :\n${bullet(lines)}`);
  const competences = f.competences.map((c) => (typeof c === "string" ? c : c.texte));
  const sections: Record<string, string> = {};
  const rule = bullet(f.regles);
  if (rule) sections.rule = rule;
  const variants = [...regional, competences.length ? bullet(competences) : ""].filter(Boolean).join("\n\n");
  if (variants) sections.regional_variants = variants;
  const deadlines = (f.delais ?? []).map(([what, when]) => `- ${what} : ${when}`).join("\n");
  if (deadlines) sections.deadlines = deadlines;
  const steps = (f.etapes ?? []).map((e, i) => `${i + 1}. ${e}`).join("\n");
  if (steps) sections.procedure = steps;
  const bodies = [bullet((f.contacts ?? []).map((c) => `${c.nom} — ${c.role}`)), f.tribunal ? `${labels.court} : ${f.tribunal}` : ""].filter(Boolean).join("\n");
  if (bodies) sections.competent_bodies = bodies;
  return sections;
}

export interface ImportReport {
  contentsCreated: number;
  versionsCreated: number;
  versionsSkipped: number;
  sourcesCreated: number;
  legacyCitations: number;
}

const DATA = new URL("../data/v1/", import.meta.url);

export async function loadLegacy() {
  const read = async (l: Lang) => JSON.parse(await readFile(new URL(`${l}.json`, DATA), "utf8"));
  const fr = await read("fr");
  const nl = await read("nl");
  const en = await read("en");
  return {
    verifie: fr.verifie as string,
    fr: { regions: fr.regions as Record<string, string>, fiches: fr.fiches as LegacyFiche[] },
    nl: { regions: nl.regions as Record<string, string>, fiches: nl.fiches as Record<string, Omit<LegacyFiche, "id">> },
    en: { regions: en.regions as Record<string, string>, fiches: en.fiches as Record<string, Omit<LegacyFiche, "id">> },
  };
}

const COURT_LABEL: Record<Lang, string> = { fr: "Juridiction compétente", nl: "Bevoegde rechtbank", en: "Competent court" };

export async function importLegacyV1(sql: Sql): Promise<ImportReport> {
  const data = await loadLegacy();
  const report: ImportReport = { contentsCreated: 0, versionsCreated: 0, versionsSkipped: 0, sourcesCreated: 0, legacyCitations: 0 };
  await sql.begin(async (tx) => {
    const [be] = await tx<{ id: string }[]>`select id from content.countries where iso2 = 'BE'`;
    const jur = new Map((await tx<{ id: string; code: string }[]>`select id, code from content.jurisdictions where country_id = ${be!.id}`).map((r) => [r.code, r.id]));
    const ter = new Map((await tx<{ id: string; code: string }[]>`select id, code from content.territories where country_id = ${be!.id}`).map((r) => [r.code, r.id]));
    const cat = new Map((await tx<{ id: string; slug: string }[]>`select id, slug from content.legal_categories`).map((r) => [r.slug, r.id]));

    // 1. Registre des sources (jamais écrasé : une adresse déjà connue est conservée telle quelle).
    const sourceId = new Map<string, string>();
    for (const f of data.fr.fiches) {
      for (const s of f.sources) {
        if (sourceId.has(s.url)) continue;
        const c = classify(s.url);
        const inserted = await tx<{ id: string }[]>`
          insert into content.legal_sources (country_id, jurisdiction_id, kind, title, reference, publisher, url, language_code, access_note)
          values (${be!.id}, ${c.jurisdiction ? jur.get(c.jurisdiction)! : null}, ${c.kind}, ${s.titre.slice(0, 500)}, null, ${c.publisher}, ${s.url},
                  ${sourceLanguage(s.url)}, ${("Importée de l'ancien site (étiquette d'origine : « " + (s.type ?? "?") + " »). " + c.note).slice(0, 1000)})
          on conflict (url) do nothing returning id`;
        if (inserted[0]) report.sourcesCreated++;
        const [row] = await tx<{ id: string }[]>`select id from content.legal_sources where url = ${s.url}`;
        sourceId.set(s.url, row!.id);
      }
    }

    // 2. Fiches et versions « à revalider ».
    for (const f of data.fr.fiches) {
      const mapping = CATEGORY_OVERRIDE[f.id] ?? CATEGORY[f.domaine ?? ""] ?? { category: "justice", subcategory: null };
      const levels = new Set(f.competences.map((c) => (typeof c === "string" ? "" : c.niveau)));
      const regions = Object.keys(f.regions ?? {});
      const jurisdictions = new Set<string>();
      if (levels.has("federal")) jurisdictions.add("BE-FED");
      if (levels.has("region")) for (const r of regions.length ? regions : Object.keys(REGION_JURISDICTION)) jurisdictions.add(REGION_JURISDICTION[r]!);
      if (levels.has("communaute")) for (const code of ["BE-CFR", "BE-VGM", "BE-DGM"]) if (jur.has(code)) jurisdictions.add(code);

      let [content] = await tx<{ id: string }[]>`select id from content.legal_contents where country_id = ${be!.id} and slug = ${f.id}`;
      if (!content) {
        [content] = await tx<{ id: string }[]>`
          insert into content.legal_contents (country_id, category_id, slug, subcategory, priority, review_frequency_months)
          values (${be!.id}, ${cat.get(mapping.category)!}, ${f.id}, ${mapping.subcategory}, ${PRIORITY[f.id] ?? 3}, ${f.frequence ?? 12})
          returning id`;
        report.contentsCreated++;
        for (const code of jurisdictions) {
          await tx`insert into content.legal_content_jurisdictions (content_id, jurisdiction_id) values (${content!.id}, ${jur.get(code)!}) on conflict do nothing`;
        }
        for (const r of regions) {
          await tx`insert into content.legal_content_territories (content_id, territory_id) values (${content!.id}, ${ter.get(REGION_TERRITORY[r]!)!}) on conflict do nothing`;
        }
      }

      for (const lang of ["fr", "nl", "en"] as Lang[]) {
        const legacyRef = `v1:${f.id}:${lang}`;
        const [exists] = await tx<{ id: string }[]>`select id from content.legal_content_versions where legacy_ref = ${legacyRef}`;
        if (exists) { report.versionsSkipped++; continue; }
        const t = lang === "fr" ? f : { ...f, ...data[lang].fiches[f.id]! };
        const regionNames = data[lang].regions;
        const [{ no }] = await tx<{ no: number }[]>`select coalesce(max(version_no), 0) + 1 as no from content.legal_content_versions
          where content_id = ${content!.id} and language_code = ${lang}` as unknown as [{ no: number }];
        const [v] = await tx<{ id: string }[]>`
          insert into content.legal_content_versions (content_id, language_code, version_no, status, origin, title, summary, legal_issue,
            sections, keywords, legacy_ref, change_summary)
          values (${content!.id}, ${lang}, ${no}, 'to_revalidate', 'import_v1', ${t.titre.slice(0, 200)}, ${t.enBref}, ${t.titre.slice(0, 500)},
            ${JSON.stringify(toSections(t as LegacyFiche, regionNames, { court: COURT_LABEL[lang] }))}::text::jsonb, ${t.motsCles ?? []}, ${legacyRef},
            ${"Import de l'ancien site, texte d'origine conservé tel quel"})
          returning id`;
        report.versionsCreated++;
        // Liens d'origine vers les sources (titres de la langue de la fiche quand ils existent).
        const titles = (t.sources ?? f.sources).map((s) => s.titre);
        for (const [i, s] of f.sources.entries()) {
          const r = await tx`insert into content.legacy_source_citations (version_id, source_id, legacy_label, legacy_title)
            values (${v!.id}, ${sourceId.get(s.url)!}, ${s.type === "officiel" ? "officiel" : "info"}, ${(titles[i] ?? s.titre).slice(0, 500)})
            on conflict do nothing`;
          report.legacyCitations += r.count;
        }
        if (lang === "fr") {
          await tx`insert into private.editorial_notes (content_id, version_id, author_id, body) values (${content!.id}, ${v!.id}, null,
            ${`Fiche importée de l'ancien site. L'ancien site affichait « vérifié le ${data.verifie} » : il s'agissait d'une vérification documentaire, PAS d'une validation juridique. Le dossier de relecture juridique de l'ancien site ne contient aucune remarque de juriste. Les sources d'origine ne citent pas d'article précis : chaque affirmation doit être rattachée à un extrait exact d'une source officielle avant toute revalidation.`})`;
        }
      }
    }
  });
  return report;
}

export { classify };
