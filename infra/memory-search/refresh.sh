#!/bin/sh
# Догонка индекса памяти: memory-search --build в контейнере memory-index.
#
# Почему в контейнере: node, скрипт и /workspace живут там; Ollama — на хосте,
# но мост виден из контейнера (172.20.0.1:11434), поэтому сеть есть.
# Почему не dsh (13.12): рестарт агентского контейнера убивал сборку. Сервис
# memory-index — тот же образ стека dsh, только спит; замок и чекпоинты те же.
#
# Инкрементальность — внутри скрипта: файл с тем же sha1 не пересчитывается,
# поэтому ежедневный прогон стоит секунды. Чекпоинт каждые 20 файлов идёт в
# `.cache/memory-index.json.partial`, а живой индекс подменяется одним rename
# только по завершении: поиск во время сборки не отвечает по обрезку.
#
# Замок — flock ВНУТРИ контейнера: он живёт, пока жив процесс сборки. `mkdir`-замок
# на хосте после kill -9 (OOM, TimeoutStartSec) остался бы навсегда и молча
# блокировал бы все следующие ночи, а orphan-процесс внутри контейнера — нет.
#
# Тревога: push-монитор Kuma «Индекс памяти» (URL в /etc/stratum/kuma-memory.push, 600).
# up — сборка прошла (в сообщении число файлов и расхождений), down — сломалась
# инфраструктура или сборка упала. Без URL работа идёт как раньше, без пуша.
#
# Коды: 0 — собрано или нечего собирать; 1 — поломка инфраструктуры (нет контейнера).
# Запуск: systemd-таймер infra/memory-search/memory-search.timer (04:20 + разброс).
# Ручной прогон: sudo /srv/stratum/volume/infra/memory-search/refresh.sh
set -u

# memory-index после выноса (13.12); dsh — запасной путь на время перехода.
CONTAINER=${CONTAINER:-memory-index}
SCRIPT=/workspace/scripts/memory-search.mjs
LOCK=/tmp/memory-search.lock
LOG=${LOG:-/var/log/memory-search-refresh.log}
KUMA_FILE=${KUMA_PUSH_FILE:-/etc/stratum/kuma-memory.push}
LOG_KEEP=${LOG_KEEP:-2000}

log() { echo "$(date -Is) $*" | tee -a "$LOG"; }

kuma_push() {
  # $1 — status (up/down), $2 — короткий код без пробелов: сообщение уходит в query.
  [ -s "$KUMA_FILE" ] || return 0
  url=$(cat "$KUMA_FILE")
  if ! curl -fsS -m 15 -G "$url" --data-urlencode "status=$1" --data-urlencode "msg=$2" >/dev/null 2>&1; then
    log "push в Kuma не дошёл ($1/$2) — монитор может остаться в прежнем состоянии"
  fi
}

# systemd убивает oneshot по таймауту (SIGTERM) — без trap монитор об этом
# не узнает, а интервал 50 ч заметит только через двое суток.
on_term() {
  log "остановлен сигналом (таймаут/OOM?) — сборка не завершена"
  kuma_push down killed-timeout
  exit 1
}
trap on_term TERM INT

fail() {
  # Первый аргумент — русский текст для лога, второй — код для монитора.
  log "$2: $1"
  kuma_push down "$2"
  exit 1
}

# Лог растёт по строке на файл: держим хвост, чтобы не заводить logrotate.
trim_log() {
  [ -f "$LOG" ] || return 0
  lines=$(wc -l < "$LOG" 2>/dev/null || echo 0)
  if [ "$lines" -gt "$LOG_KEEP" ]; then
    tail -n "$LOG_KEEP" "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
  fi
}

# 1. Контейнер должен быть жив: это ошибка инфраструктуры, а не «ещё не смёржено».
running=$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null) \
  || fail "нет контейнера $CONTAINER — проверьте docker" no-container
[ "$running" = "true" ] || fail "контейнер $CONTAINER не запущен (running=$running)" container-stopped

# 2. Скрипта ещё нет в main — честный пропуск, не ошибка.
if ! docker exec "$CONTAINER" test -f "$SCRIPT" 2>/dev/null; then
  log "нет $SCRIPT в $CONTAINER — пропуск (ждёт мержа PR #552)"
  kuma_push down no-script
  trim_log
  exit 0
fi

# 3. flock нужен для замка; нет его — это поломка образа, а не «уже идёт».
docker exec "$CONTAINER" test -x /usr/bin/flock 2>/dev/null \
  || fail "в $CONTAINER нет /usr/bin/flock — замок невозможен, образ изменился" no-flock

# 4. Замок: пробный захват, чтобы отличить «уже идёт» от падения сборки.
if ! docker exec "$CONTAINER" flock -n "$LOCK" true 2>/dev/null; then
  log "внутри $CONTAINER уже идёт сборка (замок $LOCK занят) — выходим"
  kuma_push up lock-busy
  trim_log
  exit 0
fi

start=$(date +%s)
docker exec -w /workspace "$CONTAINER" flock -n "$LOCK" \
  node scripts/memory-search.mjs --build >>"$LOG" 2>&1
rc=$?
dur=$(( $(date +%s) - start ))

if [ "$rc" -eq 3 ]; then
  # Скрипт сам держит замок: «уже идёт сборка» — не сбой, а нормальный случай
  # (например, ручная сборка в то же время). Монитор не должен падать.
  log "memory-search --build: идёт другая сборка (код 3) — не мешаем"
  kuma_push up lock-busy
  trim_log
  exit 0
fi
if [ "$rc" -ne 0 ]; then
  log "memory-search --build: код $rc, ${dur}s"
  kuma_push down "build-failed-rc$rc"
  trim_log
  exit "$rc"
fi

# 5. Сверка: индекс мог не догнать правки, сделанные во время сборки. Это не
# поломка, но число расхождений полезно видеть в сообщении монитора.
check=$(docker exec -w /workspace "$CONTAINER" node scripts/memory-search.mjs --check 2>&1 | tail -1)
drift=$(printf '%s' "$check" | sed -n 's/.*расхождений \([0-9][0-9]*\).*/\1/p')
files=$(printf '%s' "$check" | sed -n 's/.*индекс: \([0-9][0-9]*\) документов.*/\1/p')
log "memory-search --build: код 0, ${dur}s; $check"
# Состояние для документов и страниц (решение 0023): числа меняются, поэтому живут
# в файле, а не в тексте. Витрина та же, что у индекса, — общий том.
STATE_DIR=/srv/stratum/volume/var/state
( install -d "$STATE_DIR" 2>/dev/null || mkdir -p "$STATE_DIR" ) || true
printf '{"container":"%s","code":0,"finishedAt":"%s","documents":%s,"drift":%s,"durationSec":%s}\n' \
  "$CONTAINER" "$(date -Is)" "${files:-0}" "${drift:-0}" "$dur" \
  > "$STATE_DIR/memory.json.tmp" 2>/dev/null \
  && mv "$STATE_DIR/memory.json.tmp" "$STATE_DIR/memory.json" \
  && log "состояние записано: $STATE_DIR/memory.json" || log "состояние не записано ($STATE_DIR)"
# Выжимка recall живёт в .cache/recall (постоянный том — переживает рестарт),
# ночью пересобирается в dsh (там DSH_HOME с журналами); лёгкий FTS5-каталог и
# тяжёлое обслуживание (integrity_check, optimize, VACUUM) — в memory-index.
# Не валим монитор вектора, если они не обновились: вкладка «Память» покажет дрейф.
dsh_running=$(docker inspect -f '{{.State.Running}}' dsh 2>/dev/null || true)
if [ "$dsh_running" = "true" ]; then
  docker exec -w /workspace dsh node scripts/recall.mjs --build >>"$LOG" 2>&1 \
    || log "выжимка recall не пересобрана (не критично)"
else
  log "dsh не запущен — выжимка recall не пересобрана (не критично)"
fi
docker exec -w /workspace "$CONTAINER" node scripts/memory.mjs --build >>"$LOG" 2>&1 \
  || log "лёгкий каталог не обновлён (не критично)"
docker exec -e TMPDIR=/tmp -w /workspace "$CONTAINER" node scripts/memory.mjs --maintenance >>"$LOG" 2>&1 \
  || log "обслуживание FTS5 (integrity_check/VACUUM/optimize) не выполнено (не критично)"
if [ "$dsh_running" = "true" ]; then
  docker exec -w /workspace dsh node scripts/memory-health.mjs --record >>"$LOG" 2>&1 \
    || log "история памяти не записана (не критично)"
else
  log "dsh не запущен — история памяти не записана"
fi
if [ -z "$files" ] || [ -z "$drift" ]; then
  # Проверка не дала чисел (индекса нет, node/docker упал) — это не успех.
  kuma_push down check-failed
else
  kuma_push up "files-$files-drift-$drift"
fi
trim_log
exit 0
