#!/bin/sh
# Свежесть индекса памяти: builtAt старше 36 ч → down в Kuma «Свежесть памяти».
# Отдельный монитор от «Индекса памяти» (id 29): тот отвечает «сборка прошла?»,
# а этот — «индекс вообще свежий?». Если ночной сборки не было, id 29 промолчит
# (heartbeat 50 ч), а этот сработает на 36-м часу.
#
# Push-URL: /etc/stratum/kuma-memory-fresh.push (600, в git не попадает).
# Индекс читаем с хоста из общего тома: /srv/stratum/volume/.cache/memory-index.json.
# Возраст считаем по UTC builtAt, а не по mtime файла.
# Тесты: infra/memory-search/freshness.test.mjs (без сети; curl подменяется).
set -u

INDEX_FILE="${MEMORY_INDEX_FILE:-/srv/stratum/volume/.cache/memory-index.json}"
URL_FILE="${KUMA_MEMORY_FRESH_FILE:-/etc/stratum/kuma-memory-fresh.push}"
LIMIT_H="${FRESH_LIMIT_HOURS:-36}"
CURL_BIN="${CURL_BIN:-curl}"

if [ ! -s "$URL_FILE" ]; then
  echo "нет $URL_FILE — нечего пушить" >&2
  exit 1
fi
URL=$(cat "$URL_FILE")

push() {
  # $1 — status (up|down), $2 — короткий код без пробелов: уходит в msg.
  "$CURL_BIN" -fsS -m 15 "$URL?status=$1&msg=$2" >/dev/null 2>&1 || true
}

if [ ! -s "$INDEX_FILE" ]; then
  push down no-index
  echo "down: индекса нет ($INDEX_FILE)"
  exit 0
fi

BUILT=$(grep -oE '"builtAt"[[:space:]]*:[[:space:]]*"[^"]+"' "$INDEX_FILE" 2>/dev/null | head -n 1 | sed -E 's/^"builtAt"[[:space:]]*:[[:space:]]*"//; s/"$//')
AGE=""
if [ -n "$BUILT" ]; then
  BUILT_TS=$(date -u -d "$BUILT" +%s 2>/dev/null) || BUILT_TS=""
  if [ -n "$BUILT_TS" ]; then
    NOW_TS=$(date -u +%s)
    AGE=$(( (NOW_TS - BUILT_TS) / 3600 ))
    [ "$AGE" -lt 0 ] && AGE=0
  fi
fi

if [ -z "$AGE" ]; then
  push down parse-error
  echo "down: индекс не читается ($INDEX_FILE)"
  exit 0
fi

if [ "$AGE" -gt "$LIMIT_H" ]; then
  STATUS=down
else
  STATUS=up
fi
push "$STATUS" "age-${AGE}h"
echo "$STATUS: индекс собран ${AGE} ч назад (лимит ${LIMIT_H} ч)"
exit 0
