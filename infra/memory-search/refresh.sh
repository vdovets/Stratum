#!/bin/sh
# Догонка индекса памяти: memory-search --build в контейнере dsh.
#
# Почему в контейнере: node, скрипт и /workspace живут там; Ollama — на хосте,
# но мост виден из контейнера (172.20.0.1:11434), поэтому сеть есть.
#
# Инкрементальность — внутри скрипта: файл с тем же sha1 не пересчитывается,
# поэтому ежедневный прогон стоит секунды. Чекпоинт каждые 20 файлов: оборванный
# прогон продолжается, а не начинается заново.
#
# Замок — flock ВНУТРИ контейнера: он живёт, пока жив процесс сборки. `mkdir`-замок
# на хосте после kill -9 (OOM, TimeoutStartSec) остался бы навсегда и молча
# блокировал бы все следующие ночи, а orphan-процесс внутри контейнера — нет.
#
# Коды: 0 — собрано или нечего собирать; 1 — поломка инфраструктуры (нет контейнера).
# Запуск: systemd-таймер infra/memory-search/memory-search.timer (04:20 + разброс).
# Ручной прогон: sudo /srv/stratum/volume/infra/memory-search/refresh.sh
set -u

CONTAINER=${CONTAINER:-dsh}
SCRIPT=/workspace/scripts/memory-search.mjs
LOCK=/tmp/memory-search.lock
LOG=${LOG:-/var/log/memory-search-refresh.log}

log() { echo "$(date -Is) $*" | tee -a "$LOG"; }
fail() { log "$*"; exit 1; }

# 1. Контейнер должен быть жив: это ошибка инфраструктуры, а не «ещё не смёржено».
running=$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null) \
  || fail "нет контейнера $CONTAINER — проверьте docker"
[ "$running" = "true" ] || fail "контейнер $CONTAINER не запущен (running=$running)"

# 2. Скрипта ещё нет в main (до мержа PR #552) — честный пропуск, не ошибка.
if ! docker exec "$CONTAINER" test -f "$SCRIPT" 2>/dev/null; then
  log "нет $SCRIPT в $CONTAINER — пропуск (ждёт мержа PR #552)"
  exit 0
fi

# 3. flock нужен для замка; нет его — это поломка образа, а не «уже идёт».
docker exec "$CONTAINER" test -x /usr/bin/flock 2>/dev/null \
  || fail "в $CONTAINER нет /usr/bin/flock — замок невозможен, образ изменился"

# 4. Замок: пробный захват, чтобы отличить «уже идёт» от падения сборки.
if ! docker exec "$CONTAINER" flock -n "$LOCK" true 2>/dev/null; then
  log "внутри $CONTAINER уже идёт сборка (замок $LOCK занят) — выходим"
  exit 0
fi

start=$(date +%s)
docker exec -w /workspace "$CONTAINER" flock -n "$LOCK" \
  node scripts/memory-search.mjs --build >>"$LOG" 2>&1
rc=$?
dur=$(( $(date +%s) - start ))
log "memory-search --build: код $rc, ${dur}s"
exit "$rc"
