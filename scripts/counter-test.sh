#!/usr/bin/env bash
# Герметичные тесты счётчика: города, k-anonymity, приватность, IPv6, миграция,
# CORS. Идут на сервере в временном каталоге, прод не трогают.
#
#   scripts/counter-test.sh          # все проверки
#   scripts/counter-test.sh -v       # подробно
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
KEY="${KEY:-$ROOT/ops/ssh/id_ed25519_stratum}"
[ -f "$KEY" ] || KEY="/workspace/ops/ssh/id_ed25519_stratum"
KNOWN="${KNOWN:-$ROOT/ops/ssh/known_hosts}"
[ -f "$KNOWN" ] || KNOWN="/workspace/ops/ssh/known_hosts"
HOST_ROOT="${ROOT/#\/workspace//srv/stratum/volume}"

ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
  "cd '$HOST_ROOT' && python3 infra/counter/test_cities.py $*"
