#!/bin/sh
# Проверка бэкапа данных stratum-mcp: журнал аудита моста и research-заметки.
#
# Зачем: и то и другое попадает в restic «по ширине» — /opt/stacks (аудит) и
# /srv/stratum/volume (заметки). Ширина не гарантия: путь мог смениться, каталог —
# переехать, исключение — вырасти. Скрипт проверяет три вещи:
#   1. свежесть снапшота (не старше 25 часов, как в регламенте);
#   2. что широкие пути на месте (иначе политику сузили — это уже сюрприз);
#   3. что аудит восстанавливается и в нём нет лишних полей; заметки — если они есть.
#
# Границы (docs/backup-checks.md): только чтение; восстановление — в тестовый
# каталог /tmp; удаляется только свой каталог (по проверенному пути).
#
# Запуск на хосте:  sudo bash /srv/stratum/volume/infra/backup/check-stratum-data.sh
# Выход: 0 — аудит проверен восстановлением (и заметки, если они есть), 1 — проблема.
set -eu

RESTIC=${RESTIC:-$(command -v restic || echo /usr/bin/restic)}
export RESTIC_REPOSITORY=${RESTIC_REPOSITORY:-/opt/backups/restic}
export RESTIC_PASSWORD_FILE=${RESTIC_PASSWORD_FILE:-/root/.restic-pass}

AUDIT=/opt/stacks/stratum-mcp/data/audit.jsonl
RESEARCH=/srv/stratum/volume/projects/crypto/data/research
WIDE_PATHS="/opt/stacks /srv/stratum/volume"
MAX_AGE_HOURS=25
AUDIT_FIELDS="ts client tool args_hash duration_ms status"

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
# Любая ошибка restic — это провал проверки, а не «тихий» код возврата чужой команды.
die() {
  echo "ПРОБЛЕМА: $*"
  echo "ИТОГ: есть проблемы (команда restic не выполнилась)"
  exit 1
}

echo "== снапшот"
# Список снапшотов — в файл, а не по конвейеру: heredoc ниже занимает stdin питону.
"$RESTIC" snapshots --json --no-lock > "$TARGET/snapshots.json" || die "restic snapshots"
if python3 - "$TARGET/snapshots.json" "$MAX_AGE_HOURS" <<'PY'
import datetime, json, sys
with open(sys.argv[1], 'r', encoding='utf-8') as fh:
    snapshots = json.load(fh)
max_age = float(sys.argv[2])
if not snapshots:
    print('ПРОБЛЕМА: снапшотов нет')
    sys.exit(1)
latest = max(snapshots, key=lambda s: s.get('time', ''))
import re
stamp = re.sub(r'(\.\d{6})\d+', r'\1', latest.get('time', '').replace('Z', '+00:00'))
when = datetime.datetime.fromisoformat(stamp)
now = datetime.datetime.now(datetime.timezone.utc)
age = (now - when).total_seconds() / 3600
print(f"  последний снапшот {latest.get('short_id', '?')} от {when:%Y-%m-%d %H:%M %Z}, возраст {age:.1f} ч")
if age > max_age:
    print(f'ПРОБЛЕМА: снапшот старше {max_age:.0f} ч — ночной бэкап не отработал')
    sys.exit(1)
PY
then :; else fail=1; fi

echo "== покрытие: широкие пути в снапшоте"
LIST=$("$RESTIC" ls latest --no-lock) || die "restic ls latest"
for path in $WIDE_PATHS; do
  if printf '%s\n' "$LIST" | grep -qx "$path"; then
    echo "  $path: на месте"
  else
    problem "в снапшоте нет $path — политику бэкапа сузили, наши данные могли выпасть"
  fi
done

echo "== аудит: наличие и восстановление"
if printf '%s\n' "$LIST" | grep -qx "$AUDIT"; then
  echo "  $AUDIT: есть в снапшоте"
else
  problem "в снапшоте нет $AUDIT"
fi
# Восстанавливаем весь каталог data: в нём же ротации audit.jsonl.1….5 (см. src/audit.js),
# иначе проверялся бы только «живой» файл, а история — нет.
"$RESTIC" restore latest --target "$TARGET" --include "$(dirname "$AUDIT")" --no-lock \
  || die "restic restore каталога аудита"
RESTORED="$TARGET$AUDIT"
if [ -f "$RESTORED" ]; then
  LINES=$(wc -l < "$RESTORED" | tr -d ' ')
  ROTATED=$(find "$(dirname "$RESTORED")" -maxdepth 1 -name 'audit.jsonl.*' | wc -l | tr -d ' ')
  echo "  восстановлен: $RESTORED ($LINES строк; ротаций рядом: $ROTATED)"
  [ "$LINES" -gt 0 ] || problem "восстановленный аудит пуст"
  if python3 - "$RESTORED" "$AUDIT_FIELDS" <<'PY'
import json, sys
allowed = set(sys.argv[2].split())
required = {'ts', 'client', 'status'}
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
        missing = required - set(entry)
        if missing:
            print(f'  строка {number}: нет полей {", ".join(sorted(missing))}')
            bad += 1
        extra = set(entry) - allowed
        if extra:
            # Появившееся поле может нести содержимое запроса — это уже другой контракт.
            print(f'  строка {number}: лишние поля {", ".join(sorted(extra))}')
            bad += 1
if bad:
    sys.exit(1)
print('  все строки — JSONL аудита: только объявленные поля, без содержимого запросов')
PY
  then :; else problem "восстановленный аудит не соответствует контракту"; fi
else
  problem "аудит не восстановился: $RESTORED отсутствует"
fi

echo "== research-заметки"
if printf '%s\n' "$LIST" | grep -q "^$RESEARCH/.*\.json$"; then
  NOTES=$(printf '%s\n' "$LIST" | grep -c "^$RESEARCH/.*\.json$")
  echo "  в снапшоте $NOTES заметок — восстанавливаю"
  "$RESTIC" restore latest --target "$TARGET" --include "$RESEARCH" --no-lock || die "restic restore research"
  RESTORED_NOTES=$(find "$TARGET$RESEARCH" -name '*.json' 2>/dev/null | wc -l | tr -d ' ')
  echo "  восстановлено $RESTORED_NOTES заметок"
  [ "$RESTORED_NOTES" -gt 0 ] || problem "research-заметки не восстановились"
  if python3 - "$TARGET$RESEARCH" <<'PY'
import glob, json, os, sys
bad = 0
for path in sorted(glob.glob(os.path.join(sys.argv[1], '**', '*.json'), recursive=True)):
    name = os.path.basename(path)
    try:
        with open(path, 'r', encoding='utf-8') as fh:
            note = json.load(fh)
    except (json.JSONDecodeError, OSError) as error:
        print(f'  {name}: {error}')
        bad += 1
        continue
    # Поля заметки — projects/crypto/docs/research-inbox.md §3.1.
    if not isinstance(note, dict) or 'source_url' not in note:
        print(f'  {name}: нет поля source_url')
        bad += 1
if bad:
    sys.exit(1)
print('  заметки — JSON-объекты с полем source_url')
PY
  then :; else problem "заметки не читаются как JSON заметок"; fi
  VERDICT="аудит и research-заметки проверены восстановлением"
else
  echo "  заметок в снапшоте нет — восстанавливать нечего; проверка включится с первой заметкой"
  VERDICT="аудит проверен восстановлением; research не проверялся — заметок ещё нет"
fi

echo "== живой файл для сравнения"
if [ -f "$AUDIT" ]; then
  echo "  сейчас в живом аудите: $(wc -l < "$AUDIT" | tr -d ' ') строк (растёт после снапшота — расхождение нормально)"
fi

if [ "$fail" -eq 0 ]; then
  echo "ИТОГ: $VERDICT"
  exit 0
fi
echo "ИТОГ: есть проблемы (см. строки «ПРОБЛЕМА»)"
exit 1
