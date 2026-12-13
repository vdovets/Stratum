#!/bin/sh
# Снимок реестра тем: прогон из контейнера dsh, результат — файл для витрин.
#
# Почему из контейнера: доступ к API DSH, секрет Plane и копия состояния моста
# живут только там. На хосте их нет, и копировать секреты на хост — лишняя
# точка утечки (тот же довод, что у plane-engine-run.sh).
#
# Что делает: один прогон `topics-registry.mjs --json`, атомарная запись в
# /workspace/inbox/registry/registry.json — файл видят бот, портал и PWA.
#
# Переменные (для отладки): DSH_CONTAINER, REGISTRY_SCRIPT, REGISTRY_OUT.
set -u

CONTAINER="${DSH_CONTAINER:-dsh}"
SCRIPT="${REGISTRY_SCRIPT:-/workspace/scripts/topics-registry.mjs}"
OUT="${REGISTRY_OUT:-/workspace/inbox/registry/registry.json}"
LOCK=/run/registry.lock

# Перекрытие прогонов: один прогон за раз, иначе два писателя на один файл.
exec 9>"$LOCK" || exit 1
if ! flock -n 9; then
  echo "$(date -Is) занято: предыдущий прогон ещё идёт — пропуск"
  exit 0
fi

mkdir -p "$(dirname "$OUT")"
TMP="$OUT.tmp"

if ! docker exec "$CONTAINER" sh -c "cd /workspace && node $SCRIPT --json" > "$TMP" 2>/tmp/registry.err; then
  echo "$(date -Is) ошибка прогона реестра:" >> /tmp/registry.err
  cat /tmp/registry.err >&2
  # Старый снимок не трогаем: пусть витрины показывают прошлый факт, а не пустоту.
  rm -f "$TMP"
  exit 1
fi

mv "$TMP" "$OUT"
chmod 644 "$OUT"
echo "$(date -Is) реестр: $(wc -c < "$OUT") байт → $OUT"
