#!/bin/sh
# Na serveri ako /opt/swi/deploy-image.sh. Načíta image SWI zo vstupu (docker save | gzip),
# reštartuje kontajner a počká, kým je zdravý. Ak nová verzia nenaštartuje, vráti predchádzajúcu.
#
#   ručne (deploy/deploy.sh):  docker save swi:abc1234 | gzip | ssh root@server /opt/swi/deploy-image.sh deploy abc1234
#   GitHub Actions:            kľúč „github-actions-swi“ má v authorized_keys vynútený tento príkaz
#                              (restrict,command=…), nič iné s ním na serveri spustiť nejde.
set -eu

LOG=/var/log/swi-deploy.log
exec 9>/var/lock/swi-deploy.lock
flock 9

[ $# -eq 0 ] && set -- ${SSH_ORIGINAL_COMMAND:-}
[ "${1:-}" = deploy ] || { echo "použitie: deploy <commit>" >&2; exit 2; }
REV=$(printf '%s' "${2:-}" | tr -cd '0-9a-f' | cut -c1-7)
[ ${#REV} -eq 7 ] || { echo "neplatný commit" >&2; exit 2; }
TAG="swi:$REV"

# Ak sa spojenie počas reštartu preruší, nasadenie aj tak dobehne.
trap '' HUP PIPE
say() {
  echo "$(date -u +%FT%TZ) [$REV] $*" >>"$LOG"
  echo "==> $*" 2>/dev/null || true
}

start() {
  docker rm -f swi >/dev/null 2>&1 || true
  docker run -d --name swi --restart unless-stopped \
    --network dokploy-network \
    --memory 384m --memory-swap 768m --cpus 0.5 \
    --log-opt max-size=10m --log-opt max-file=3 \
    --env-file /opt/swi/swi.env \
    -v swi-data:/data "$1" >>"$LOG" 2>&1
}

healthy() {
  for _ in $(seq 1 50); do
    case "$(docker inspect -f '{{.State.Health.Status}}' swi 2>/dev/null || echo none)" in
      healthy) return 0 ;;
      unhealthy | none) return 1 ;;
    esac
    sleep 3
  done
  return 1
}

say "načítavam image $TAG"
gunzip | docker load >>"$LOG" 2>&1
docker image inspect "$TAG" >/dev/null 2>&1 || { say "vo vstupe nie je image $TAG"; exit 1; }

PREV=$(docker inspect -f '{{.Config.Image}}' swi 2>/dev/null || true)

say "reštartujem kontajner (doteraz ${PREV:-žiadny})"
start "$TAG"
if healthy; then
  say "beží $TAG"
  docker images swi --format '{{.Repository}}:{{.Tag}}' | grep -vx -e "$TAG" -e "${PREV:-$TAG}" \
    | xargs -r docker rmi >>"$LOG" 2>&1 || true
  exit 0
fi

say "nová verzia nie je zdravá, výpis kontajnera je v $LOG"
docker logs --tail 40 swi >>"$LOG" 2>&1 || true
if [ -n "$PREV" ] && [ "$PREV" != "$TAG" ]; then
  start "$PREV"
  if healthy; then say "vrátená predchádzajúca verzia $PREV"; else say "ani $PREV nenaštartovala"; fi
fi
exit 1
