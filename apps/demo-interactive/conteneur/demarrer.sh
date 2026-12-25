#!/usr/bin/env bash
# Démarrage. À CHAQUE fois, même après une panne : données fictives remises à neuf et contrôlées, nouvelles clés, puis le site.
# Rien d'une vie précédente n'est réutilisé : tous les espaces visiteurs, sessions et codes disparaissent.
set -euo pipefail
. conteneur/reglages.sh
. conteneur/donnees.sh
dire() { echo "{\"at\":\"$(date -u +%FT%TZ)\",\"event\":\"donnees\",\"etat\":\"$1\"}"; }
export PORT="${PORT:-10000}"
export PUBLIC_SITE_URL="${PUBLIC_SITE_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$PORT}}"
export BETTER_AUTH_SECRET="$(hasard 32 hex)" DATA_ENCRYPTION_KEY="$(hasard 32 base64)"
rm -f /srv/prise/.s.PGSQL.*
if remettre; then dire "remises a neuf"
else
  dire "copie abimee, fabrication complete"
  fabriquer
  if [ -s "$MODELE.empreinte" ] && [ "$(empreinte)" != "$(cat "$MODELE.empreinte")" ]; then dire "donnees inattendues, arret"; arreter_base immediate; exit 1; fi
  dire "refabriquees"
fi
A="$(hasard 24 hex)"; M="$(hasard 24 hex)"
admin <<SQL
alter role lcdemo_site password '$A';
alter role lcdemo_gestion password '$M';
SQL
DATABASE_URL="postgres://lcdemo_site:$A@127.0.0.1:5433/lc_modele_demo" node conteneur/preparer.mjs interactive-demo-secrets
export DATABASE_URL="postgres://lcdemo_site:$A@127.0.0.1:5433/lc_commune_demo" DEMO_MANAGER_URL="postgres://lcdemo_gestion:$M@127.0.0.1:5433/postgres"
unset A M
MALLOC_ARENA_MAX=2 node --max-old-space-size="${DEMO_NODE_MB:-256}" src/start.ts & SITE=$!
arret() { kill -TERM "$SITE" 2>/dev/null || true; wait "$SITE" 2>/dev/null || true; arreter_base immediate; }
trap 'arret; exit 0' TERM INT
wait "$SITE" && CODE=0 || CODE=$?
arret
exit "$CODE"
