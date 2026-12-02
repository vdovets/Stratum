#!/usr/bin/env bash
# Проверка собранного журнала ДО выкладки: тот же прогон, что journal-test.sh,
# но против локального HTTP-сервера на сервере с содержимым journal/dist.
#
#   scripts/journal-stage.sh              # авто + браузер
#   scripts/journal-stage.sh --no-browser # только HTTP/SEO/счётчик
#
# Ничего не публикует. journal/test-status.json и test-findings.json на время
# прогона подменяются и восстанавливаются, чтобы статус прода не смешивался
# со staging-прогоном.
#
# Отличия от прода: HSTS не проверяется (staging по http), остальное то же.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
KEY="${KEY:-$ROOT/ops/ssh/id_ed25519_stratum}"
[ -f "$KEY" ] || KEY="/workspace/ops/ssh/id_ed25519_stratum"
KNOWN="${KNOWN:-$ROOT/ops/ssh/known_hosts}"
[ -f "$KNOWN" ] || KNOWN="/workspace/ops/ssh/known_hosts"
HOST_ROOT="${ROOT/#\/workspace//srv/stratum/volume}"
IMAGE="stratum/journal-tests:1.0"
PORT_N="${STAGE_PORT:-8099}"
PW=1
[ "${1:-}" = "--no-browser" ] && PW=0

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

echo "== staging: собранный dist на 127.0.0.1:$PORT_N (браузер: $PW)"
ssh_run "bash -s" <<REMOTE
set -uo pipefail
DIST='$HOST_ROOT/journal/dist'
[ -d "\$DIST" ] || { echo 'нет dist — сначала соберите build.py'; exit 2; }
cd '$HOST_ROOT'
cp journal/test-status.json /tmp/stage-status.bak 2>/dev/null || true
cp journal/test-findings.json /tmp/stage-findings.bak 2>/dev/null || true
cd "\$DIST"
python3 -m http.server $PORT_N --bind 127.0.0.1 >/tmp/journal-stage.log 2>&1 &
SRV=\$!
sleep 1
sudo docker run --rm --network=host \
  -e JOURNAL_BASE=http://127.0.0.1:$PORT_N \
  -e JOURNAL_PLAYWRIGHT=$PW \
  -v '$HOST_ROOT:/workspace' -w /workspace '$IMAGE' \
  node scripts/journal-check.mjs
RC=\$?
kill \$SRV 2>/dev/null
cp /tmp/stage-status.bak journal/test-status.json 2>/dev/null || true
cp /tmp/stage-findings.bak journal/test-findings.json 2>/dev/null || true
exit \$RC
REMOTE
RC=$?
echo "== staging завершён с кодом $RC (статусы прода восстановлены)"
exit 0
