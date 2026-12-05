#!/usr/bin/env bash
# Снимок живого аудит-лога за месяц в docs/history/audit/.
#
# Зачем: docs/audit/*.jsonl дописывает @stratum/control при каждой сессии.
# В git он больше не хранится (см. .gitignore и docs/audit/README.md),
# иначе дерево всегда «грязное», а параллельные сессии конфликтуют.
# История сохраняется месячным снимком — его делает одна сессия/таймер.
#
# Использование:
#   bash scripts/audit-snapshot.sh            # прошлый месяц
#   bash scripts/audit-snapshot.sh 2026-12    # конкретный месяц
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

MONTH="${1:-$(date -d "$(date +%Y-%m-01) -1 day" +%Y-%m)}"
SRC="docs/audit/$MONTH.jsonl"
DST="docs/history/audit/$MONTH.jsonl"

if [ ! -f "$SRC" ]; then
  echo "нет $SRC — снимок не нужен"
  exit 0
fi

mkdir -p docs/history/audit
cp "$SRC" "$DST"
echo "снимок: $DST ($(wc -l < "$DST") строк)"
echo "закоммитить: git add $DST && git commit -m 'chore(audit): snapshot $MONTH'"
