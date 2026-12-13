#!/usr/bin/env bash
# Копия состояния моста для реестра тем: поток и имя темы живут только там.
# Запуск: bash scripts/fetch-bridge-state.sh
# Кладёт в inbox/bridge/state.json (каталог вне git); реестр подхватывает сам.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
SRC="${SRC:-/opt/stacks/tgbridge/data/state.json}"
DST="$ROOT/inbox/bridge/state.json"

if [ ! -f "$KEY" ]; then
  echo "ошибка: нет ключа $KEY — скопировать состояние моста нечем" >&2
  exit 1
fi

mkdir -p "$(dirname "$DST")"
ssh -i "$KEY" -o UserKnownHostsFile="$KNOWN" -p "$PORT" "$HOST" "cat '$SRC'" > "$DST.tmp"
mv "$DST.tmp" "$DST"
chmod 600 "$DST"
echo "состояние моста: $(wc -c < "$DST") байт → $DST"
