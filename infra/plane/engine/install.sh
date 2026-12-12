#!/bin/sh
# Установка таймера движка Plane (режим A, решение 12.12).
#
# Запуск — на хосте под root:
#   sudo /srv/stratum/volume/infra/plane/engine/install.sh
#
# Идемпотентно: повторный запуск обновляет файлы и перезапускает таймер.
# Откат — uninstall.sh рядом.
set -eu

SRC=$(cd "$(dirname "$0")" && pwd)
install -m 755 "$SRC/plane-engine-run.sh" /usr/local/sbin/plane-engine-run
install -m 644 "$SRC/plane-engine.service" /etc/systemd/system/plane-engine.service
install -m 644 "$SRC/plane-engine.timer" /etc/systemd/system/plane-engine.timer
install -m 644 "$SRC/plane-engine.logrotate" /etc/logrotate.d/plane-engine
touch /var/log/plane-engine.log

systemctl daemon-reload
systemctl enable --now plane-engine.timer
systemctl restart plane-engine.timer

echo "таймер установлен:"
systemctl --no-pager list-timers plane-engine.timer
echo "лог: /var/log/plane-engine.log; ручной прогон: systemctl start plane-engine.service"
