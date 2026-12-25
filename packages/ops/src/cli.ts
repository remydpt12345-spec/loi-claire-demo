import { env } from "@loi-claire/config/env";
import { createSql, FEATURES, featureStates, setFeature, type Feature } from "@loi-claire/db";
import { createAuditor, inviteTester, listTesters, revokeTester, senderFromEnv, sendTemplated } from "@loi-claire/auth";
import { FEATURE_NAMES, runChecks, worst } from "./checks.ts";

/** Commandes d'exploitation (accès au serveur). Guide : docs/exploitation/12-que-faire-quand.md */
const HELP = `Commandes :
  verifier [--url https://...] [--alerter]     contrôle complet ; --alerter envoie un e-mail en cas de problème
  fermer-lawgan "motif"                         ferme Lawgan tout de suite
  suspendre <fonction> "motif"                  fonctions : ${FEATURES.join(", ")}
  retablir <fonction> "motif"
  coupures                                      état des coupures
  inviter <adresse> [fr|nl|en] [--envoyer]      crée une invitation à la bêta (affiche le lien ; --envoyer l'envoie aussi)
  testeurs                                      liste les accès à la bêta
  revoquer <identifiant> "motif"                retire un accès à la bêta
  tester-email <adresse>                        envoie un message d'essai`;

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const urlAt = args.indexOf("--url");
const url = urlAt >= 0 ? args[urlAt + 1] : undefined;
const [cmd, a, b] = args.filter((x, i) => !x.startsWith("--") && !(urlAt >= 0 && i === urlAt + 1));
const e = env();
const sql = createSql(e.DATABASE_URL, { max: 2, application: "loi-claire-exploitation" });
const ctx = () => ({ sql, audit: createAuditor(sql, e.BETTER_AUTH_SECRET), sender: senderFromEnv(e, sql) });
const beta = { secret: e.BETTER_AUTH_SECRET, siteUrl: e.PUBLIC_SITE_URL, maxTesters: e.BETA_MAX_TESTERS, accessDays: e.BETA_ACCESS_DAYS };

async function change(feature: string | undefined, suspended: boolean, reason: string | undefined) {
  if (!feature || !(FEATURES as readonly string[]).includes(feature)) throw new Error(`Fonction inconnue. Possibles : ${FEATURES.join(", ")}`);
  await setFeature(sql, feature as Feature, suspended, reason ?? "", { source: "server" });
  console.log(`${FEATURE_NAMES[feature as Feature]} : ${suspended ? "COUPÉ, effet immédiat." : "coupure levée."}`);
  if (feature === "lawgan" && !suspended) console.log("Lawgan ne rouvre que si toutes ses autres conditions sont remplies.");
}

try {
  switch (cmd) {
    case "verifier": {
      const checks = await runChecks(sql, e, { url, diskPath: process.env.BACKUP_DIR });
      for (const c of checks) console.log(`${{ ok: "OK      ", warn: "À VOIR  ", fail: "PROBLÈME" }[c.level]} ${c.message}`);
      const fails = checks.filter((c) => c.level === "fail");
      console.log(fails.length ? `\n${fails.length} problème(s). Voir docs/exploitation/12-que-faire-quand.md` : "\nRien d'urgent.");
      if (flags.has("--alerter") && fails.length) {
        if (!e.OPS_ALERT_EMAIL || e.EMAIL_PROVIDER === "disabled") console.log("Alerte non envoyée : OPS_ALERT_EMAIL ou fournisseur d'e-mails absent.");
        else {
          // Une alerte au plus toutes les 6 heures : une panne longue ne remplit pas la boîte.
          const [r] = await sql<{ n: number }[]>`select count(*)::int as n from private.email_deliveries where template = 'ops_alert' and status = 'accepted' and created_at > now() - interval '6 hours'`
            .catch(() => [{ n: 0 }]);
          if (r!.n) console.log("Alerte déjà envoyée il y a moins de 6 heures.");
          else console.log(await sendTemplated(sql, ctx().sender, { userId: null, to: e.OPS_ALERT_EMAIL, template: "ops_alert", locale: "fr", details: fails.map((c) => c.message) }, { direct: true })
            .catch(() => false) ? "Alerte envoyée." : "Alerte NON envoyée : l'envoi d'e-mails échoue.");
        }
      }
      process.exitCode = worst(checks) === "fail" ? 1 : 0;
      break;
    }
    case "fermer-lawgan": await change("lawgan", true, a); break;
    case "suspendre": await change(a, true, b); break;
    case "retablir": await change(a, false, b); break;
    case "coupures": for (const s of await featureStates(sql)) console.log(`${FEATURE_NAMES[s.feature].padEnd(20)} ${s.suspended ? `COUPÉ — ${s.reason}` : "en service"}`); break;
    case "inviter": {
      if (!a) throw new Error("Usage : inviter <adresse> [fr|nl|en] [--envoyer]");
      const r = await inviteTester(ctx(), null, beta, { email: a, language: b, sendEmail: flags.has("--envoyer") });
      if (r.bound) console.log("Cette personne a déjà un compte : son accès est ouvert.");
      else console.log(`Invitation créée (valable 14 jours, usage unique). ${flags.has("--envoyer") ? (r.emailed ? "E-mail accepté par le fournisseur." : "E-mail NON envoyé.") : "Rien n'a été envoyé."}\nLien personnel : ${r.link}`);
      break;
    }
    case "testeurs": {
      const names = { invited: "invité", active: "actif", expired: "terminé", revoked: "révoqué" };
      for (const t of await listTesters(sql, null)) console.log(`${t.id}  ${names[t.state].padEnd(8)}  ${t.email ?? "(adresse effacée)"}  fin d'accès ${t.accessExpiresAt.toISOString().slice(0, 10)}`);
      break;
    }
    case "revoquer": if (!a) throw new Error('Usage : revoquer <identifiant> "motif"'); await revokeTester(ctx(), null, a, b ?? ""); console.log("Accès révoqué, effet immédiat."); break;
    case "tester-email":
      if (!a) throw new Error("Usage : tester-email <adresse>");
      if (await sendTemplated(sql, ctx().sender, { userId: null, to: a, template: "delivery_test", locale: "fr" }, { direct: true })) console.log("Message accepté par le fournisseur. Vérifier la boîte de réception.");
      else {
        const [r] = await sql<{ error_code: string }[]>`select error_code from private.email_deliveries order by created_at desc limit 1`;
        console.log(`Échec : ${r?.error_code}. Voir docs/technique/emails.md`); process.exitCode = 1;
      }
      break;
    default: console.error(HELP); process.exitCode = 2;
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
