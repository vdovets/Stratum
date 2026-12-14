#!/bin/sh
# Установка «Свежести памяти» на хост: скрипт в /usr/local/bin, юнит и таймер.
#
#   sudo bash scripts/install-memory-freshness.sh            # план
#   sudo bash scripts/install-memory-freshness.sh --apply    # установить и включить
#
# Push-URL монитора «Свежесть памяти» лежит в /etc/stratum/kuma-memory-fresh.push
# (600) и в git не попадает; без него скрипт честно откажет с кодом 1.
# Монитор создаётся в Kuma (UI или kuma-monitor.mjs с 2FA) до первого прогона.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SRC="$ROOT/infra/memory-search"
APPLY=0
[ "${1:-}" = "--apply" ] && APPLY=1

echo "== что будет сделано"
echo "   $SRC/memory-freshness.sh -> /usr/local/bin/memory-freshness.sh"
echo "   $SRC/memory-freshness.service -> /etc/systemd/system/memory-freshness.service"
echo "   $SRC/memory-freshness.timer -> /etc/systemd/system/memory-freshness.timer"
echo "   systemctl daemon-reload && systemctl enable --now memory-freshness.timer"
echo "   push-URL: /etc/stratum/kuma-memory-fresh.push (600, создать при мониторе)"

if [ "$APPLY" -eq 0 ]; then
  echo "== план; повторить с --apply"
  exit 0
fi

install -o root -g root -m 755 "$SRC/memory-freshness.sh" /usr/local/bin/memory-freshness.sh
install -o root -g root -m 644 "$SRC/memory-freshness.service" /etc/systemd/system/memory-freshness.service
install -o root -g root -m 644 "$SRC/memory-freshness.timer" /etc/systemd/system/memory-freshness.timer
systemctl daemon-reload
systemctl enable --now memory-freshness.timer
echo "== установлено"
[ -s /etc/stratum/kuma-memory-fresh.push ] || echo "ВНИМАНИЕ: нет push-URL — добавьте его после создания монитора"
systemctl list-timers memory-freshness.timer --no-pager
