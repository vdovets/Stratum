#!/bin/sh
# Ротация токенов stratum-mcp по календарю. Запускается таймером на хосте (root).
#
# Что делает:
#   1. спрашивает у plan.mjs, у кого срок подошёл (state — secrets/rotation.json);
#   2. для каждого такого клиента выпускает НОВЫЙ токен, оставляя старый рабочим
#      (окно ротации: в tokens.json появляется prev);
#   3. плейнтекст пишет в secrets/<client>.token (600) — его забирают в коннектор/профиль,
#      после замены окно закрывают `tokens.mjs confirm <client>`;
#   4. отмечает дату ротации и пишет строку в data/rotation.log;
#   5. пишет отметку в Kuma (монитор «Ротация токенов stratum»): up на успех, down на провал,
#      чтобы поломка была видна без чтения журнала. Если файла push-URL нет — только журнал.
#
# Почему через docker, а не напрямую: на хосте нет node, а образ node:24-alpine уже есть
# (из него собран сам стек). Сеть контейнеру не нужна — только локальные файлы.
#
# Ручной запуск:
#   sudo /usr/local/sbin/stratum-token-rotation --dry-run   # показать, что созрело
#   sudo /usr/local/sbin/stratum-token-rotation --now       # ротировать самого просроченного
#   sudo /usr/local/sbin/stratum-token-rotation --now dsh   # ротировать конкретного клиента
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
WANT_NEXT=0
# Push-URL монитора Kuma «Ротация токенов stratum» (600 root). Файла нет — просто
# нет уведомлений: ротация от этого не зависит.
KUMA_PUSH_FILE=${KUMA_PUSH_FILE:-/etc/stratum/kuma-rotation-push}
done_count=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1; shift ;;
    --now)
      shift
      if [ "$#" -gt 0 ] && [ "${1#--}" = "$1" ]; then FORCE="$1"; shift; else WANT_NEXT=1; fi
      ;;
    *) printf 'неизвестный аргумент: %s\n' "$1" >&2; exit 2 ;;
  esac
done

mkdir -p "$DATA"
log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG"; }

# Отметка в Kuma на ЛЮБОМ исходе (как в stratum-backup.sh): монитор получает пинг
# каждый запуск, значит его DOWN означает «таймер не работает или ротация падает»,
# а не «владелец забыл посмотреть». Без флага curl не валит под trap.
push_kuma() {
  [ "$DRY" = 1 ] && return 0
  [ -s "$KUMA_PUSH_FILE" ] || return 0
  curl -fsS -m 15 "$(cat "$KUMA_PUSH_FILE")?status=$1&msg=$2" >/dev/null 2>&1 || true
}

finish() {
  rc=$?
  if [ "$rc" -eq 0 ]; then
    push_kuma up "rotated-$done_count"
  else
    push_kuma down "failed-rc-$rc"
  fi
  exit "$rc"
}
trap finish EXIT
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
    "$IMAGE" "$@"
}

# Ошибка плана (битый rotation.json, нет клиентов) должна попасть в журнал, а не
# в стектрейс systemd: поэтому захватываем и вывод, и код возврата.
plan_out=$(in_node node /app/rotate/plan.mjs 2>&1) || {
  log "план ротации не построен: $plan_out"
  exit 1
}

if [ "$WANT_NEXT" = 1 ]; then
  FORCE=$(in_node node /app/rotate/plan.mjs --next 2>/dev/null || true)
  if [ -z "$FORCE" ]; then
    log "ротировать нечего: все клиенты внутри интервала"
    exit 0
  fi
fi

if [ -n "$FORCE" ]; then
  DUE=$(in_node node /app/rotate/plan.mjs 2>&1) || true
  case " $(printf '%s' "$DUE") " in
    *" $FORCE "*) ;;
    *) DUE="$FORCE" ;;
  esac
else
  DUE="$plan_out"
fi

if [ -z "$DUE" ]; then
  if [ "$DRY" = 1 ]; then
    log "dry-run: ротировать нечего ($(in_node node /app/rotate/plan.mjs --show 2>&1))"
  fi
  exit 0
fi

if [ "$DRY" = 1 ]; then
  for client in $DUE; do
    log "dry-run: созрел клиент $client (ротация не выполнялась)"
  done
  log "dry-run: итог — ничего не менялось"
  exit 0
fi

failed=0
for client in $DUE; do
  if out=$(in_node node /app/scripts/tokens.mjs rotate "$client" 2>&1); then
    printf '%s\n' "$out" >> "$LOG"
    if in_node node /app/rotate/plan.mjs --mark "$client" >> "$LOG" 2>&1; then
      done_count=$((done_count + 1))
      log "клиент $client: новый токен выдан, старый работает до confirm; плейнтекст в $SECRETS/$client.token"
    else
      failed=$((failed + 1))
      log "клиент $client: токен выдан, но дата ротации не записана — проверьте $STATE"
    fi
  else
    printf '%s\n' "$out" >> "$LOG"
    failed=$((failed + 1))
    log "клиент $client: ротация не выполнена (см. строки выше; вероятно, окно уже открыто)"
  fi
done

if [ "$failed" -gt 0 ]; then
  log "итог: ротировано $done_count, ошибок $failed; незакрытые окна закрываются tokens.mjs confirm <client>"
  exit 1
fi
log "итог: ротировано $done_count клиент(ов), окно закрывается tokens.mjs confirm <client> после замены у клиента"
exit 0
