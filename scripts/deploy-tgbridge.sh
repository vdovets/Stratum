#!/usr/bin/env bash
# Деплой моста Telegram: infra/tgbridge/bridge.js → /opt/stacks/tgbridge/app/bridge.js
#
# Использование:  scripts/deploy-tgbridge.sh [--no-restart]
# Нужен SSH-ключ агента (ops/ssh/id_ed25519_stratum) и токен Portainer в /run/secrets.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
KEY="${KEY:-$ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$ROOT/ops/ssh/known_hosts}"
SRC="$ROOT/infra/tgbridge/bridge.js"
DST="/opt/stacks/tgbridge/app/bridge.js"
STAMP="$(date +%Y%m%d-%H%M%S)"

[ -f "$SRC" ] || { echo "нет $SRC" >&2; exit 1; }
node --check "$SRC"

echo "== деплой $SRC → $HOST:$DST"
ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
  "sudo cp '$DST' '$DST.bak-$STAMP' && sudo tee /tmp/bridge.js.new >/dev/null && \
   sudo install -m 644 /tmp/bridge.js.new '$DST' && \
   echo '   бэкап: $DST.bak-$STAMP' && \
   sudo sha256sum '$DST' | cut -c1-16" < "$SRC"

if [ "${1:-}" = "--no-restart" ]; then
  echo "== без рестарта (--no-restart)"
  exit 0
fi

echo "== рестарт контейнера tgbridge"
TOKEN="$(tr -d '\r\n' < /run/secrets/portainer-token)"
curl -sS -X POST -H "X-API-Key: $TOKEN" \
  -o /dev/null -w '   restart: %{http_code}\n' \
  'https://infra.offlinenet.io/api/endpoints/3/docker/containers/tgbridge/restart?t=10'
sleep 6
curl -sS -H "X-API-Key: $TOKEN" \
  'https://infra.offlinenet.io/api/endpoints/3/docker/containers/tgbridge/logs?stdout=1&stderr=1&tail=5' \
  | tr -d '\000-\010' | tail -4
