#!/usr/bin/env bash
# Отметить антивирусную проверку хостинга: touch отметки, которую читает
# stratum-antivirus-reminder (mtime = дата проверки).
#
# Использование:
#   scripts/antivirus-check-mark.sh            # отметить сейчас
#   scripts/antivirus-check-mark.sh --status   # только показать, когда отмечено
#
# Сразу после отметки полезно перезапустить сервис, чтобы монитор в Kuma ушёл из DOWN:
#   sudo systemctl start stratum-antivirus-reminder.service  (на хосте)
#
# Дату проверки агент записывает в docs/inventory.md, раздел «Проверки хостинга».
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

case "${1:-}" in
  --status)
    ssh_run 'sudo stat -c "отметка: %y" /var/lib/stratum/antivirus-check 2>/dev/null || echo "отметки нет"'
    ;;
  "")
    ssh_run 'sudo install -d -m 755 /var/lib/stratum && sudo touch /var/lib/stratum/antivirus-check && sudo stat -c "отметка: %y" /var/lib/stratum/antivirus-check'
    ssh_run 'sudo systemctl start stratum-antivirus-reminder.service && journalctl -u stratum-antivirus-reminder -n 1 --no-pager'
    ;;
  *)
    echo "использование: scripts/antivirus-check-mark.sh [--status]" >&2
    exit 2
    ;;
esac
