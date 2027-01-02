#!/usr/bin/env bash
# NPM-хост + сертификат Let's Encrypt для liveshare-relay (запуск на хосте stratum от root).
# Использование: sudo bash scripts/liveshare-npm-host.sh [--domain liveshare.offlinenet.io]
#   --rollback — удалить proxy-host и сертификат (npm-host.cjs/npm-cert.mjs — идемпотентны,
#                удаление — вручную в UI NPM: Proxy Hosts → Delete; Certificates → Delete).
# Порядок: проверить DNS → создать proxy-host (liveshare-relay:8787, ws, без Access List —
# у relay свой логин) → выпустить сертификат LE и включить ssl_forced/http2.
# Секреты NPM читаются внутри контейнера npm и не печатаются.
set -euo pipefail
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DOMAIN="liveshare.offlinenet.io"
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:?домен}"; shift 2 ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
done
ip=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
if [ -z "$ip" ] || [ "$ip" != "82.23.177.216" ]; then
  echo "liveshare-npm-host: $DOMAIN не указывает на 82.23.177.216 (сейчас: ${ip:-нет A-записи}) — сначала DNS в reg.ru" >&2
  exit 3
fi
echo "liveshare-npm-host: DNS ок ($DOMAIN -> $ip)"
docker cp "$SCRIPT_DIR/npm-host.cjs" npm:/tmp/npm-host.cjs >/dev/null
out=$(docker exec npm node /tmp/npm-host.cjs --domains "$DOMAIN" --forward-host liveshare-relay --forward-port 8787 2>&1)
echo "$out"
host_id=$(printf '%s\n' "$out" | sed -n 's/.*id \([0-9][0-9]*\).*/\1/p' | head -1)
if [ -z "$host_id" ]; then echo "liveshare-npm-host: не удалось определить id proxy-host" >&2; exit 4; fi
docker cp "$SCRIPT_DIR/npm-cert.mjs" npm:/tmp/npm-cert.cjs >/dev/null
docker exec npm node /tmp/npm-cert.cjs --domains "$DOMAIN" --host-id "$host_id"
echo "liveshare-npm-host: готово — https://$DOMAIN (health: https://$DOMAIN/__liveshare/health)"
