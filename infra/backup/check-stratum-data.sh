#!/bin/sh
# Проверка бэкапа данных stratum-mcp: журнал аудита моста и research-заметки.
#
# Зачем: и то и другое уже попадает в restic «по ширине» — /opt/stacks (аудит) и
# /srv/stratum/volume (заметки). Ширина не гарантия: путь мог смениться, каталог —
# переехать, исключение — вырасти. Этот скрипт проверяет именно эти два объекта:
# есть ли они в свежем снапшоте и восстанавливаются ли читаемыми.
#
# Границы (docs/backup-checks.md): только чтение; восстановление — в тестовый
# каталог /tmp; удаляется только свой каталог (по проверенному пути).
#
# Запуск на хосте:  sudo bash /srv/stratum/volume/infra/backup/check-stratum-data.sh
# Выход: 0 — всё на месте, 1 — есть проблема (строки «ПРОБЛЕМА: …»).
set -eu

RESTIC=${RESTIC:-/usr/bin/restic}
export RESTIC_REPOSITORY=${RESTIC_REPOSITORY:-/opt/backups/restic}
export RESTIC_PASSWORD_FILE=${RESTIC_PASSWORD_FILE:-/root/.restic-pass}

AUDIT=/opt/stacks/stratum-mcp/data/audit.jsonl
RESEARCH=/srv/stratum/volume/projects/crypto/data/research

TARGET=$(mktemp -d /tmp/restic-check-stratum-XXXXXX)
cleanup() {
  # Удаляем только то, что создали сами: каталог с нашим префиксом в /tmp.
  case "$TARGET" in
    /tmp/restic-check-stratum-*) rm -rf "$TARGET" ;;
    *) echo "ПРОБЛЕМА: тестовый каталог вне /tmp: $TARGET (не удаляю)" >&2 ;;
  esac
}
trap cleanup EXIT

fail=0
problem() { echo "ПРОБЛЕМА: $*"; fail=1; }

echo "== снапшот"
"$RESTIC" snapshots --no-lock | tail -n 3

echo "== состав: есть ли наши пути в свежем снапшоте"
LIST=$("$RESTIC" ls latest --no-lock)
printf '%s\n' "$LIST" | grep -qx "$AUDIT" && echo "аудит: есть ($AUDIT)" || problem "в снапшоте нет $AUDIT"
if printf '%s\n' "$LIST" | grep -q "^$RESEARCH/"; then
  NOTES=$(printf '%s\n' "$LIST" | grep -c "^$RESEARCH/.*\.json$" || true)
  echo "research-заметки: есть ($NOTES файлов .json)"
else
  echo "research-заметки: пока нет ни одной (каталог ещё не создан) — путь покрыт /srv/stratum/volume"
  NOTES=0
fi

echo "== восстановление в $TARGET"
"$RESTIC" restore latest --target "$TARGET" --include "$AUDIT" --no-lock
RESTORED="$TARGET$AUDIT"
if [ -f "$RESTORED" ]; then
  LINES=$(wc -l < "$RESTORED" | tr -d ' ')
  echo "аудит восстановлен: $RESTORED ($LINES строк)"
  [ "$LINES" -gt 0 ] || problem "восстановленный аудит пуст"
  # Каждая строка — JSON с ожидаемыми полями; проверяем python3 (он есть на хосте).
  if python3 - "$RESTORED" <<'PY'
import json, sys
bad = 0
with open(sys.argv[1], 'r', encoding='utf-8') as fh:
    for number, line in enumerate(fh, 1):
        line = line.strip()
        if not line:
            continue
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            print(f'  строка {number}: не JSON')
            bad += 1
            continue
        for field in ('ts', 'client', 'status'):
            if field not in entry:
                print(f'  строка {number}: нет поля {field}')
                bad += 1
if bad:
    sys.exit(1)
print('  все строки — JSON с полями ts/client/status')
PY
  then :; else problem "восстановленный аудит не читается как JSONL аудита"; fi
else
  problem "аудит не восстановился: $RESTORED отсутствует"
fi

if [ "$NOTES" -gt 0 ]; then
  "$RESTIC" restore latest --target "$TARGET" --include "$RESEARCH" --no-lock
  RESTORED_NOTES=$(find "$TARGET$RESEARCH" -name '*.json' 2>/dev/null | wc -l | tr -d ' ')
  echo "research: восстановлено $RESTORED_NOTES заметок"
  [ "$RESTORED_NOTES" -gt 0 ] || problem "research-заметки не восстановились"
  if python3 - "$TARGET$RESEARCH" <<'PY'
import glob, json, os, sys
bad = 0
for path in glob.glob(os.path.join(sys.argv[1], '*.json')):
    try:
        with open(path, 'r', encoding='utf-8') as fh:
            note = json.load(fh)
    except (json.JSONDecodeError, OSError) as error:
        print(f'  {os.path.basename(path)}: {error}')
        bad += 1
        continue
    if not isinstance(note, dict) or 'url' not in note:
        print(f'  {os.path.basename(path)}: нет поля url')
        bad += 1
if bad:
    sys.exit(1)
print('  заметки — JSON-объекты с полем url')
PY
  then :; else problem "заметки не читаются как JSON"; fi
fi

echo "== живой файл для сравнения"
if [ -f "$AUDIT" ]; then
  echo "сейчас в живом аудите: $(wc -l < "$AUDIT" | tr -d ' ') строк (растёт после снапшота — расхождение нормально)"
else
  echo "живого аудита нет на этом хосте (скрипт запускали не в контейнере агента?)"
fi

if [ "$fail" -eq 0 ]; then
  echo "ИТОГ: аудит и research-заметки покрыты бэкапом и восстанавливаются"
  exit 0
fi
echo "ИТОГ: есть проблемы (см. строки «ПРОБЛЕМА»)"
exit 1
