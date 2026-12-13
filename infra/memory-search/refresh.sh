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
# Запуск: systemd-таймер infra/memory-search/memory-search.timer (04:20 + разброс).
# Ручной прогон: sudo /srv/stratum/volume/infra/memory-search/refresh.sh
set -u

CONTAINER=${CONTAINER:-dsh}
SCRIPT=/workspace/scripts/memory-search.mjs
LOCKDIR=/run/memory-search-refresh.lock.d
LOG=${LOG:-/var/log/memory-search-refresh.log}

# Один прогон за раз: две одновременные сборки жгут CPU и затирают индекс.
if ! mkdir "$LOCKDIR" 2>/dev/null; then
  echo "$(date -Is) уже идёт (lock $LOCKDIR) — выходим" | tee -a "$LOG"
  exit 0
fi
trap 'rmdir "$LOCKDIR" 2>/dev/null || true' EXIT INT TERM

if ! docker exec "$CONTAINER" test -f "$SCRIPT" 2>/dev/null; then
  echo "$(date -Is) нет $SCRIPT в $CONTAINER — пропуск (ждёт мержа PR #552)" | tee -a "$LOG"
  exit 0
fi

start=$(date +%s)
docker exec -w /workspace "$CONTAINER" node scripts/memory-search.mjs --build >>"$LOG" 2>&1
rc=$?
dur=$(( $(date +%s) - start ))
echo "$(date -Is) memory-search --build: код $rc, ${dur}s" | tee -a "$LOG"
exit "$rc"
