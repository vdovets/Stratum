#!/usr/bin/env bash
# Установка ежеквартального restore-drill на хост stratum (0 ИИ): бэкап → установка
# скрипта и systemd-юнитов → проверка; при ошибке авто-откат. Запускать из чекаута
# репозитория (например, worktree): sudo bash scripts/install-restore-drill.sh --apply [--enable]
# Откат: --rollback <бэкап>; статус: --status.
# Коды: 0 — ок; 1 — ошибка/откат; 2 — неверный вызов.
set -uo pipefail

MODE="${1:-}"; shift || true
ENABLE=0
BACKUP_DIR=""
for arg in "$@"; do
  case "$arg" in
    --enable) ENABLE=1 ;;
    *) BACKUP_DIR="$arg" ;;
  esac
done

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SRC="$ROOT/infra/backup"
BACKUP_ROOT="${RESTORE_DRILL_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
RESTORE_SCRIPT=/usr/local/bin/restore-drill.sh
SERVICE=/etc/systemd/system/restore-drill.service
TIMER=/etc/systemd/system/restore-drill.timer
STATE_JSON=/var/lib/stratum/restore-drill.json
REPORT=/var/lib/stratum/restore-drill-report.md

fail() { echo "install-restore-drill: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "нужен root"

timer_rc() { systemctl is-active restore-drill.timer >/dev/null 2>&1 && echo active || echo inactive; }
timer_enabled() { systemctl is-enabled restore-drill.timer >/dev/null 2>&1 && echo enabled || echo disabled; }

copy_out() {
  local f="$1" dst="$2"
  if [ -e "$dst" ]; then cp -a "$dst" "$f/$(echo "$dst" | tr '/' '_')"; fi
}

restore_from() {
  local bak="$1" dst
  for dst in "$RESTORE_SCRIPT" "$SERVICE" "$TIMER"; do
    local saved="$bak/$(echo "$dst" | tr '/' '_')"
    if [ -e "$saved" ]; then
      mkdir -p "$(dirname "$dst")"; cp -a "$saved" "$dst"
    else
      rm -f "$dst"
    fi
  done
  systemctl daemon-reload >/dev/null 2>&1 || true
  if [ -f "$bak/timer-was-enabled" ] && grep -q enabled "$bak/timer-was-enabled"; then
    systemctl enable restore-drill.timer >/dev/null 2>&1 || true
  else
    systemctl disable --now restore-drill.timer >/dev/null 2>&1 || true
  fi
}

do_apply() {
  [ -f "$SRC/restore-drill.sh" ] || fail "нет $SRC/restore-drill.sh — запускайте из чекаута репозитория"
  [ -f "$SRC/restore-drill.service" ] || fail "нет $SRC/restore-drill.service"
  [ -f "$SRC/restore-drill.timer" ] || fail "нет $SRC/restore-drill.timer"
  local stamp bak
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  bak="$BACKUP_ROOT/${stamp}-restore-drill"
  mkdir -p "$bak"; chmod 700 "$bak"
  copy_out "$bak" "$RESTORE_SCRIPT"; copy_out "$bak" "$SERVICE"; copy_out "$bak" "$TIMER"
  timer_enabled > "$bak/timer-was-enabled"
  timer_rc > "$bak/timer-was-active"
  echo "бэкап: $bak"

  if ! install -o root -g root -m 755 "$SRC/restore-drill.sh" "$RESTORE_SCRIPT" \
     || ! install -o root -g root -m 644 "$SRC/restore-drill.service" "$SERVICE" \
     || ! install -o root -g root -m 644 "$SRC/restore-drill.timer" "$TIMER"; then
    restore_from "$bak"; fail "установка файлов не прошла — откат выполнен"
  fi
  if ! bash -n "$RESTORE_SCRIPT"; then
    restore_from "$bak"; fail "синтаксис restore-drill.sh не прошёл — откат выполнен"
  fi
  if ! systemctl daemon-reload; then
    restore_from "$bak"; fail "systemctl daemon-reload не прошёл — откат выполнен"
  fi
  if ! systemd-analyze verify "$SERVICE" "$TIMER" >"$bak/verify.log" 2>&1; then
    echo "systemd-analyze verify: см. $bak/verify.log" >&2
    restore_from "$bak"; fail "юниты не прошли проверку — откат выполнен"
  fi
  if [ "$ENABLE" = 1 ]; then
    if ! systemctl enable --now restore-drill.timer >>"$bak/enable.log" 2>&1; then
      restore_from "$bak"; fail "enable restore-drill.timer не прошёл — откат выполнен"
    fi
  fi
  [ "$(sha256sum "$RESTORE_SCRIPT" | awk '{print $1}')" = "$(sha256sum "$SRC/restore-drill.sh" | awk '{print $1}')" ] \
    || { restore_from "$bak"; fail "файл на хосте не совпадает с исходником — откат выполнен"; }
  echo "установлено: $RESTORE_SCRIPT, $SERVICE, $TIMER"
  echo "таймер: enabled=$(timer_enabled) active=$(timer_rc)"
  [ "$ENABLE" = 1 ] || echo "включение таймера: sudo systemctl enable --now restore-drill.timer (или --apply --enable)"
}

case "$MODE" in
  --apply) do_apply ;;
  --rollback)
    [ -n "$BACKUP_DIR" ] || fail "укажите каталог бэкапа"
    [ -d "$BACKUP_DIR" ] || fail "нет каталога $BACKUP_DIR"
    restore_from "$BACKUP_DIR"
    echo "откат выполнен из $BACKUP_DIR; timer: enabled=$(timer_enabled) active=$(timer_rc)"
    ;;
  --status)
    echo "script=$([ -x "$RESTORE_SCRIPT" ] && echo yes || echo no) service=$([ -f "$SERVICE" ] && echo yes || echo no) timer=$([ -f "$TIMER" ] && echo yes || echo no)"
    echo "timer_enabled=$(timer_enabled) timer_active=$(timer_rc)"
    systemctl list-timers restore-drill.timer --no-pager 2>/dev/null | sed -n '1,3p' || true
    [ -f "$STATE_JSON" ] && echo "last=$(cat "$STATE_JSON")" || echo "last=нет прогонов"
    [ -f "$REPORT" ] && { echo "--- report"; sed -n '1,8p' "$REPORT"; } || true
    ;;
  *) echo "использование: $0 --apply [--enable] | --rollback <бэкап> | --status" >&2; exit 2 ;;
esac
