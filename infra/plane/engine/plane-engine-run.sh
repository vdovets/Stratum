#!/bin/sh
# Прогон движка Plane из контейнера dsh.
#
# Почему из контейнера: там уже лежат секрет Plane (/run/secrets/plane.env) и
# доступ к API DSH, которым движок читает сессии. На хосте этих вещей нет, а
# копировать секреты на хост — лишняя точка утечки.
#
# Что делает: один прогон `plane-engine.mjs --apply`, лог в /var/log/plane-engine.log,
# при ошибке движок сам пишет в тему «Планер · алерты» (7450) — не чаще раза в час.
#
# Переменные (для отладки): DSH_CONTAINER, ENGINE_SCRIPT, ENGINE_LOG.
set -u

LOG="${ENGINE_LOG:-/var/log/plane-engine.log}"
CONTAINER="${DSH_CONTAINER:-dsh}"
SCRIPT="${ENGINE_SCRIPT:-/workspace/scripts/plane-engine.mjs}"
LOCK=/run/plane-engine.lock

# Перекрытие прогонов: окно 5 минут рассчитано на один прогон за раз.
exec 9>"$LOCK" || exit 1
if ! flock -n 9; then
  echo "$(date -Is) занято: предыдущий прогон ещё идёт — пропуск" >> "$LOG"
  exit 0
fi

start=$(date +%s)
out=$(docker exec "$CONTAINER" node "$SCRIPT" --apply --alert-on-error 2>&1)
code=$?
echo "$(date -Is) exit=$code $(($(date +%s) - start))s" >> "$LOG"
printf '%s\n' "$out" >> "$LOG"

if [ "$code" -ne 0 ]; then
  # Контейнер недоступен — алерт движка не уйдёт: это видно в логе и в systemd.
  echo "$(date -Is) прогон не удался (docker exec $CONTAINER): код $code" >&2
  exit "$code"
fi
