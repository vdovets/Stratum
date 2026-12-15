#!/usr/bin/env bash
# Регламентная задача без модели: systemd на хосте → скрипт внутри контейнера dsh.
# Почему из контейнера: секреты (Telegram, GitHub, DSH API) живут только там.
# Использование: run.sh <id> '<команда внутри dsh, cwd=/workspace>'
set -uo pipefail

ID="${1:?id задачи}"
shift
CMD="$*"
CONTAINER="${DSH_CONTAINER:-dsh}"
LOG="/var/log/reglament-$ID.log"
LOCK="/run/reglament-$ID.lock"
LEDGER="/srv/stratum/volume/inbox/duty/ledger.md"

exec 9>"$LOCK" || exit 1
if ! flock -n 9; then
  echo "$(date -Is) $ID: занято — предыдущий прогон ещё идёт, пропуск" | tee -a "$LOG"
  exit 0
fi

LOGS_DIR="/srv/stratum/volume/inbox/reglament/logs"
mkdir -p "$LOGS_DIR"
{
  echo "=== $(date -Is) $ID"
  docker exec -w /workspace "$CONTAINER" sh -c "$CMD"
} 2>&1 | tee -a "$LOG" >> "$LOGS_DIR/$ID.log"
rc=${PIPESTATUS[0]}

# Журнал запусков для «Сэкономлено» (scripts/savings-report.mjs): одна строка JSON.
RUNS="/srv/stratum/volume/inbox/reglament/runs.jsonl"
mkdir -p "$(dirname "$RUNS")"
printf '{"ts":"%s","task":"%s","code":%s}\n' "$(date -Is)" "$ID" "$rc" >> "$RUNS"

if [ "$rc" -ne 0 ]; then
  echo "$(date -Is) $ID: код $rc, лог $LOG" >&2
  mkdir -p "$(dirname "$LEDGER")"
  printf -- '- [ ] P2. %s регламент %s упал: код %s — %s\n' "$(date +%F)" "$ID" "$rc" "$LOG" >> "$LEDGER"
fi
exit "$rc"
