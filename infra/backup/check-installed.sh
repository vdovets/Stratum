#!/bin/sh
# Проверка «установленное == репозиторий» и напоминание о квартальном --verify.
#
# Зачем: 2026-12-13 ночной бэкап шёл старым /usr/local/bin/stratum-offsite.py —
# без check_space() — потому что скрипт обновили в репозитории, а на хост не
# переустановили. Ошибка молчит: бэкап «работает», просто другой версией.
#
# Заодно напоминание о проверке восстановления: `--verify` докачивает комплект
# и открывает tar/restic — руками, раз в квартал. Отметку пишет сам --verify
# (/var/lib/stratum/offsite-verify-at), возраст проверяем здесь.
#
# Коды: 0 — всё совпало; 1 — дрейф или просроченная проверка.
# Запуск: systemd-таймер backup-drift.timer (ежедневно 05:20).
set -u

ROOT=${ROOT:-/srv/stratum/volume}
KUMA_FILE=${KUMA_PUSH_FILE:-/etc/stratum/kuma-backup-scripts.push}
VERIFY_FILE=${OFFSITE_VERIFY_STATE:-/var/lib/stratum/offsite-verify-at}
VERIFY_DAYS=${VERIFY_DAYS:-120}
# Куда установлены копии; переопределяется тестом.
BIN=${BIN:-/usr/local/bin}

kuma_push() {
  [ -s "$KUMA_FILE" ] || return 0
  url=$(cat "$KUMA_FILE")
  curl -fsS -m 15 -G "$url" --data-urlencode "status=$1" --data-urlencode "msg=$2" >/dev/null 2>&1 || true
}

# Что установлено куда: source в репозитории и путь на хосте.
drift=0
while read -r src dst; do
  if [ ! -f "$src" ]; then
    echo "нет источника: $src (репозиторий смонтирован?)"
    drift=1
    continue
  fi
  if [ ! -f "$dst" ]; then
    echo "не установлен: $dst"
    drift=1
    continue
  fi
  if ! cmp -s "$src" "$dst"; then
    echo "дрейф: $dst отличается от $src"
    drift=1
  fi
done <<EOF
$ROOT/infra/backup/stratum-offsite.py $BIN/stratum-offsite.py
$ROOT/infra/backup/backup-freshness.sh $BIN/backup-freshness.sh
$ROOT/infra/backup/stratum-backup.sh $BIN/stratum-backup.sh
$ROOT/infra/backup/check-installed.sh $BIN/check-installed.sh
EOF

# Сетевой дрейф (L475): NPM resolve/upstreams и proxy_net — тот же ежедневный таймер.
net_drift=0
if ! bash "$ROOT/scripts/proxy-net-ensure.sh" --check >/tmp/network-drift-proxy.log 2>&1; then
  echo "дрейф сети: proxy_net — $(tail -1 /tmp/network-drift-proxy.log 2>/dev/null)"
  net_drift=1
fi
if ! bash "$ROOT/scripts/npm-upstream-keepalive.sh" --check >/tmp/network-drift-npm.log 2>&1; then
  echo "дрейф сети: NPM upstream/resolve — $(tail -1 /tmp/network-drift-npm.log 2>/dev/null)"
  net_drift=1
fi
if [ "$net_drift" -ne 0 ]; then
  echo "результат: сетевой дрейф (proxy_net/NPM)"
  kuma_push down network-drift
  exit 1
fi

# Аудит Docker (L568): docker.sock/privileged/host-network/root, дрейф и create-события — тот же таймер.
if ! bash "$ROOT/infra/security/docker-audit.sh" >/tmp/docker-audit.log 2>&1; then
  echo "дрейф Docker:"
  tail -8 /tmp/docker-audit.log 2>/dev/null
  kuma_push down docker-audit
  exit 1
fi

# Возраст последней успешной проверки восстановления.
verify_age="?"
if [ -s "$VERIFY_FILE" ]; then
  at=$(sed -n 's/.*"at"[^"]*"\([^"]*\)".*/\1/p' "$VERIFY_FILE")
  if [ -n "$at" ]; then
    then_s=$(date -d "$at" +%s 2>/dev/null || echo 0)
    now_s=$(date +%s)
    if [ "$then_s" -gt "$now_s" ]; then
      # Отметка из будущего (сбитые часы или ручная правка) — считаем свежей.
      verify_age=0
    elif [ "$then_s" -gt 0 ]; then
      verify_age=$(( (now_s - then_s) / 86400 ))
    fi
  fi
fi

if [ "$drift" -ne 0 ]; then
  echo "результат: дрейф установленных скриптов"
  kuma_push down drift
  exit 1
fi

if [ "$verify_age" = "?" ] || [ "$verify_age" -gt "$VERIFY_DAYS" ]; then
  echo "проверка восстановления: возраст ${verify_age} дн. (лимит $VERIFY_DAYS) — пора sudo stratum-offsite.py --verify"
  kuma_push down "verify-due-${verify_age}d"
  exit 1
fi

echo "результат: установленное совпадает с репозиторием; сеть proxy_net/NPM — без дрейфа; Docker-аудит — ок; проверка восстановления ${verify_age} дн. назад"
kuma_push up "installed-ok · verify-${verify_age}d"
exit 0
