#!/usr/bin/env bash
# Регламентная задача без модели: systemd на хосте → скрипт внутри контейнера dsh.
# Почему из контейнера: секреты (Telegram, GitHub, DSH API) живут только там.
# Использование: run.sh <id> '<команда внутри dsh, cwd=/workspace>'
set -uo pipefail

ID="${1:?id задачи}"
shift
CMD="$*"
CONTAINER="${DSH_CONTAINER:-dsh}"
LOG="${REGLAMENT_LOG:-/var/log/reglament-$ID.log}"
LOCK="${REGLAMENT_LOCK:-/run/reglament-$ID.lock}"
LEDGER="${REGLAMENT_LEDGER:-/srv/stratum/volume/inbox/duty/ledger.md}"
SWITCHES="${SCRIPT_SWITCHES_FILE:-/srv/stratum/volume/var/script-switches.json}"

# Выключатель таймера (портал → «Скрипты»): выключенный ID не запускает docker exec.
if [ -f "$SWITCHES" ] && grep -Eq "\"timer:$ID\"[[:space:]]*:[[:space:]]*false" "$SWITCHES"; then
  echo "=== $(date -Is) $ID: выключено владельцем (портал → «Скрипты»)" | tee -a "$LOG"
  exit 0
fi

exec 9>"$LOCK" || exit 1
if ! flock -n 9; then
  echo "$(date -Is) $ID: занято — предыдущий прогон ещё идёт, пропуск" | tee -a "$LOG"
  exit 0
fi

LOGS_DIR="${REGLAMENT_LOGS_DIR:-/srv/stratum/volume/inbox/reglament/logs}"
mkdir -p "$LOGS_DIR"
{
  echo "=== $(date -Is) $ID"
  docker exec -w /workspace "$CONTAINER" sh -c "$CMD"
} 2>&1 | tee -a "$LOG" >> "$LOGS_DIR/$ID.log"
rc=${PIPESTATUS[0]}

# Журнал запусков для «Сэкономлено» (scripts/savings-report.mjs): одна строка JSON.
RUNS="${REGLAMENT_RUNS:-/srv/stratum/volume/inbox/reglament/runs.jsonl}"
mkdir -p "$(dirname "$RUNS")"
printf '{"ts":"%s","task":"%s","code":%s}\n' "$(date -Is)" "$ID" "$rc" >> "$RUNS"

if [ "$rc" -ne 0 ]; then
  echo "$(date -Is) $ID: код $rc, лог $LOG" >&2
  mkdir -p "$(dirname "$LEDGER")"
  # Не плодим строки: пока у задачи есть открытый долг «регламент <id> упал»,
  # повторные падения пишутся только в лог и журнал запусков (иначе ежедневный
  # напоминающий код 1 host-pulse засоряет ledger). Закрыли строку [x] —
  # следующее падение снова заводит долг. Код другой — тоже новый долг.
  if grep -qE "^- \[ \] P[0-9]+.*регламент $ID упал: код $rc([^0-9]|$)" "$LEDGER" 2>/dev/null; then
    echo "$(date -Is) $ID: открытый долг уже есть — новый не пишу" >&2
  else
    printf -- '- [ ] P2. %s регламент %s упал: код %s — %s\n' "$(date +%F)" "$ID" "$rc" "$LOG" >> "$LEDGER"
  fi
fi
exit "$rc"
