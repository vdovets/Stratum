#!/usr/bin/env bash
# Проверка собранного журнала ДО выкладки: тот же прогон, что journal-test.sh,
# но против локального HTTP-сервера на сервере с содержимым journal/dist.
#
#   scripts/journal-stage.sh              # авто + браузер
#   scripts/journal-stage.sh --no-browser # только HTTP/SEO/счётчик
#
# Ничего не публикует. Результаты пишутся в journal/test-status-stage.json и
# test-findings-stage.json (в git не хранятся): статус прода не смешивается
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
sudo rm -f journal/test-status-stage.json journal/test-findings-stage.json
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
cd '$HOST_ROOT'
python3 -c 'import json;d=json.load(open("journal/test-status-stage.json"));t=d.get("tests",{});stale=sorted(k for k,v in t.items() if v.get("stale"));bad=sorted((k,v.get("status"),(v.get("note") or "")[:60]) for k,v in t.items() if not v.get("stale") and v.get("status")!="pass");print("== не pass:",len(bad),"из",d.get("total"),"; stale:",len(stale));[print("  ",k,st,n) for k,st,n in bad];[print("  stale",k) for k in stale]' || true
kill \$SRV 2>/dev/null
exit \$RC
REMOTE
RC=$?
echo "== staging завершён с кодом $RC (статусы прода восстановлены)"
exit 0
