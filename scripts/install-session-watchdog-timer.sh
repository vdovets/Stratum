#!/usr/bin/env bash
# Установка/откат таймера-стража брошенных сессий DSH (session-watchdog.timer, каждые 5 минут).
#
# Зачем: 21.12.2026 блок «Страж сессий» в Диспетчерской показывает снимок
# var/session-watchdog.json; без таймера снимок устаревает через час (readWatchdog → stale).
# Страж только пишет снимок и выходит с кодом 1 при находке; отмена сессии — вручную
# (scripts/session-cancel-one.mjs). Правило: бэкап → проверка → откат.
#
# Использование (на хосте, из /srv/stratum/volume):
#   sudo bash scripts/install-session-watchdog-timer.sh            # план
#   sudo bash scripts/install-session-watchdog-timer.sh --apply    # установить + smoke
#   sudo bash scripts/install-session-watchdog-timer.sh --rollback <бэкап>
#   sudo bash scripts/install-session-watchdog-timer.sh --status
set -euo pipefail

ROOT="${ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
SRC="$ROOT/infra/reglament"
UNIT_DIR="${UNIT_DIR:-/etc/systemd/system}"
BACKUP_ROOT="${BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
SNAPSHOT="${SNAPSHOT:-$ROOT/var/session-watchdog.json}"
ACTION=plan
BK=""
while [ $# -gt 0 ]; do
  case "$1" in
    --apply) ACTION=apply ;;
    --plan|--check) ACTION=plan ;;
    --status) ACTION=status ;;
    --rollback)
      ACTION=rollback
      shift
      BK="${1:-}"
      [ -n "$BK" ] || { echo "нужен путь бэкапа: --rollback <бэкап>" >&2; exit 2; }
      ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
  shift
done

[ -f "$SRC/session-watchdog.service" ] || { echo "нет $SRC/session-watchdog.service" >&2; exit 1; }
[ -f "$SRC/session-watchdog.timer" ] || { echo "нет $SRC/session-watchdog.timer" >&2; exit 1; }

restore_units() {
  local backup="$1"
  systemctl disable --now session-watchdog.timer >/dev/null 2>&1 || true
  for unit in session-watchdog.service session-watchdog.timer; do
    if [ -f "$backup/$unit" ]; then
      install -m 0644 "$backup/$unit" "$UNIT_DIR/$unit"
    else
      rm -f "$UNIT_DIR/$unit"
    fi
  done
  systemctl daemon-reload
  if [ -f "$backup/was-enabled" ] && grep -qx enabled "$backup/was-enabled"; then
    systemctl enable --now session-watchdog.timer >/dev/null 2>&1 || true
  fi
}

case "$ACTION" in
  plan)
    echo "== план session-watchdog"
    echo "   $SRC/session-watchdog.service -> $UNIT_DIR/session-watchdog.service"
    echo "   $SRC/session-watchdog.timer   -> $UNIT_DIR/session-watchdog.timer"
    echo "   systemctl daemon-reload; systemctl enable --now session-watchdog.timer"
    echo "   smoke: systemctl start session-watchdog.service; ExecMainStatus=0|1, снимок $SNAPSHOT обновлён"
    echo "   бэкап: $BACKUP_ROOT/<штамп>-session-watchdog/"
    echo "== повторите с --apply"
    ;;
  status)
    systemctl is-enabled session-watchdog.timer 2>/dev/null || true
    systemctl is-active session-watchdog.timer 2>/dev/null || true
    systemctl show -p Result -p ExecMainStatus -p ExecMainStartTimestamp session-watchdog.service 2>/dev/null || true
    systemctl list-timers session-watchdog.timer --no-pager 2>/dev/null || true
    if [ -f "$SNAPSHOT" ]; then echo "снимок: $SNAPSHOT ($(date -r "$SNAPSHOT" -Is 2>/dev/null || echo '?'))"; else echo "снимка нет: $SNAPSHOT"; fi
    ;;
  rollback)
    [ -d "$BK" ] || { echo "нет бэкапа: $BK" >&2; exit 1; }
    restore_units "$BK"
    echo "откат session-watchdog из $BK выполнен"
    ;;
  apply)
    STAMP="$(date +%Y%m%d-%H%M%S)"
    BK="$BACKUP_ROOT/$STAMP-session-watchdog"
    mkdir -p "$BK"
    for unit in session-watchdog.service session-watchdog.timer; do
      if [ -f "$UNIT_DIR/$unit" ]; then cp -a "$UNIT_DIR/$unit" "$BK/$unit"; fi
    done
    systemctl is-enabled session-watchdog.timer 2>/dev/null > "$BK/was-enabled" || echo absent > "$BK/was-enabled"
    echo "== бэкап: $BK"
    install -m 0644 "$SRC/session-watchdog.service" "$UNIT_DIR/session-watchdog.service"
    install -m 0644 "$SRC/session-watchdog.timer" "$UNIT_DIR/session-watchdog.timer"
    systemctl daemon-reload
    systemctl enable --now session-watchdog.timer
    echo "== smoke: запускаю session-watchdog.service"
    before="$(stat -c %Y "$SNAPSHOT" 2>/dev/null || echo 0)"
    if ! systemctl start session-watchdog.service; then
      code="$(systemctl show -p ExecMainStatus --value session-watchdog.service 2>/dev/null || true)"
      if [ "$code" != "1" ]; then
        echo "smoke не прошёл (ExecMainStatus=${code:-?}) — откат" >&2
        restore_units "$BK"
        exit 1
      fi
    fi
    code="$(systemctl show -p ExecMainStatus --value session-watchdog.service 2>/dev/null || true)"
    after="$(stat -c %Y "$SNAPSHOT" 2>/dev/null || echo 0)"
    if { [ "$code" != "0" ] && [ "$code" != "1" ]; } || [ "$after" = "0" ] || [ "$after" -lt "$before" ]; then
      echo "smoke: ExecMainStatus=${code:-?}, снимок before=$before after=$after — откат" >&2
      restore_units "$BK"
      exit 1
    fi
    echo "== установлено: session-watchdog.timer (ExecMainStatus=$code)"
    systemctl list-timers session-watchdog.timer --no-pager
    echo "бэкап для отката: $BK"
    ;;
esac
