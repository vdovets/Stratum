#!/usr/bin/env bash
# Положить GitHub-токен в secrets/gh-token без риска испортить его вставкой.
#
# Зачем: при копировании из блокнота/чата в терминал легко притащить пробелы,
# переводы строк и невидимые символы. Скрипт вырезает всё лишнее, проверяет формат,
# пишет файл с правами 600 и сразу проверяет токен через API.
#
# Использование (в терминале панели, ввод без эха):
#   bash scripts/gh-token-set.sh
#   # затем вставить токен и нажать Enter
#
# Или из пайпа:  pbpaste | bash scripts/gh-token-set.sh
set -uo pipefail
FILE="${1:-/workspace/secrets/gh-token}"

if [ -t 0 ]; then
  printf 'вставьте GitHub-токен (ввод не отображается): ' >&2
  IFS= read -rs RAW
  echo >&2
else
  RAW="$(cat)"
fi

TOKEN="$(printf '%s' "$RAW" | tr -d '[:space:][:cntrl:]')"
unset RAW

case "$TOKEN" in
  github_pat_*|ghp_*) ;;
  *) echo "это не похоже на GitHub-токен (начало: ${TOKEN:0:12}…)" >&2; exit 2 ;;
esac
if [ "${#TOKEN}" -lt 40 ]; then echo "токен слишком короткий (${#TOKEN} символов)" >&2; exit 2; fi

umask 077
mkdir -p "$(dirname "$FILE")"
printf '%s' "$TOKEN" > "$FILE"
echo "записано: $FILE (${#TOKEN} символов, права $(stat -c %a "$FILE"))"

code=$(curl -s -o /tmp/gh-token-check.json -w '%{http_code}' -H "Authorization: Bearer $TOKEN" https://api.github.com/repos/vdovets/Stratum)
if [ "$code" = 200 ]; then
  node -e 'try{const r=require("/tmp/gh-token-check.json");console.log("доступ есть:",r.full_name,"push="+r.permissions.push,"admin="+r.permissions.admin)}catch(e){console.log("ответ не разобрался")}'
else
  echo "API ответил $code — токен не работает или без прав на репозиторий" >&2; exit 1
fi
unset TOKEN
