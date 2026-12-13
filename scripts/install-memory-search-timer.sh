#!/usr/bin/env bash
# Установка таймера memory-search на stratum (host-side, systemd).
#
# Зачем: индекс памяти должен догонять docs/ сам, а не по «вспомнил — запустил».
# Подробности — infra/memory-search/README.md.
#
# Использование (на хосте):
#   sudo bash /srv/stratum/volume/scripts/install-memory-search-timer.sh          # план
#   sudo bash /srv/stratum/volume/scripts/install-memory-search-timer.sh --apply  # установить
#
# Откат:
#   sudo systemctl disable --now memory-search.timer
#   sudo rm /etc/systemd/system/memory-search.{service,timer}
#   sudo systemctl daemon-reload
set -euo pipefail

ROOT="${ROOT:-/srv/stratum/volume}"
SRC="$ROOT/infra/memory-search"
UNIT_DIR=/etc/systemd/system
APPLY=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

[ -d "$SRC" ] || { echo "нет $SRC — запускать на хосте, где репозиторий смонтирован" >&2; exit 1; }
[ -f "$SRC/refresh.sh" ] || { echo "нет $SRC/refresh.sh" >&2; exit 1; }

echo "== что будет сделано"
echo "   $SRC/memory-search.service -> $UNIT_DIR/memory-search.service"
echo "   $SRC/memory-search.timer   -> $UNIT_DIR/memory-search.timer"
echo "   install -m 0755 $SRC/refresh.sh -> остаётся на месте (systemd берёт оттуда)"
echo "   systemctl daemon-reload && systemctl enable --now memory-search.timer"
echo "   лог: /var/log/memory-search-refresh.log"

if [ "$APPLY" -eq 0 ]; then
  echo "== план; повторить с --apply"
  exit 0
fi

# refresh.sh уже с правами 0755 в git — копировать его самого на себя нельзя
# (`install` отвечает "are the same file" и обрывает установку до копирования юнитов).
chmod 0755 "$SRC/refresh.sh"
install -m 0644 "$SRC/memory-search.service" "$UNIT_DIR/memory-search.service"
install -m 0644 "$SRC/memory-search.timer" "$UNIT_DIR/memory-search.timer"
systemctl daemon-reload
systemctl enable --now memory-search.timer
echo "== установлено"
systemctl list-timers memory-search.timer --no-pager
