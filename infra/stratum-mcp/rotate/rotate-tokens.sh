#!/bin/sh
# Ротация токенов stratum-mcp по календарю. Запускается таймером на хосте (root).
#
# Что делает:
#   1. спрашивает у plan.mjs, у кого срок подошёл (state — secrets/rotation.json);
#   2. для каждого такого клиента выпускает НОВЫЙ токен, оставляя старый рабочим
#      (окно ротации: в tokens.json появляется prev);
#   3. плейнтекст пишет в secrets/<client>.token (600) — его забирают в коннектор/профиль,
#      после замены окно закрывают `tokens.mjs confirm <client>`;
#   4. отмечает дату ротации и пишет строку в data/rotation.log.
#
# Почему через docker, а не напрямую: на хосте нет node, а образ node:24-alpine уже есть
# (из него собран сам стек). Сеть контейнеру не нужна — только локальные файлы.
#
# Ручной запуск:
#   sudo /usr/local/sbin/stratum-token-rotation --dry-run   # показать, что созрело
#   sudo /usr/local/sbin/stratum-token-rotation --now dsh   # ротировать клиента сейчас
#
# Откат: scripts/install-stratum-token-rotation.sh --remove (см. README в этом каталоге).
set -eu

SECRETS=${SECRETS:-/opt/stacks/stratum-mcp/secrets}
DATA=${DATA:-/opt/stacks/stratum-mcp/data}
APP=${APP:-/srv/stratum/volume/infra/stratum-mcp}
IMAGE=${IMAGE:-node:24-alpine}
STATE="$SECRETS/rotation.json"
LOG="$DATA/rotation.log"
DRY=0
FORCE=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1; shift ;;
    --now)
      shift
      # Имя клиента необязательно: без него берём первого созревшего (см. plan.mjs).
      if [ "$#" -gt 0 ] && [ "${1#--}" = "$1" ]; then FORCE="$1"; shift; else FORCE="__next__"; fi
      ;;
    *) printf 'неизвестный аргумент: %s\n' "$1" >&2; exit 2 ;;
  esac
done

mkdir -p "$DATA"
log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG"; }

if [ ! -f "$STATE" ]; then
  log "нет $STATE: сначала установка (scripts/install-stratum-token-rotation.sh --apply)"
  exit 1
fi
if [ ! -f "$SECRETS/tokens.json" ]; then
  log "нет $SECRETS/tokens.json: нечего ротировать"
  exit 1
fi

# plan.mjs и tokens.mjs живут в репозитории (ro) и запускаются в контейнере node.
in_node() {
  docker run --rm --network none \
    -v "$APP":/app:ro \
    -v "$SECRETS":/secrets \
    -e TOKENS_DIR=/secrets \
    -e TOKENS_FILE=/secrets/tokens.json \
    -e STATE=/secrets/rotation.json \
    -e FORCE="$FORCE" \
    "$IMAGE" "$@"
}

if [ "$FORCE" = "__next__" ]; then
  # --now без имени: dry-run списка, берём первую строку.
  FORCE=$(in_node node /app/rotate/plan.mjs | head -n 1)
  if [ -z "$FORCE" ]; then
    log "ротировать нечего: все клиенты внутри интервала"
    exit 0
  fi
fi

DUE=$(in_node node /app/rotate/plan.mjs)
if [ -z "$DUE" ]; then
  if [ "$DRY" = 1 ]; then
    log "dry-run: ротировать нечего; $(in_node node /app/rotate/plan.mjs --show)"
  fi
  exit 0
fi

status=0
for client in $DUE; do
  if [ "$DRY" = 1 ]; then
    log "dry-run: созрел клиент $client (ротация не выполнялась)"
    continue
  fi
  if out=$(in_node node /app/scripts/tokens.mjs rotate "$client" 2>&1); then
    printf '%s\n' "$out" >> "$LOG"
    in_node node /app/rotate/plan.mjs --mark "$client" >> "$LOG"
    log "клиент $client: новый токен выдан, старый работает до confirm; плейнтекст в $SECRETS/$client.token"
  else
    printf '%s\n' "$out" >> "$LOG"
    log "клиент $client: ротация не выполнена (см. строки выше; вероятно, окно уже открыто)"
    status=1
  fi
done

log "итог: окно ротации открыто; закрывается командой tokens.mjs confirm <client> после замены у клиента"
exit "$status"
