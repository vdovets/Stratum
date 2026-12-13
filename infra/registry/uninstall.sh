#!/bin/sh
# Снятие таймера реестра тем (обратная операция к install.sh).
set -eu
systemctl disable --now registry.timer || true
rm -f /etc/systemd/system/registry.timer /etc/systemd/system/registry.service /usr/local/sbin/registry-run
systemctl daemon-reload
echo "таймер снят; снимок /srv/stratum/volume/inbox/registry/registry.json оставлен как есть"
