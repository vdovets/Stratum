#!/usr/bin/env bash
# Деплой публичной витрины Spiral Stratum: infra/spiral-site → /opt/stacks/spiral-site/html.
#
# Использование:  scripts/deploy-spiral-site.sh
# Нужны: SSH-ключ агента (ops/ssh/id_ed25519_stratum), токен Portainer (/run/secrets),
# контейнер `npm` на хосте. Повторный запуск идемпотентен: статика заменяется,
# стек обновляется, proxy-host ищется по домену, сертификат выпускается один раз.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
SRC="$ROOT/infra/spiral-site/html"
COMPOSE="$ROOT/infra/spiral-site/docker-compose.yml"
DST="/opt/stacks/spiral-site/html"
STAMP="$(date +%Y%m%d-%H%M%S)"
DOMAIN="spiral.stratum.is"

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}
scp_file() {
  scp -P "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$1" "$HOST:/home/agent/$(basename "$1")"
}

if [ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ]; then
  echo "ВНИМАНИЕ: в дереве есть незакоммиченные изменения; деплой невоспроизводим." >&2
  exit 3
fi

echo "== статика"
find "$SRC" -type d -exec chmod 755 {} +
find "$SRC" -type f -exec chmod 644 {} +
ssh_run "sudo mkdir -p '$DST' && sudo chown -R agent:agent '$DST'"
tar -C "$SRC" -czf - . | ssh_run "tar -C '$DST' -xzf - && find '$DST' -type d -exec chmod 755 {} + && find '$DST' -type f -exec chmod 644 {} +"
echo "   /opt/stacks/spiral-site/html обновлён"

echo "== стек spiral-site"
node "$ROOT/scripts/portainer-stack.mjs" deploy spiral-site "$COMPOSE"
ssh_run "sudo docker restart spiral-site >/dev/null"

echo "== proxy-host $DOMAIN"
scp_file "$ROOT/scripts/npm-host.cjs"
OUT="$(ssh_run "sudo docker cp /home/agent/npm-host.cjs npm:/tmp/npm-host.cjs >/dev/null && sudo docker exec npm node /tmp/npm-host.cjs --domains '$DOMAIN' --forward-host spiral-site --forward-port 80")"
echo "$OUT"
HOST_ID="$(echo "$OUT" | grep -o 'id [0-9]*' | head -1 | awk '{print $2}')"
if [ -z "$HOST_ID" ]; then
  echo "не удалось определить id proxy-host" >&2
  exit 4
fi

echo "== сертификат $DOMAIN"
scp_file "$ROOT/scripts/npm-cert.mjs"
ssh_run "sudo docker cp /home/agent/npm-cert.mjs npm:/tmp/npm-cert.cjs >/dev/null && sudo docker exec npm node /tmp/npm-cert.cjs --domains '$DOMAIN' --host-id '$HOST_ID'"

echo "== проверка"
for i in 1 2 3 4 5; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$DOMAIN/" || true)"
  [ "$code" = "200" ] && break
  sleep 3
done
echo "https://$DOMAIN/ -> ${code:-?}"
[ "$code" = "200" ] || { echo "сайт не отдаёт 200" >&2; exit 5; }
