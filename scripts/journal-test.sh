#!/usr/bin/env bash
# Браузерный прогон журнала в контейнере Playwright + обновление статусов.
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

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

if ! ssh_run "sudo docker image inspect '$IMAGE' >/dev/null 2>&1"; then
  echo "== сборка образа $IMAGE"
  ssh_run "sudo docker build -t '$IMAGE' '$HOST_ROOT/infra/journal-tests'"
fi

echo "== прогон tests"
ssh_run "sudo docker run --rm -e JOURNAL_PLAYWRIGHT=1 -v '$HOST_ROOT:/workspace' -w /workspace '$IMAGE' node scripts/journal-check.mjs"
RC=$?
echo "== тесты завершены с кодом $RC (1 = есть свежий FAIL, смотри journal/test-status.json)"
exit 0
