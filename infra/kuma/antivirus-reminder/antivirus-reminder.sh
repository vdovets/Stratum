#!/bin/bash
# stratum-antivirus-reminder — состояние недельной антивирусной проверки → push в Kuma.
#
# Запускается таймером stratum-antivirus-reminder.timer (раз в сутки).
# Читает push-URL монитора «Антивирус сайтов (неделя)» из файла 600 и отмечает
# статус: моложе N дней — up, иначе down (down = Kuma пришлёт алерт в Telegram).
#
# Секретов не печатает: в журнал попадают только статус и возраст отметки.
# См. infra/kuma/antivirus-reminder/README.md
set -euo pipefail

URL_FILE="${ANTIVIRUS_URL_FILE:-/etc/stratum/kuma-antivirus-push}"
MARK="${ANTIVIRUS_MARK_FILE:-/var/lib/stratum/antivirus-check}"
DAYS="${ANTIVIRUS_REMIND_DAYS:-7}"

[ -r "$URL_FILE" ] || { echo "нет $URL_FILE (push-URL монитора)" >&2; exit 1; }
BASE="$(tr -d '[:space:]' < "$URL_FILE")"
BASE="${BASE%%\?*}"
case "$BASE" in
  https://*/api/push/*) ;;
  *) echo "в $URL_FILE не push-URL Kuma" >&2; exit 2 ;;
esac

now="$(date +%s)"
if [ -f "$MARK" ]; then
  age_days=$(( (now - $(stat -c %Y "$MARK")) / 86400 ))
else
  age_days=9999
fi

if [ "$age_days" -ge "$DAYS" ]; then
  status=down
  msg="Пора проверить сайты антивирусом: Рег.ру → Хостинг → Антивирус. После проверки отметь: bash scripts/antivirus-check-mark.sh"
else
  status=up
  msg="проверено ${age_days} дн. назад"
fi

curl -fsS --max-time 15 -G \
  --data-urlencode "status=$status" \
  --data-urlencode "msg=$msg" \
  --data-urlencode "ping=$now" \
  "$BASE" > /dev/null

echo "$(date -Is) status=$status age_days=$age_days"
