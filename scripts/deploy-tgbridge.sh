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
SRC_DIR="$ROOT/infra/tgbridge"
DST_DIR="/opt/stacks/tgbridge/app"
STAMP="$(date +%Y%m%d-%H%M%S)"

for f in "$SRC_DIR"/*.js; do
  [ -f "$f" ] || { echo "нет js-файлов в $SRC_DIR" >&2; exit 1; }
  node --check "$f"
done

# Гейт: перед выкладкой проверяем, что API процесса dsh web отвечает и список сессий читается.
# Если API сломался (например, после обновления DSH) — деплой останавливается.
if [ "${1:-}" != "--skip-smoke" ]; then
  echo "== smoke-тест API перед деплоем"
  if ! node "$ROOT/scripts/api-smoke.mjs" --quick --timeout 30; then
    echo "API не прошёл smoke-тест — деплой остановлен (--skip-smoke, чтобы пропустить)" >&2
    exit 1
  fi
fi

echo "== деплой $SRC_DIR/*.js → $HOST:$DST_DIR"
for f in "$SRC_DIR"/*.js; do
  name="$(basename "$f")"
  echo "   • $name"
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
    "sudo cp '$DST_DIR/$name' '$DST_DIR/$name.bak-$STAMP' 2>/dev/null; \
     sudo tee /tmp/$name.new >/dev/null && sudo install -m 644 /tmp/$name.new '$DST_DIR/$name' && \
     sudo sha256sum '$DST_DIR/$name' | cut -c1-16" < "$f"
done
echo "   бэкапы: $DST_DIR/*.bak-$STAMP"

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
