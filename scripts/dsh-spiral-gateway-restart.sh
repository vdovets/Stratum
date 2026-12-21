#!/usr/bin/env bash
# Перезапуск MCP-шлюза spiral-gateway после обновления кода шлюза (E6.14).
# Запуск на хосте stratum (root/sudo, нужен docker):
#   bash scripts/dsh-spiral-gateway-restart.sh --stamp <stamp> --verify-cmd "node /workspace/scripts/dsh-gateway-check.mjs --admin" [--delay 0]
#   bash scripts/dsh-spiral-gateway-restart.sh --rollback <stamp> [--verify-cmd "..."]
# Перед вызовом в <бэкап>/<stamp>/gateway-index.mjs должен лежать старый index.mjs
# (бэкап делается до git pull новым кодом; без бэкапа скрипт отказывается работать).
# Порядок: проверка синтаксиса нового кода в контейнере dsh → пауза → docker restart
# spiral-gateway → verify-cmd (ожидание) → при сбое восстановление старого index.mjs
# (tmp + mv), повторный restart и базовая проверка (dsh-gateway-check.mjs).
# Лог и статус: /srv/stratum/volume/.cache/dsh-gateway-restart.log и -status.json.
# Переменные для тестов: SPIRAL_GATEWAY_LIVE, SPIRAL_BAK_ROOT, SPIRAL_GATEWAY_LOG,
#   SPIRAL_GATEWAY_STATUS, SPIRAL_DSH_CONTAINER, SPIRAL_GATEWAY_CONTAINER,
#   SPIRAL_GATEWAY_CONTAINER_PATH, SPIRAL_GATEWAY_BASIC_VERIFY,
#   SPIRAL_GATEWAY_WAIT_SEC, SPIRAL_GATEWAY_WAIT_ITERS.
set -uo pipefail

USAGE="использование: $0 --stamp <stamp> --verify-cmd <команда> [--delay <сек>] | --rollback <stamp> [--verify-cmd <команда>]"
MODE=apply; STAMP=""; VERIFY_CMD=""; DELAY=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --stamp|--rollback|--verify-cmd|--delay)
      if [ "$#" -lt 2 ]; then echo "$USAGE" >&2; exit 2; fi
      case "$1" in
        --stamp) STAMP="$2" ;;
        --rollback) MODE=rollback; STAMP="$2" ;;
        --verify-cmd) VERIFY_CMD="$2" ;;
        --delay) DELAY="$2" ;;
      esac
      shift 2 ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
done
if [ -z "$STAMP" ]; then echo "$USAGE" >&2; exit 2; fi
if [ "$MODE" = "apply" ] && [ -z "$VERIFY_CMD" ]; then echo "$USAGE" >&2; exit 2; fi

CACHE_DIR=/srv/stratum/volume/.cache
LIVE="${SPIRAL_GATEWAY_LIVE:-/srv/stratum/volume/infra/spiral-home/gateway/index.mjs}"
BAK_ROOT="${SPIRAL_BAK_ROOT:-$CACHE_DIR/backups}"
BAK="$BAK_ROOT/$STAMP/gateway-index.mjs"
LOG="${SPIRAL_GATEWAY_LOG:-$CACHE_DIR/dsh-gateway-restart.log}"
STATUS="${SPIRAL_GATEWAY_STATUS:-$CACHE_DIR/dsh-gateway-restart-status.json}"
DSH="${SPIRAL_DSH_CONTAINER:-dsh}"
GW="${SPIRAL_GATEWAY_CONTAINER:-spiral-gateway}"
GW_PATH="${SPIRAL_GATEWAY_CONTAINER_PATH:-/workspace/infra/spiral-home/gateway/index.mjs}"
BASIC_VERIFY="${SPIRAL_GATEWAY_BASIC_VERIFY:-node /workspace/scripts/dsh-gateway-check.mjs}"
WAIT_SEC="${SPIRAL_GATEWAY_WAIT_SEC:-2}"
WAIT_ITERS="${SPIRAL_GATEWAY_WAIT_ITERS:-30}"

mkdir -p "$(dirname "$LOG")" "$(dirname "$STATUS")"
exec >>"$LOG" 2>&1
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
json_escape() { printf '%s' "$1" | sed 's/[\\"]/\\&/g'; }
write_status() { printf '%s\n' "$1" > "$STATUS"; }
say() { echo "[$(now)] $*"; }

if [ ! -f "$BAK" ]; then
  say "отказ: нет бэкапа старого index.mjs: $BAK"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"error\":\"no-backup\"}"
  exit 2
fi

wait_verify() {
  local cmd="$1" i
  for i in $(seq 1 "$WAIT_ITERS"); do
    if docker exec "$DSH" sh -c "$cmd"; then return 0; fi
    sleep "$WAIT_SEC"
  done
  return 1
}

restore_backup() {
  mkdir -p "$(dirname "$LIVE")"
  cp "$BAK" "$LIVE.tmp" || return 1
  mv "$LIVE.tmp" "$LIVE" || return 1
  return 0
}

if [ "$MODE" = "rollback" ]; then
  say "rollback: восстановление старого index.mjs из $BAK"
  if ! restore_backup; then
    say "rollback: не удалось восстановить $LIVE"
    write_status "{\"ok\":false,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"error\":\"restore-failed\"}"
    exit 1
  fi
  docker restart "$GW" >/dev/null
  cmd="${VERIFY_CMD:-$BASIC_VERIFY}"
  if wait_verify "$cmd"; then
    say "rollback ok"
    write_status "{\"ok\":true,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"action\":\"rollback\",\"rolled_back\":true}"
    exit 0
  fi
  say "rollback: проверка после восстановления не прошла"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"action\":\"rollback\",\"rolled_back\":true,\"rollback_ok\":false}"
  exit 1
fi

say "apply: stamp=$STAMP, live=$LIVE, проверка синтаксиса $GW_PATH в $DSH"
if ! docker exec "$DSH" node --check "$GW_PATH"; then
  say "отказ: синтаксическая ошибка нового index.mjs — рестарт не выполнялся"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"error\":\"syntax\"}"
  exit 1
fi
if [ "$DELAY" -gt 0 ] 2>/dev/null; then sleep "$DELAY"; fi
say "перезапуск $GW"
if ! docker restart "$GW" >/dev/null; then
  say "ошибка docker restart $GW"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"error\":\"restart-failed\"}"
  exit 1
fi
if wait_verify "$VERIFY_CMD"; then
  say "verify ok — рестарт шлюза завершён"
  write_status "{\"ok\":true,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"restarts\":1}"
  exit 0
fi

say "verify failed — авто-откат старого index.mjs из $BAK"
rb=0; ok2=0
if restore_backup; then rb=1; else say "откат: не удалось восстановить $LIVE"; fi
if [ "$rb" = "1" ]; then
  if docker restart "$GW" >/dev/null; then
    if wait_verify "$BASIC_VERIFY"; then ok2=1; fi
  else
    say "откат: docker restart $GW не прошёл"
  fi
fi
if [ "$rb" = "1" ] && [ "$ok2" = "1" ]; then
  say "авто-откат выполнен, базовая проверка ок"
else
  say "авто-откат НЕ подтверждён (rb=$rb ok=$ok2) — нужна ручная проверка"
fi
write_status "{\"ok\":false,\"ts\":\"$(now)\",\"stamp\":\"$(json_escape "$STAMP")\",\"rolled_back\":$( [ "$rb" = "1" ] && echo true || echo false ),\"rollback_ok\":$( [ "$ok2" = "1" ] && echo true || echo false ),\"restarts\":2}"
exit 1
