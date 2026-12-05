#!/usr/bin/env bash
# Обновление GeoIP DB-IP Lite (страны + города) и перезапуск счётчика.
# Запускается таймером geoip-update.timer раз в месяц (root).
#
# Города — отдельный файл: /data/geoip-city.csv. Он нужен только при
# CITY_STATS=1; если скачать не удалось, счётчик продолжает работать по странам.
set -euo pipefail

DATA=/opt/stacks/counter/data
MONTH="$(date +%Y-%m)"
PREV="$(date -d '1 month ago' +%Y-%m)"
TMP="$(mktemp /tmp/geoip-XXXXXX)"
CHANGED=0

cleanup() { rm -f "$TMP" "$TMP.gz"; }
trap cleanup EXIT

fetch_month() {
  # fetch_month <prefix> <dest> <min-lines> <label>
  local prefix="$1" dest="$2" min="$3" label="$4" url lines
  for m in "$MONTH" "$PREV"; do
    url="https://download.db-ip.com/free/${prefix}-${m}.csv.gz"
    if curl -fsSL --max-time 300 "$url" -o "$TMP.gz"; then
      gunzip -c "$TMP.gz" > "$TMP"
      lines="$(wc -l < "$TMP")"
      if [ "$lines" -lt "$min" ]; then
        echo "geoip($label): подозрительно мало строк ($lines), не меняю" >&2
        return 1
      fi
      [ -f "$dest" ] && cp -a "$dest" "$dest.bak" || true
      install -m 644 "$TMP" "$dest"
      echo "geoip($label): обновлён $(date -u +%FT%TZ), строк $lines, источник $url"
      CHANGED=1
      return 0
    fi
  done
  echo "geoip($label): не удалось скачать за $MONTH и $PREV" >&2
  return 1
}

fetch_month dbip-country-lite "$DATA/geoip.csv" 100000 country || true
fetch_month dbip-city-lite "$DATA/geoip-city.csv" 100000 city || true

# Кеш городов: разбор 7,5 млн строк занимает минуты, поэтому готовим заранее,
# чтобы рестарт счётчика читал компактный файл за секунды.
if [ -f "$DATA/geoip-city.csv" ]; then
  if GEOIP_CITY_CSV="$DATA/geoip-city.csv" python3 /opt/stacks/counter/app/counter.py --build-city-cache; then
    echo "geoip(city): кеш собран"
  else
    echo "geoip(city): кеш не собрался — счётчик разберёт CSV при старте" >&2
  fi
fi

if [ "$CHANGED" -eq 1 ]; then
  docker restart counter >/dev/null
  echo "geoip: counter перезапущен"
else
  echo "geoip: изменений нет"
fi
