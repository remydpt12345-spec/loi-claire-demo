#!/usr/bin/env bash
# À la fabrication de l'image : base neuve + données fictives, gardées comme copie d'origine. Les clés utilisées ici sont jetées.
set -euo pipefail
. conteneur/reglages.sh
. conteneur/donnees.sh
export PGDATA="$MODELE"
fabriquer
empreinte | tee "$MODELE.empreinte"
arreter_base
