#!/usr/bin/env bash
# Обновление GeoIP DB-IP Lite country и перезапуск счётчика.
# Запускается таймером geoip-update.timer раз в месяц (root).
set -euo pipefail

DATA=/opt/stacks/counter/data
DST="$DATA/geoip.csv"
TMP="$(mktemp /tmp/geoip-XXXXXX)"
MONTH="$(date +%Y-%m)"
URL="https://download.db-ip.com/free/dbip-country-lite-${MONTH}.csv.gz"

cleanup() { rm -f "$TMP" "$TMP.gz"; }
trap cleanup EXIT

if ! curl -fsSL --max-time 180 "$URL" -o "$TMP.gz"; then
  PREV="$(date -d '1 month ago' +%Y-%m)"
  URL="https://download.db-ip.com/free/dbip-country-lite-${PREV}.csv.gz"
  curl -fsSL --max-time 180 "$URL" -o "$TMP.gz"
fi

gunzip -c "$TMP.gz" > "$TMP"
LINES="$(wc -l < "$TMP")"
if [ "$LINES" -lt 100000 ]; then
  echo "geoip: подозрительно мало строк ($LINES), не меняю" >&2
  exit 1
fi

cp -a "$DST" "$DST.bak" 2>/dev/null || true
install -m 644 "$TMP" "$DST"
echo "geoip: обновлён $(date -u +%FT%TZ), строк $LINES, источник $URL"
docker restart counter >/dev/null
