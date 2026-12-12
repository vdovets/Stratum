#!/bin/sh
# Снятие таймера движка Plane. Лог и состояние прогонов не трогаем.
set -eu
systemctl disable --now plane-engine.timer 2>/dev/null || true
rm -f /etc/systemd/system/plane-engine.service /etc/systemd/system/plane-engine.timer
rm -f /usr/local/sbin/plane-engine-run
rm -f /etc/logrotate.d/plane-engine
systemctl daemon-reload
echo "таймер снят; лог /var/log/plane-engine.log остался"
