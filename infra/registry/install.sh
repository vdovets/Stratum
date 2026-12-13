#!/bin/sh
# Установка таймера реестра тем.
#
# Запуск — на хосте под root:
#   sudo /srv/stratum/volume/infra/registry/install.sh
#
# Идемпотентно: повторный запуск обновляет файлы и перезапускает таймер.
# Откат — uninstall.sh рядом.
set -eu

SRC=$(cd "$(dirname "$0")" && pwd)
install -m 755 "$SRC/registry-run.sh" /usr/local/sbin/registry-run
install -m 644 "$SRC/registry.service" /etc/systemd/system/registry.service
install -m 644 "$SRC/registry.timer" /etc/systemd/system/registry.timer

systemctl daemon-reload
systemctl enable --now registry.timer
systemctl restart registry.timer

echo "таймер установлен:"
systemctl --no-pager list-timers registry.timer
echo "снимок: /srv/stratum/volume/inbox/registry/registry.json; ручной прогон: systemctl start registry.service"
