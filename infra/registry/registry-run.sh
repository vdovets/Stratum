#!/bin/sh
# Снимок реестра тем: прогон из контейнера dsh, результат — файл для витрин.
#
# Почему из контейнера: доступ к API DSH, секрет Plane и копия состояния моста
# живут только там. На хосте их нет, и копировать секреты на хост — лишняя
# точка утечки (тот же довод, что у plane-engine-run.sh).
#
# Важно: путь снимка — это путь ВНУТРИ контейнера (`/workspace` = том
# `/srv/stratum/volume`). Писать снаружи нельзя: на хосте каталога `/workspace`
# нет, и запись молча создавала файл в несуществующем месте.
#
# Переменные (для отладки): DSH_CONTAINER, REGISTRY_SCRIPT, REGISTRY_OUT.
set -u

CONTAINER="${DSH_CONTAINER:-dsh}"
SCRIPT="${REGISTRY_SCRIPT:-/workspace/scripts/topics-registry.mjs}"
OUT="${REGISTRY_OUT:-/workspace/inbox/registry/registry.json}"
BRIDGE="${REGISTRY_BRIDGE:-http://tgbridge:8098}"   # живой источник тем
LOCK=/run/registry.lock

# Перекрытие прогонов: один прогон за раз, иначе два писателя на один файл.
exec 9>"$LOCK" || exit 1
if ! flock -n 9; then
  echo "$(date -Is) занято: предыдущий прогон ещё идёт — пропуск"
  exit 0
fi

# Кавычки одинарные: аргументы раскрывает уже контейнер, а не хост.
if ! docker exec "$CONTAINER" sh -c 'mkdir -p "$(dirname "$0")" && cd /workspace && node "$1" --bridge "$2" --json > "$0.tmp" && mv "$0.tmp" "$0"' "$OUT" "$SCRIPT" "$BRIDGE"; then
  echo "$(date -Is) ошибка прогона реестра" >&2
  exit 1
fi

SIZE=$(docker exec "$CONTAINER" sh -c 'wc -c < "$0"' "$OUT" | tr -d ' ')
echo "$(date -Is) реестр: ${SIZE} байт → ${OUT} (внутри ${CONTAINER})"
