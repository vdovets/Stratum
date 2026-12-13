#!/usr/bin/env bash
# Установка проверки «установленное == репозиторий» и напоминания о --verify.
#
# Зачем: 2026-12-13 ночной бэкап шёл старым страт-оффсайтом (без check_space()),
# потому что скрипт обновили в репозитории, а на хост не переустановили.
# Подробности — docs/offsite-backup.md § «Проверка установленного».
#
# Использование (на хосте):
#   sudo bash /srv/stratum/volume/scripts/install-backup-drift.sh          # план
#   sudo bash /srv/stratum/volume/scripts/install-backup-drift.sh --apply  # установить
#
# Откат:
#   sudo systemctl disable --now backup-drift.timer
#   sudo rm /etc/systemd/system/backup-drift.{service,timer}
#   sudo rm -f /etc/stratum/kuma-backup-scripts.push
#   sudo systemctl daemon-reload
set -euo pipefail

ROOT="${ROOT:-/srv/stratum/volume}"
SRC="$ROOT/infra/backup"
UNIT_DIR=/etc/systemd/system
APPLY=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

[ -d "$SRC" ] || { echo "нет $SRC — запускать на хосте, где репозиторий смонтирован" >&2; exit 1; }
[ -f "$SRC/check-installed.sh" ] || { echo "нет $SRC/check-installed.sh" >&2; exit 1; }

echo "== что будет сделано"
echo "   $SRC/backup-drift.service -> $UNIT_DIR/backup-drift.service"
echo "   $SRC/backup-drift.timer   -> $UNIT_DIR/backup-drift.timer"
echo "   install -m 0755 $SRC/check-installed.sh -> /usr/local/bin/check-installed.sh"
echo "   systemctl daemon-reload && systemctl enable --now backup-drift.timer"
echo "   Kuma: push-монитор «Скрипты бэкапа» (id 30), URL — /etc/stratum/kuma-backup-scripts.push"

if [ "$APPLY" -eq 0 ]; then
  echo "== план; повторить с --apply"
  exit 0
fi

# Копия в /usr/local/bin: юнит не запускает файл из чекаута (иначе chmod 755
# делал бы дерево грязным и preflight красным у всех сессий).
install -m 0755 "$SRC/check-installed.sh" /usr/local/bin/check-installed.sh
install -m 0644 "$SRC/backup-drift.service" "$UNIT_DIR/backup-drift.service"
install -m 0644 "$SRC/backup-drift.timer" "$UNIT_DIR/backup-drift.timer"
systemctl daemon-reload
systemctl enable --now backup-drift.timer
echo "== установлено"
systemctl list-timers backup-drift.timer --no-pager
