#!/usr/bin/env bash
# Еженедельный дайджест: запуск journal/digest.py на хосте по SSH.
#
# В контейнере агента нет python3 и sudo, поэтому локальный запуск из
# docs/editorial.md не работал. Обёртка делает то же, что journal-deploy.sh:
# переходит в этот worktree на хосте и запускает скрипт оттуда.
#
#   scripts/journal-digest.sh                  # сегодняшняя дата, создать/пропустить
#   scripts/journal-digest.sh --dry-run        # напечатать черновик, ничего не писать
#   scripts/journal-digest.sh --date 2026-12-13 --dry-run
#   scripts/journal-digest.sh --force          # перезаписать уже существующий
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -f "$ROOT/scripts/lib/script-switch.mjs" ] && command -v node >/dev/null 2>&1; then
  node "$ROOT/scripts/lib/script-switch.mjs" "script:journal-digest" || exit 0
fi
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
KEY="${KEY:-$ROOT/ops/ssh/id_ed25519_stratum}"
[ -f "$KEY" ] || KEY="/workspace/ops/ssh/id_ed25519_stratum"
KNOWN="${KNOWN:-$ROOT/ops/ssh/known_hosts}"
[ -f "$KNOWN" ] || KNOWN="/workspace/ops/ssh/known_hosts"
HOST_ROOT="${ROOT/#\/workspace//srv/stratum/volume}"

ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run|--force)
      ARGS+=("$1")
      shift
      ;;
    --date)
      if [ $# -lt 2 ] || ! printf '%s' "$2" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'; then
        echo "journal-digest: --date ждёт YYYY-MM-DD" >&2
        exit 2
      fi
      ARGS+=("$1" "$2")
      shift 2
      ;;
    *)
      echo "journal-digest: неизвестный аргумент: $1" >&2
      echo "использование: $0 [--dry-run] [--force] [--date YYYY-MM-DD]" >&2
      exit 2
      ;;
  esac
done

CMD="cd '$HOST_ROOT/journal' && sudo python3 digest.py"
if [ ${#ARGS[@]} -gt 0 ]; then
  CMD="$CMD $(printf '%q ' "${ARGS[@]}")"
fi

ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$CMD"
