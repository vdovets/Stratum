#!/usr/bin/env bash
# Выкладка Spiral UI в живое дерево /workspace/infra/spiral-home с бэкапом,
# проверкой и откатом. Живое дерево — не origin/main (дополнительные вкладки),
# поэтому скрипт копирует подготовленное объединённое дерево целиком и
# страхует прежнее содержимое бэкапом.
# Использование:
#   scripts/dsh-spiral-home-deploy.sh --check
#   scripts/dsh-spiral-home-deploy.sh --apply <stamp> <src-dir>
#   scripts/dsh-spiral-home-deploy.sh --rollback <stamp>
# Переменные: SPIRAL_LIVE (по умолчанию /workspace/infra/spiral-home),
# SPIRAL_BAK_ROOT (по умолчанию /workspace/.cache/backups).
# Рестарт DSH — отдельно: node scripts/dsh-restart-guard.mjs --own-session
# (проверка) и --apply --own-session, либо host-скрипт scripts/dsh-restart-dsh.sh.
set -euo pipefail
LIVE="${SPIRAL_LIVE:-/workspace/infra/spiral-home}"
BAK_ROOT="${SPIRAL_BAK_ROOT:-/workspace/.cache/backups}"
MODE="${1:-}"
[ -n "$MODE" ] || { echo "usage: dsh-spiral-home-deploy.sh --check|--apply <stamp> <src-dir>|--rollback <stamp>" >&2; exit 2; }

syntax_check() {
  local dir="$1"
  [ -d "$dir" ] || { echo "нет каталога $dir" >&2; return 1; }
  [ -f "$dir/package.json" ] || { echo "нет $dir/package.json" >&2; return 1; }
  [ -f "$dir/client.js" ] || { echo "нет $dir/client.js" >&2; return 1; }
  node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$dir/package.json" || { echo "битый $dir/package.json" >&2; return 1; }
  local f
  for f in client.js index.js dispatcher.mjs memory.mjs; do
    [ -f "$dir/$f" ] || { echo "нет $dir/$f" >&2; return 1; }
    node --check "$dir/$f" || { echo "синтаксис $dir/$f не ок" >&2; return 1; }
  done
  for f in scheme.mjs selfdev.mjs updates.mjs checks.mjs; do
    if [ -f "$dir/$f" ]; then node --check "$dir/$f" || { echo "синтаксис $dir/$f не ок" >&2; return 1; }; fi
  done
  local v
  v=$(node -e 'process.stdout.write(String(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).version||""))' "$dir/package.json")
  [ -n "$v" ] || { echo "нет version в $dir/package.json" >&2; return 1; }
  echo "ok: $dir · версия $v"
}

restore() {
  local bak="$1"
  case "$LIVE" in
    */infra/spiral-home) ;;
    *) echo "отказ: LIVE=$LIVE не похож на .../infra/spiral-home" >&2; return 1 ;;
  esac
  [ -f "$bak/package.json" ] || { echo "отказ: нет бэкапа $bak/package.json" >&2; return 1; }
  rm -rf "$LIVE"
  mkdir -p "$LIVE"
  cp -a "$bak/." "$LIVE/"
  diff -rq "$LIVE" "$bak" >/dev/null || { echo "откат: расхождение с бэкапом $bak" >&2; return 1; }
  syntax_check "$LIVE" >/dev/null
  echo "откат выполнен из $bak; рестарт DSH — отдельно"
}

case "$MODE" in
  --check)
    syntax_check "$LIVE"
    ;;
  --apply)
    STAMP="${2:-}"; SRC="${3:-}"
    [ -n "$STAMP" ] && [ -n "$SRC" ] || { echo "usage: --apply <stamp> <src-dir>" >&2; exit 2; }
    [ -d "$SRC" ] || { echo "нет источника $SRC" >&2; exit 2; }
    syntax_check "$SRC"
    syntax_check "$LIVE" >/dev/null || { echo "живое дерево не прошло проверку до выкладки" >&2; exit 1; }
    BAK="$BAK_ROOT/$STAMP/spiral-home"
    if [ -e "$BAK_ROOT/$STAMP" ]; then echo "отказ: бэкап-каталог уже есть — $BAK_ROOT/$STAMP" >&2; exit 2; fi
    mkdir -p "$BAK_ROOT/$STAMP"
    cp -a "$LIVE" "$BAK"
    compare_backup=$(diff -rq "$LIVE" "$BAK" >/dev/null && echo ok || echo bad)
    [ "$compare_backup" = ok ] || { echo "отказ: бэкап не совпал с живым деревом" >&2; exit 1; }
    echo "бэкап: $BAK"
    cp -a "$SRC/." "$LIVE/"
    if ! diff -rq "$LIVE" "$SRC" >/dev/null; then
      echo "проверка: живое дерево не совпало с источником — откат" >&2
      diff -rq "$LIVE" "$SRC" >&2 || true
      restore "$BAK"
      exit 1
    fi
    if ! syntax_check "$LIVE" >/dev/null; then
      echo "проверка: syntax_check не ок — откат" >&2
      restore "$BAK"
      exit 1
    fi
    echo "выложено: $LIVE ← $SRC (версия $(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).version||"")' "$LIVE/package.json")); откат: $0 --rollback $STAMP"
    ;;
  --rollback)
    STAMP="${2:-}"
    [ -n "$STAMP" ] || { echo "usage: --rollback <stamp>" >&2; exit 2; }
    BAK="$BAK_ROOT/$STAMP/spiral-home"
    [ -d "$BAK" ] || { echo "нет бэкапа $BAK" >&2; exit 2; }
    restore "$BAK"
    ;;
  *)
    echo "usage: dsh-spiral-home-deploy.sh --check|--apply <stamp> <src-dir>|--rollback <stamp>" >&2
    exit 2
    ;;
esac
