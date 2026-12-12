#!/usr/bin/env bash
# Ввод ОДНОГО секрета в терминале без эха и без многострочной вставки.
#
# Зачем: вставка многострочного блока в терминал ломается bracketed paste
# (`^[[200~umask` → «command not found», а строка скрипта попадает в `read`).
# Подтверждено на практике 2026-12-05 (docs/incidents.md). Поэтому: одна строка
# запуска, один секрет, проверка формы, значение никуда не печатается.
#
# Использование:
#   bash scripts/ask-secret.sh yandex_disk
#   bash scripts/ask-secret.sh yandex_disk --pattern '^y0__[A-Za-z0-9_-]{16,}$'
#
# Куда пишет: /tmp/dsh-secrets/<имя> с правами 600. Агент только читает файл и
# удаляет его после применения. Значение на экран не выводится никогда.
set -uo pipefail

NAME="${1:-}"
PATTERN=""
shift $(( $# > 0 ? 1 : 0 ))
while [ "$#" -gt 0 ]; do
  case "$1" in
    --pattern) PATTERN="${2:-}"; shift 2 ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$NAME" ]; then
  echo "использование: bash scripts/ask-secret.sh <имя> [--pattern REGEX]" >&2
  exit 2
fi

DIR="${DIR:-/tmp/dsh-secrets}"
umask 077
mkdir -p "$DIR"
chmod 700 "$DIR"
FILE="$DIR/$NAME"

VALUE=""
while :; do
  printf '%s: ' "$NAME" >&2
  # Эхо выключаем на время ввода; если терминала нет (пайп) — просто читаем.
  stty -echo 2>/dev/null || true
  if ! IFS= read -r VALUE; then
    stty echo 2>/dev/null || true
    printf '\n' >&2
    echo "ввод прерван" >&2
    exit 1
  fi
  stty echo 2>/dev/null || true
  printf '\n' >&2
  # Чистим артефакты bracketed paste и пробелы: они и есть «лишние символы».
  VALUE="$(printf '%s' "$VALUE" | tr -d '\033' | sed -e 's/\[20[01]~//g' | tr -d '[:space:]')"
  if [ -z "$VALUE" ]; then
    echo "пусто — ещё раз" >&2
    continue
  fi
  if [ -n "$PATTERN" ] && ! printf '%s' "$VALUE" | grep -Eq -- "$PATTERN"; then
    echo "не похоже на ожидаемое значение (длина ${#VALUE}) — ещё раз"
    echo "подсказка: токен Диска начинается с y0_ и обычно длиннее 60 символов; вставляйте Ctrl+Shift+V, а не Ctrl+V" >&2 >&2
    VALUE=""
    continue
  fi
  break
done

printf '%s' "$VALUE" > "$FILE"
chmod 600 "$FILE"
unset VALUE
echo "принято: $NAME ($(wc -c < "$FILE" | tr -d ' ') симв.) → $FILE (600)"
echo "агент прочитает файл и удалит его после применения"
