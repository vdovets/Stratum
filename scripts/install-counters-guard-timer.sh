#!/usr/bin/env bash
# Установка/откат таймера-стража счётчиков дел (counters-guard.timer, ежечасно :40).
#
# Зачем: 20–21.12.2026 счётчики дел разошлись (портал 251 vs ledger 98, активных 23 vs 1,
# задач 16 из 33). Страж сверяет канон ledger, состояние карточек и полноту status.json.
# Правило: бэкап → проверка → откат.
#
# Использование (на хосте, из /srv/stratum/volume):
#   sudo bash scripts/install-counters-guard-timer.sh            # план
#   sudo bash scripts/install-counters-guard-timer.sh --apply    # установить + smoke
#   sudo bash scripts/install-counters-guard-timer.sh --rollback <бэкап>
#   sudo bash scripts/install-counters-guard-timer.sh --status
set -euo pipefail

ROOT="${ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
SRC="$ROOT/infra/reglament"
UNIT_DIR="${UNIT_DIR:-/etc/systemd/system}"
BACKUP_ROOT="${BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
ACTION=plan
BK=""
for arg in "$@"; do
  case "$arg" in
    --apply) ACTION=apply ;;
    --plan|--check) ACTION=plan ;;
    --status) ACTION=status ;;
    --rollback)
      ACTION=rollback
      BK="${2:-}"
      shift || true
      [ -n "$BK" ] || { echo "нужен путь бэкапа: --rollback <бэкап>" >&2; exit 2; }
      ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

[ -f "$SRC/counters-guard.service" ] || { echo "нет $SRC/counters-guard.service" >&2; exit 1; }
[ -f "$SRC/counters-guard.timer" ] || { echo "нет $SRC/counters-guard.timer" >&2; exit 1; }

restore_units() {
  local backup="$1"
  systemctl disable --now counters-guard.timer >/dev/null 2>&1 || true
  if [ -f "$backup/counters-guard.service" ]; then
    install -m 0644 "$backup/counters-guard.service" "$UNIT_DIR/counters-guard.service"
  else
    rm -f "$UNIT_DIR/counters-guard.service"
  fi
  if [ -f "$backup/counters-guard.timer" ]; then
    install -m 0644 "$backup/counters-guard.timer" "$UNIT_DIR/counters-guard.timer"
  else
    rm -f "$UNIT_DIR/counters-guard.timer"
  fi
  systemctl daemon-reload
  if [ -f "$backup/was-enabled" ] && grep -qx enabled "$backup/was-enabled"; then
    systemctl enable --now counters-guard.timer >/dev/null 2>&1 || true
  fi
}

case "$ACTION" in
  plan)
    echo "== план counters-guard"
    echo "   $SRC/counters-guard.service -> $UNIT_DIR/counters-guard.service"
    echo "   $SRC/counters-guard.timer   -> $UNIT_DIR/counters-guard.timer"
    echo "   systemctl daemon-reload; systemctl enable --now counters-guard.timer"
    echo "   smoke: systemctl start counters-guard.service; Result=success, ExecMainStatus=0"
    echo "   бэкап: $BACKUP_ROOT/<штамп>-counters-guard/"
    echo "== повторите с --apply"
    ;;
  status)
    systemctl is-enabled counters-guard.timer 2>/dev/null || true
    systemctl is-active counters-guard.timer 2>/dev/null || true
    systemctl show -p Result -p ExecMainStatus -p ExecMainStartTimestamp counters-guard.service 2>/dev/null || true
    systemctl list-timers counters-guard.timer --no-pager 2>/dev/null || true
    ;;
  rollback)
    [ -d "$BK" ] || { echo "нет бэкапа: $BK" >&2; exit 1; }
    restore_units "$BK"
    echo "откат counters-guard из $BK выполнен"
    ;;
  apply)
    STAMP="$(date +%Y%m%d-%H%M%S)"
    BK="$BACKUP_ROOT/$STAMP-counters-guard"
    mkdir -p "$BK"
    for unit in counters-guard.service counters-guard.timer; do
      if [ -f "$UNIT_DIR/$unit" ]; then
        cp -a "$UNIT_DIR/$unit" "$BK/$unit"
      fi
    done
    systemctl is-enabled counters-guard.timer 2>/dev/null > "$BK/was-enabled" || echo absent > "$BK/was-enabled"
    echo "== бэкап: $BK"
    install -m 0644 "$SRC/counters-guard.service" "$UNIT_DIR/counters-guard.service"
    install -m 0644 "$SRC/counters-guard.timer" "$UNIT_DIR/counters-guard.timer"
    systemctl daemon-reload
    systemctl enable --now counters-guard.timer
    echo "== smoke: запускаю counters-guard.service"
    if ! systemctl start counters-guard.service; then
      echo "smoke не прошёл — откат" >&2
      restore_units "$BK"
      exit 1
    fi
    result="$(systemctl show -p Result --value counters-guard.service 2>/dev/null || true)"
    code="$(systemctl show -p ExecMainStatus --value counters-guard.service 2>/dev/null || true)"
    if [ "$result" != "success" ] || [ "$code" != "0" ]; then
      echo "smoke: Result=${result:-?} ExecMainStatus=${code:-?} — откат" >&2
      restore_units "$BK"
      exit 1
    fi
    echo "== установлено: counters-guard.timer"
    systemctl list-timers counters-guard.timer --no-pager
    echo "бэкап для отката: $BK"
    ;;
esac
