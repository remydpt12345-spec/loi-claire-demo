/**
 * Au démarrage : la configuration est vérifiée, puis l'identité de la base. Un site hébergé qui se trompe de base
 * s'arrête aussitôt. Ensuite, toutes les heures : purge des données expirées et alertes éditoriales, dont chaque
 * réussite est notée (ops.task_runs). Désactivable par PURGE_AUTOMATIQUE=false. Les journaux ne contiennent que des
 * compteurs et des codes, jamais de contenu ni d'adresse.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startService } = await import("./lib/startup");
  await startService();
}

/** Erreur du serveur : un code et le type de route, jamais l'adresse demandée ni le message (données personnelles possibles). */
export async function onRequestError(err: unknown, _req: unknown, ctx: { routePath?: string; routeType?: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("./lib/startup");
  await reportError(err, ctx);
}
