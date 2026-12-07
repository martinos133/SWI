#!/usr/bin/env bash
# Ručné nasadenie aktuálnej verzie z tohto počítača na server.
# Bežne netreba: po pushi do main nasadí aplikáciu GitHub Actions (.github/workflows/ci.yml).
#   ./deploy/deploy.sh            – zostaví image, prenesie ho na server a reštartuje aplikáciu
#   ./deploy/deploy.sh --seed     – navyše naplní databázu ukážkovými dátami (prepíše ju!)
#
# Image sa zostavuje mimo servera: server má iba 2 GB RAM a beží na ňom aj iná prevádzka.
set -euo pipefail

SERVER="${SERVER:-root@89.167.0.160}"
cd "$(dirname "$0")/.."
REV="$(git rev-parse --short=7 HEAD)"
TAG="swi:$REV"

echo "==> Zostavujem $TAG (linux/amd64)"
docker buildx build --platform linux/amd64 --load -t "$TAG" .

echo "==> Aktualizujem nasadzovací skript na serveri"
scp -q deploy/remote-deploy.sh "$SERVER:/opt/swi/deploy-image.sh"
ssh "$SERVER" chmod 700 /opt/swi/deploy-image.sh

echo "==> Prenášam image na $SERVER"
docker save "$TAG" | gzip -1 | ssh "$SERVER" /opt/swi/deploy-image.sh deploy "$REV"

if [[ "${1:-}" == "--seed" ]]; then
  echo "==> Ukážkové dáta"
  ssh "$SERVER" docker exec swi node_modules/.bin/tsx prisma/seed.ts
fi
