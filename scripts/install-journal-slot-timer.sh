#!/usr/bin/env bash
# Установка systemd-таймера journal-slot-check на хост: бэкап → установка →
# проверка → откат. Таймер запускает scripts/journal-slot-check.mjs внутри dsh,
# читая editorial-log из origin/main (живой /workspace может отставать).
#
# Использование:
#   scripts/install-journal-slot-timer.sh            # проверки и план (по умолчанию)
#   scripts/install-journal-slot-timer.sh --check
#   scripts/install-journal-slot-timer.sh --apply    # установить и включить
#   scripts/install-journal-slot-timer.sh --rollback <stamp>
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
SRC="$ROOT/infra/reglament"
UNIT_SERVICE="journal-slot-check.service"
UNIT_TIMER="journal-slot-check.timer"
REMOTE_RUN="/srv/stratum/volume/infra/reglament/run.sh"
REMOTE_VOL_SCRIPT="/srv/stratum/volume/scripts/journal-slot-check.mjs"
BAK_ROOT="/srv/stratum/volume/inbox/backups"

MODE="${1:---check}"
STAMP="${2:-}"

for f in "$UNIT_SERVICE" "$UNIT_TIMER"; do
  [ -f "$SRC/$f" ] || { echo "нет $SRC/$f" >&2; exit 1; }
done
[ -f "$ROOT/scripts/journal-slot-check.mjs" ] || { echo "нет scripts/journal-slot-check.mjs" >&2; exit 1; }

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

check_state() {
  echo "== текущее состояние"
  ssh_run "sudo test -f '$REMOTE_RUN' && echo 'run.sh: есть' || echo 'run.sh: НЕТ'"
  ssh_run "sudo test -f /etc/systemd/system/$UNIT_TIMER && echo 'unit: есть' || echo 'unit: нет'"
  ssh_run "systemctl is-enabled $UNIT_TIMER 2>/dev/null || echo 'timer: не включён'"
  ssh_run "systemctl is-active $UNIT_TIMER 2>/dev/null || true"
  ssh_run "sudo test -f '$REMOTE_VOL_SCRIPT' && echo 'live script: есть' || echo 'live script: нет'"
}

rollback() {
  local stamp="$1"
  local bak="$BAK_ROOT/$stamp"
  echo "== откат $stamp"
  ssh_run "sudo systemctl disable --now $UNIT_TIMER 2>/dev/null || true"
  ssh_run "sudo test -d '$bak' || { echo 'нет бэкапа $bak' >&2; exit 1; }"
  ssh_run "sudo sh -c 'for f in $UNIT_SERVICE $UNIT_TIMER; do if [ -f \"$bak/\$f\" ]; then cp -a \"$bak/\$f\" /etc/systemd/system/\$f; else rm -f /etc/systemd/system/\$f; fi; done; if [ -f \"$bak/journal-slot-check.mjs\" ]; then mkdir -p /srv/stratum/volume/scripts; cp -a \"$bak/journal-slot-check.mjs\" $REMOTE_VOL_SCRIPT; else rm -f $REMOTE_VOL_SCRIPT; fi'"
  ssh_run "sudo systemctl daemon-reload"
  echo "откат выполнен; проверка:"
  ssh_run "systemctl is-enabled $UNIT_TIMER 2>/dev/null || echo 'timer: выключен'"
}

case "$MODE" in
  --check)
    check_state
    echo "план: установить $UNIT_SERVICE и $UNIT_TIMER, включить $UNIT_TIMER, перезапустить smoke-прогон; откат — --rollback <stamp>"
    ;;
  --apply)
    check_state
    ssh_run "sudo test -f '$REMOTE_RUN' || { echo 'нет $REMOTE_RUN на хосте' >&2; exit 1; }"
    STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
    BAK="$BAK_ROOT/$STAMP"
    echo "== бэкап: $BAK"
    ssh_run "sudo mkdir -p '$BAK'"
    for f in "$UNIT_SERVICE" "$UNIT_TIMER"; do
      ssh_run "sudo sh -c 'if [ -f /etc/systemd/system/$f ]; then cp -a /etc/systemd/system/$f \"$BAK/$f\"; fi'"
    done
    ssh_run "sudo sh -c 'if [ -f $REMOTE_VOL_SCRIPT ]; then cp -a $REMOTE_VOL_SCRIPT \"$BAK/journal-slot-check.mjs\"; fi'"
    echo "== установка юнитов и скрипта"
    ssh_run "sudo tee /etc/systemd/system/$UNIT_SERVICE >/dev/null" < "$SRC/$UNIT_SERVICE"
    ssh_run "sudo tee /etc/systemd/system/$UNIT_TIMER >/dev/null" < "$SRC/$UNIT_TIMER"
    ssh_run "sudo chmod 644 /etc/systemd/system/$UNIT_SERVICE /etc/systemd/system/$UNIT_TIMER"
    ssh_run "sudo mkdir -p /srv/stratum/volume/scripts && sudo tee $REMOTE_VOL_SCRIPT >/dev/null" < "$ROOT/scripts/journal-slot-check.mjs"
    ssh_run "sudo chmod 644 $REMOTE_VOL_SCRIPT"
    ssh_run "sudo systemctl daemon-reload"
    ssh_run "sudo systemctl enable --now $UNIT_TIMER"
    echo "== проверка"
    ssh_run "systemctl is-enabled $UNIT_TIMER"
    ssh_run "systemctl is-active $UNIT_TIMER"
    ssh_run "systemctl list-timers $UNIT_TIMER --no-pager | head -3"
    echo "== smoke-прогон (слот с актуальной строкой origin/main — алерта быть не должно)"
    if ! ssh_run "sudo systemctl start $UNIT_SERVICE"; then
      echo "smoke: запуск не удался — откат" >&2
      rollback "$STAMP"
      exit 1
    fi
    result="$(ssh_run "systemctl show -p Result --value $UNIT_SERVICE" | tr -d '\r')"
    code="$(ssh_run "systemctl show -p ExecMainStatus --value $UNIT_SERVICE" | tr -d '\r')"
    echo "smoke: Result=$result ExecMainStatus=$code"
    if [ "$result" != "success" ] || [ "$code" != "0" ]; then
      echo "smoke не прошёл — откат" >&2
      ssh_run "sudo tail -20 /var/log/reglament-journal-slot-check.log 2>/dev/null || true" >&2
      rollback "$STAMP"
      exit 1
    fi
    echo "установлено; бэкап: $BAK; откат: scripts/install-journal-slot-timer.sh --rollback $STAMP"
    ;;
  --rollback)
    [ -n "$STAMP" ] || { echo "usage: --rollback <stamp>" >&2; exit 2; }
    rollback "$STAMP"
    ;;
  *)
    echo "usage: $0 [--check|--apply|--rollback <stamp>]" >&2
    exit 2
    ;;
esac
