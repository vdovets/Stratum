#!/usr/bin/env bash
# Форма секрета БЕЗ печати значения: длина, права, имена ключей и классы символов.
#
# Зачем: 09.12 агент проверял «в каком формате файл секрета» через
# `head -c 120 | sed`, маска не совпала с форматом (key=value, а не JSON), и пароль
# приложения SMTP попал в чат (docs/incidents.md). Правило «не печатать секреты»
# без дешёвой замены нарушается под давлением задачи, поэтому замена — вот она.
#
# Использование:
#   bash scripts/secret-shape.sh /run/secrets/yandex-smtp
#   bash scripts/secret-shape.sh /tmp/dsh-secrets/plane-pat --pattern '^plane_api_[a-f0-9]{32}$'
#
# Печатает только: размер, права, имена ключей, длину значения, состав символов
# (прописные/строчные/цифры/прочие) и результат проверки по --pattern.
# НИКОГДА не печатает само значение — в том числе при ошибке.
set -uo pipefail

FILE="${1:-}"
PATTERN=""
shift $(( $# > 0 ? 1 : 0 )) || true
while [ "$#" -gt 0 ]; do
  case "$1" in
    --pattern) PATTERN="${2:-}"; shift 2 ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$FILE" ]; then
  echo "использование: bash scripts/secret-shape.sh <путь> [--pattern REGEX]" >&2
  exit 2
fi
if [ ! -f "$FILE" ]; then
  echo "нет файла: $FILE" >&2
  exit 3
fi

# Состав строки в терминах классов символов — «строчные+цифры», «смешанный» и т. п.
classify() {
  local value="$1"
  local has_lower=0 has_upper=0 has_digit=0 has_other=0 ch
  local i=0 len=${#value}
  while [ "$i" -lt "$len" ]; do
    ch="${value:$i:1}"
    case "$ch" in
      [a-z]) has_lower=1 ;;
      [A-Z]) has_upper=1 ;;
      [0-9]) has_digit=1 ;;
      *) has_other=1 ;;
    esac
    i=$((i + 1))
  done
  local out=""
  [ "$has_lower" = 1 ] && out="${out}строчные "
  [ "$has_upper" = 1 ] && out="${out}прописные "
  [ "$has_digit" = 1 ] && out="${out}цифры "
  [ "$has_other" = 1 ] && out="${out}прочие "
  echo "${out:-пусто}"
}

SIZE="$(wc -c < "$FILE" | tr -d ' ')"
MODE="$(stat -c '%a' "$FILE" 2>/dev/null || echo '?')"
echo "файл: $FILE"
echo "размер: $SIZE байт · права: $MODE"

if [ "$MODE" != "600" ] && [ "$MODE" != "400" ]; then
  echo "внимание: права $MODE — для секрета ожидается 600" >&2
fi

# Файл «ключ=значение» (env-подобный) или одна строка-значение.
if grep -qE '^[A-Za-z_][A-Za-z0-9_]*=' "$FILE" 2>/dev/null; then
  KEYS="$(grep -oE '^[A-Za-z_][A-Za-z0-9_]*=' "$FILE" | tr -d '=')"
  echo "ключи: $(echo "$KEYS" | tr '\n' ' ')"
  while IFS= read -r key; do
    [ -z "$key" ] && continue
    value="$(grep -m1 -E "^${key}=" "$FILE" | cut -d= -f2-)"
    label="длина ${#value} · $(classify "$value")"
    if [ -n "$PATTERN" ]; then
      if printf '%s' "$value" | grep -Eq "$PATTERN"; then label="$label · по шаблону ok"; else label="$label · шаблон НЕ совпал"; fi
    fi
    echo "  $key: $label"
  done <<< "$KEYS"
else
  value="$(tr -d '\r\n' < "$FILE")"
  label="длина ${#value} · $(classify "$value")"
  if [ -n "$PATTERN" ]; then
    if printf '%s' "$value" | grep -Eq "$PATTERN"; then label="$label · по шаблону ok"; else label="$label · шаблон НЕ совпал"; fi
  fi
  echo "значение: $label"
fi
