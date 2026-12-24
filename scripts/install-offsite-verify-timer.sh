#!/usr/bin/env bash
# Установка квартальной проверки внешней копии (stratum-offsite.py --verify) на хост.
#   sudo bash scripts/install-offsite-verify-timer.sh --apply
#   sudo bash scripts/install-offsite-verify-timer.sh --rollback <stamp>
# Скрипт, сервис и таймер ставятся из репозитория; перед заменой — бэкап;
# таймер НЕ включается автоматически: включение — отдельная строка владельца.
set -euo pipefail
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
SRC="$ROOT/infra/backup"
UNIT_DIR=/etc/systemd/system
BAK_ROOT=/var/backups/stratum-offsite-verify
TARGET_PY=/usr/local/bin/stratum-offsite.py
TARGET_SERVICE="$UNIT_DIR/stratum-offsite-verify.service"
TARGET_TIMER="$UNIT_DIR/stratum-offsite-verify.timer"

backup() {
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  dir="$BAK_ROOT/$stamp"
  mkdir -p "$dir"
  for f in "$TARGET_PY" "$TARGET_SERVICE" "$TARGET_TIMER"; do
    [ -f "$f" ] && cp -a "$f" "$dir/$(basename "$f")" || true
  done
  echo "$stamp"
}

rollback() {
  stamp="$1"
  dir="$BAK_ROOT/$stamp"
  [ -d "$dir" ] || { echo "нет бэкапа $dir" >&2; exit 1; }
  for name in stratum-offsite.py stratum-offsite-verify.service stratum-offsite-verify.timer; do
    target="$TARGET_PY"; [ "$name" = stratum-offsite-verify.service ] && target="$TARGET_SERVICE"
    [ "$name" = stratum-offsite-verify.timer ] && target="$TARGET_TIMER"
    if [ -f "$dir/$name" ]; then cp -a "$dir/$name" "$target"; else rm -f "$target"; fi
  done
  systemctl daemon-reload
  echo "откат выполнен из $dir"
}

case "${1:---apply}" in
  --apply)
    [ "$(id -u)" = 0 ] || { echo "запустите через sudo" >&2; exit 2; }
    stamp="$(backup)"
    install -o root -g root -m 755 "$SRC/stratum-offsite.py" "$TARGET_PY"
    install -o root -g root -m 644 "$SRC/stratum-offsite-verify.service" "$TARGET_SERVICE"
    install -o root -g root -m 644 "$SRC/stratum-offsite-verify.timer" "$TARGET_TIMER"
    systemctl daemon-reload
    echo "установлено; бэкап: $BAK_ROOT/$stamp; откат: sudo bash scripts/install-offsite-verify-timer.sh --rollback $stamp"
    if systemctl is-enabled stratum-offsite-verify.timer >/dev/null 2>&1; then
      echo "таймер уже включён"
    else
      echo "таймер установлен, но НЕ включён: sudo systemctl enable --now stratum-offsite-verify.timer"
    fi
    ;;
  --rollback)
    [ "$(id -u)" = 0 ] || { echo "запустите через sudo" >&2; exit 2; }
    [ -n "${2:-}" ] || { echo "usage: $0 --rollback <stamp>" >&2; exit 2; }
    rollback "$2"
    ;;
  *) echo "usage: $0 [--apply|--rollback <stamp>]" >&2; exit 2 ;;
esac
