#!/usr/bin/env bash
# Установка таймера синхронизации launch-токена DSH в настройки code-server.
# Запуск на хосте stratum под root:
#   bash scripts/install-vscode-token-sync.sh --check
#   bash scripts/install-vscode-token-sync.sh --apply
#   bash scripts/install-vscode-token-sync.sh --rollback
#   bash scripts/install-vscode-token-sync.sh --status
# Откат: выключает и удаляет юниты. Настройки code-server не трогает.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/infra/vscode-token-sync"
UNIT_DIR=/etc/systemd/system
SERVICE=vscode-dsh-token-sync.service
TIMER=vscode-dsh-token-sync.timer
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP="$ROOT/inbox/backups/${STAMP}-vscode-token-sync"

usage() { echo "использование: $0 --check | --apply | --status | --rollback"; }
[ "$(id -u)" = 0 ] || { echo "нужен root/sudo" >&2; exit 1; }
action="${1:---check}"

case "$action" in
  --check)
    for f in "$SRC/$SERVICE" "$SRC/$TIMER"; do [ -f "$f" ] || { echo "нет $f" >&2; exit 1; }; done
    command -v systemctl >/dev/null || { echo "нет systemctl" >&2; exit 1; }
    command -v docker >/dev/null || { echo "нет docker" >&2; exit 1; }
    docker inspect dsh >/dev/null 2>&1 || { echo "контейнер dsh не найден" >&2; exit 1; }
    echo "check-ok: юниты на месте, systemd/docker/dsh доступны"
    ;;
  --apply)
    mkdir -p "$BACKUP"
    chmod 700 "$BACKUP"
    if [ -f "$UNIT_DIR/$SERVICE" ] || [ -f "$UNIT_DIR/$TIMER" ]; then
      cp -a "$UNIT_DIR/$SERVICE" "$BACKUP/" 2>/dev/null || true
      cp -a "$UNIT_DIR/$TIMER" "$BACKUP/" 2>/dev/null || true
    fi
    install -m 644 "$SRC/$SERVICE" "$UNIT_DIR/$SERVICE"
    install -m 644 "$SRC/$TIMER" "$UNIT_DIR/$TIMER"
    systemctl daemon-reload
    systemctl enable --now "$TIMER"
    # Первый прогон сразу, чтобы не ждать минуту; ошибка запуска — откат.
    if ! systemctl start "$SERVICE"; then
      systemctl disable --now "$TIMER" || true
      rm -f "$UNIT_DIR/$SERVICE" "$UNIT_DIR/$TIMER"
      systemctl daemon-reload
      echo "apply-failed: сервис не запустился, юниты удалены" >&2
      exit 1
    fi
    echo "apply-ok: таймер установлен; бэкап прежних юнитов (если были) — $BACKUP"
    ;;
  --status)
    systemctl is-enabled "$TIMER" 2>&1 || true
    systemctl is-active "$TIMER" 2>&1 || true
    systemctl list-timers --all "$TIMER" --no-pager 2>&1 | tail -3
    ;;
  --rollback)
    systemctl disable --now "$TIMER" 2>/dev/null || true
    rm -f "$UNIT_DIR/$SERVICE" "$UNIT_DIR/$TIMER"
    systemctl daemon-reload
    echo "rollback-ok: юниты $SERVICE/$TIMER удалены; настройки code-server сохранены"
    ;;
  *) usage; exit 1;;
esac
