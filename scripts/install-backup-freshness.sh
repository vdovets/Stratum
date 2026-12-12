#!/bin/sh
# Установка «Свежести бэкапа» на хост: скрипт в /usr/local/bin и юнит в systemd.
#
#   sudo bash scripts/install-backup-freshness.sh
#
# Почему из репозитория, а не копипастой: 13.12 на хосте стоял скрипт с max(),
# а в репозитории — без него; расхождение и есть долг, который эта установка
# закрывает. Повторный запуск ничего не меняет.
#
# Расписания — за владельцем: установщик НЕ перезаписывает существующий таймер и
# НЕ включает его. Новый таймер ставится только если его ещё нет; включение —
# отдельная строка, которую запускает человек.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SRC="$ROOT/infra/backup"

install -o root -g root -m 755 "$SRC/backup-freshness.sh" /usr/local/bin/backup-freshness.sh
install -o root -g root -m 644 "$SRC/backup-freshness.service" /etc/systemd/system/backup-freshness.service

if [ -f /etc/systemd/system/backup-freshness.timer ]; then
  if cmp -s "$SRC/backup-freshness.timer" /etc/systemd/system/backup-freshness.timer; then
    echo "таймер уже стоит и совпадает — расписание не трогаем"
  else
    echo "ВНИМАНИЕ: таймер на хосте отличается от репозиторного — не перезаписываю"
    echo "  сравните: diff $SRC/backup-freshness.timer /etc/systemd/system/backup-freshness.timer"
  fi
else
  install -o root -g root -m 644 "$SRC/backup-freshness.timer" /etc/systemd/system/backup-freshness.timer
  echo "таймер установлен, но НЕ включён: sudo systemctl enable --now backup-freshness.timer"
fi

systemctl daemon-reload

echo "скрипт: /usr/local/bin/backup-freshness.sh"
echo "юнит:   /etc/systemd/system/backup-freshness.service → /usr/local/bin/backup-freshness.sh"
echo "таймер: $(systemctl is-active backup-freshness.timer 2>/dev/null || echo неизвестно)"
