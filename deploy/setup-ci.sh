#!/usr/bin/env bash
# Jednorazové zapnutie automatického nasadenia z GitHub Actions. Spúšťa sa z tohto počítača:
#   ./deploy/setup-ci.sh
# 1. vytvorí SSH kľúč pre GitHub Actions (~/.ssh/swi_github_actions), ak ešte neexistuje,
# 2. nahrá na server nasadzovací skript /opt/swi/deploy-image.sh,
# 3. povolí kľúč na serveri iba na spustenie tohto skriptu (restrict,command=…).
# Súkromný kľúč potom treba vložiť do GitHubu ako secret SWI_DEPLOY_SSH_KEY (návod v DEPLOY.md).
set -euo pipefail

SERVER="${SERVER:-root@89.167.0.160}"
KEY="${KEY:-$HOME/.ssh/swi_github_actions}"
cd "$(dirname "$0")/.."

if [[ ! -f "$KEY" ]]; then
  echo "==> Vytváram kľúč $KEY"
  ssh-keygen -q -t ed25519 -N "" -C github-actions-swi -f "$KEY"
fi

echo "==> Nahrávam nasadzovací skript na $SERVER"
scp -q deploy/remote-deploy.sh "$SERVER:/opt/swi/deploy-image.sh"
ssh "$SERVER" chmod 700 /opt/swi/deploy-image.sh

echo "==> Povoľujem kľúč na serveri (iba nasadenie)"
BODY="$(awk '{print $2}' "$KEY.pub")"
ssh "$SERVER" "grep -qF '$BODY' ~/.ssh/authorized_keys || echo 'restrict,command=\"/opt/swi/deploy-image.sh\" ssh-ed25519 $BODY github-actions-swi' >> ~/.ssh/authorized_keys"

echo
echo "Hotovo. Posledný krok urob v GitHube:"
echo "  Settings → Secrets and variables → Actions → New repository secret"
echo "  Name: SWI_DEPLOY_SSH_KEY, Secret: obsah súboru $KEY"
echo "  (skopíruješ ho príkazom: pbcopy < $KEY)"
