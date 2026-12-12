#!/bin/sh
# Установка «Свежести бэкапа» на хост: скрипт в /usr/local/bin и юниты в systemd.
#
#   sudo bash scripts/install-backup-freshness.sh
#
# Почему из репозитория, а не копипастой: 13.12 на хосте стоял скрипт с max(),
# а в репозитории — без него; расхождение и есть долг, который эта установка
# закрывает. Повторный запуск ничего не меняет (install идемпотентен).
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SRC="$ROOT/infra/backup"

install -o root -g root -m 755 "$SRC/backup-freshness.sh" /usr/local/bin/backup-freshness.sh
install -o root -g root -m 644 "$SRC/backup-freshness.service" /etc/systemd/system/backup-freshness.service
install -o root -g root -m 644 "$SRC/backup-freshness.timer" /etc/systemd/system/backup-freshness.timer
systemctl daemon-reload
systemctl enable --now backup-freshness.timer >/dev/null 2>&1 || true

echo "скрипт: /usr/local/bin/backup-freshness.sh"
echo "юнит:   /etc/systemd/system/backup-freshness.service → /usr/local/bin/backup-freshness.sh"
echo "таймер: $(systemctl is-active backup-freshness.timer 2>/dev/null || echo неизвестно)"
