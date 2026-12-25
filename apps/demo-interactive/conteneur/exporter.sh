#!/usr/bin/env bash
# Paquet autonome de la démonstration : seulement le code nécessaire, pris dans Git (donc ni secret local, ni brouillon).
# Usage, depuis loi-claire/ :  bash apps/demo-interactive/conteneur/exporter.sh [dossier du dépôt de la démonstration]
set -euo pipefail
[ -z "${1:-}" ] || set -- "$(realpath "$1")"
[ -z "$(git status --porcelain -- apps packages package.json pnpm-lock.yaml pnpm-workspace.yaml)" ] || { echo "Des changements ne sont pas enregistrés dans Git."; exit 1; }
nom="loi-claire-demo-interactive-$(git rev-parse --short HEAD)" sortie="$PWD/livraison" tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$sortie" "$tmp/$nom"
git archive HEAD package.json pnpm-lock.yaml pnpm-workspace.yaml packages apps/web apps/demo-interactive | tar -x -C "$tmp/$nom"
cd "$tmp/$nom"
rm -rf apps/web/{e2e,e2e-demo,e2e-interactive,test,apercu,playwright*.ts} apps/demo-interactive/test packages/*/test packages/*/vitest.config.ts apps/*/vitest.config.ts apps/web/scripts
cp apps/demo-interactive/conteneur/render.yaml render.yaml
cp apps/demo-interactive/conteneur/Dockerfile.dockerignore .dockerignore
printf "node_modules/\n.next/\n.env*\n*.tsbuildinfo\napps/demo-interactive/migrations/\napps/demo-interactive/conteneur/preparer.mjs\n" > .gitignore
node apps/demo-interactive/conteneur/neutraliser.mjs .
cp apps/demo-interactive/conteneur/LISEZMOI.md README.md
# « exporter.sh <dossier> » copie aussi le paquet dans un dossier (dépôt GitHub de la démonstration), sans toucher à son .git.
if [ -n "${1:-}" ]; then [ -d "$1/.git" ] || { echo "$1 n'est pas un dépôt Git."; exit 1; }; rsync -a --delete --exclude .git ./ "$1/"; fi
cd .. && rm -f "$sortie/$nom.zip" && zip -qr "$sortie/$nom.zip" "$nom"
echo "livraison/$nom.zip"; sha256sum "$sortie/$nom.zip"; du -h "$sortie/$nom.zip"
