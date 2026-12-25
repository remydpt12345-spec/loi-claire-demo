import { armDemoAccounts } from "@loi-claire/auth";
import { env } from "@loi-claire/config/env";
import { createSql, trackTask } from "@loi-claire/db";
import { importLegacyV1 } from "./import-v1.ts";
import { refreshAlerts } from "./service.ts";
import { loadDemoPreview } from "./demo-preview.ts";
import { preparePublicDemo } from "./public-demo.ts";
import { prepareInteractiveDemo, refreshDemoDates } from "./interactive-demo.ts";
import { importCandidateOrganisms } from "./candidates.ts";
import { importCandidateCards } from "./candidate-cards.ts";
import { openingReport } from "./opening.ts";

const cmd = process.argv[2];
const sql = createSql(env().DATABASE_URL, { max: 1, application: "loi-claire-editorial-cli" });

try {
  if (cmd === "import-v1") {
    // Ajoute les 18 anciennes fiches « à revalider ». Idempotent : ne modifie ni n'écrase rien d'existant.
    const r = await importLegacyV1(sql);
    console.log(`Import v1 : ${r.contentsCreated} fiches, ${r.versionsCreated} versions créées (${r.versionsSkipped} déjà présentes), ` +
      `${r.sourcesCreated} sources inscrites, ${r.legacyCitations} liens d'origine. Statut : à revalider (jamais publié).`);
  } else if (cmd === "alerts") {
    // Contrôle périodique : signale (dates de révision, sources) sans jamais changer le statut d'une fiche.
    console.log(`Alertes ouvertes ajoutées : ${await trackTask(sql, "alerts", () => refreshAlerts(sql))}`);
  } else if (cmd === "demo-preview") {
    // Aperçu de démonstration : organismes, règles et signalements FICTIFS (base *_demo uniquement, refus sinon).
    const r = await loadDemoPreview(sql, env().BETTER_AUTH_SECRET);
    console.log(`Aperçu : ${r.resources} organismes fictifs, ${r.statements} règles fictives, ${r.flags} signalements fictifs.`);
  } else if (cmd === "interactive-demo") {
    // Démonstration interactive : MODÈLE fictif, dans une base *_demo neuve ; recopié ensuite pour chaque visiteur.
    if (env().APP_ENV !== "interactive_demo") throw new Error("interactive-demo exige APP_ENV=interactive_demo");
    console.log(JSON.stringify(await prepareInteractiveDemo(sql)));
  } else if (cmd === "interactive-demo-secrets") {
    // À chaque démarrage : second facteur des comptes fictifs, chiffré avec la clé de ce démarrage.
    if (env().APP_ENV !== "interactive_demo") throw new Error("interactive-demo-secrets exige APP_ENV=interactive_demo");
    await armDemoAccounts(sql, env().BETTER_AUTH_SECRET);
    await refreshDemoDates(sql);
  } else if (cmd === "public-demo") {
    // Démonstration publique : reconstruit la base *_demo (contenus fictifs) et donne au rôle du site la seule lecture utile.
    if (env().APP_ENV !== "public_demo") throw new Error("public-demo exige APP_ENV=public_demo");
    const r = await preparePublicDemo(sql, process.env.DEMO_SITE_ROLE ?? "");
    console.log(`Démonstration publique prête : ${r.sheets} fiches fictives en trois langues, ${r.organisms} organismes fictifs. Le site n'a qu'un droit de lecture.`);
  } else if (cmd === "import-candidates") {
    // Organismes candidats → BROUILLONS de l'atelier (jamais soumis ni publiés). Usage : import-candidates <fichier.json> <e-mail équipe>
    const [file, asEmail] = process.argv.slice(3);
    if (!file || !asEmail) throw new Error("Usage : import-candidates <fichier.json> <e-mail d'une personne de l'équipe>");
    const r = await importCandidateOrganisms(sql, { file, asEmail, auditSecret: env().BETTER_AUTH_SECRET, appEnv: env().APP_ENV });
    console.log(`Candidats : ${r.created} brouillon(s) créé(s), ${r.skipped} déjà présent(s). Rien n'est soumis ni publié.`);
  } else if (cmd === "import-candidate-cards") {
    // Fiches candidates (lot 2) → BROUILLONS de l'atelier, en français, néerlandais et anglais. Jamais soumises ni validées.
    const [asEmail] = process.argv.slice(3);
    if (!asEmail) throw new Error("Usage : import-candidate-cards <e-mail d'une personne de l'équipe>");
    const r = await importCandidateCards(sql, { asEmail, auditSecret: env().BETTER_AUTH_SECRET, appEnv: env().APP_ENV });
    console.log(`Fiches candidates : ${r.created} créée(s), ${r.skipped} déjà présente(s). Toutes en brouillon : rien n'est validé ni publié.`);
  } else if (cmd === "lawgan-opening") {
    // Lecture seule : dit ce qui manque avant l'ouverture. N'ouvre jamais Lawgan.
    const r = await openingReport(sql);
    console.log(`Politique d'ouverture v${r.policyVersion} (${r.policyStatus}) : ${r.ready ? "tous les critères sont remplis" : "Lawgan doit rester FERMÉ"}`);
    for (const c of r.criteria) console.log(`  ${{ met: "OK ", unmet: "NON", undecided: " ? " }[c.state]} ${c.key.padEnd(26)} ${c.measured}${c.missing.length ? ` — ${c.missing.slice(0, 6).join(" ; ")}` : ""}`);
  } else {
    console.error("Usage : import-v1 | alerts | demo-preview | public-demo | interactive-demo | interactive-demo-secrets | import-candidates <fichier.json> <e-mail> | import-candidate-cards <e-mail> | lawgan-opening");
    process.exitCode = 2;
  }
} finally {
  await sql.end();
}
