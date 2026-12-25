# Démonstration interactive de Loi Claire : UNE boîte autonome (PostgreSQL + site), sans aucun service extérieur.
# Depuis loi-claire/ :  docker build -f apps/demo-interactive/conteneur/Dockerfile -t loi-claire-demo .
# Rien de secret n'entre dans l'image : clés, mots de passe et codes sont fabriqués à chaque démarrage (demarrer.sh).
FROM node:22-bookworm-slim AS fabrique
ENV NEXT_TELEMETRY_DISABLED=1 CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app
COPY . .
RUN npm install -g pnpm@10.28.0 && pnpm install --frozen-lockfile
RUN pnpm --filter @loi-claire/web build && rm -rf apps/web/.next/cache
# Les deux commandes de préparation deviennent un seul fichier : l'outil qui les compile ne part pas en ligne.
RUN pnpm --filter @loi-claire/demo-interactive exec esbuild ../../packages/editorial/src/cli.ts --bundle --platform=node --format=esm --target=node22 \
      --outfile=conteneur/preparer.mjs --log-level=warning \
      --banner:js="import{createRequire as __r}from'node:module';import{fileURLToPath as __f}from'node:url';const require=__r(import.meta.url),__filename=__f(import.meta.url);" \
 && cp -r packages/db/migrations apps/demo-interactive/migrations
RUN find . -name node_modules -prune -exec rm -rf {} + \
 && pnpm install --prod --frozen-lockfile --filter @loi-claire/web... --filter @loi-claire/demo-interactive

FROM postgres:16-bookworm
COPY --from=fabrique /usr/local/bin/node /usr/local/bin/node
COPY --from=fabrique --chown=postgres:postgres /app /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PGDATA=/srv/donnees
WORKDIR /app/apps/demo-interactive
RUN mkdir -p /srv/donnees /srv/prise /srv/modele && chown postgres:postgres /srv /srv/donnees /srv/prise /srv/modele
USER postgres
RUN bash conteneur/fabriquer-modele.sh
EXPOSE 10000
ENTRYPOINT ["bash", "conteneur/demarrer.sh"]
