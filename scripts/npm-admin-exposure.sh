#!/usr/bin/env bash
# C2 R-28: убрать публичные NPM-хосты Portainer (infra.offlinenet.io) и code-server (code.offlinenet.io) из интернета (бэкап, выкл., проверка, откат).
# Выключает proxy_host в
# database.sqlite, убирает его nginx-конфиг и перезагружает NPM; проверяет, что
# снаружи эти хосты больше не отвечают приложением, а остальные сайты живы.
# Доступ после меры — только через SSH-туннель/VPN к контейнеру (порты на хост
# не опубликованы). 0 ИИ. Запуск на хосте stratum (root):
#   bash scripts/npm-admin-exposure.sh --status|--apply|--rollback <бэкап>
set -euo pipefail

MODE="${1:-}"; shift || true
BACKUP_DIR="${1:-}"

NPM_DATA="${NPM_DATA:-/opt/stacks/infra/npm/data}"
DB="$NPM_DATA/database.sqlite"
CONF_DIR="$NPM_DATA/nginx/proxy_host"
BACKUP_ROOT="${NPM_EXPOSURE_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
STATE=/var/lib/stratum/npm-admin-exposure.json
HOSTS=(infra.offlinenet.io code.offlinenet.io)

fail() { echo "npm-admin-exposure: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "нужен root"

py_list() {
  python3 - "$DB" <<'PY'
import json, sqlite3, sys
con = sqlite3.connect(sys.argv[1], timeout=30)
rows = con.execute("select id, domain_names, forward_host, enabled from proxy_host order by id").fetchall()
out = []
for i, domains, fhost, enabled in rows:
    try:
        ds = json.loads(domains)
    except Exception:
        ds = [domains]
    if any(h in ds for h in ('infra.offlinenet.io', 'code.offlinenet.io')):
        out.append({'id': i, 'domains': ds, 'forward_host': fhost, 'enabled': enabled})
print(json.dumps(out))
PY
}

http_code() {
  local host="$1"
  curl -sk -o /dev/null -w '%{http_code}' -m 10 --resolve "$host:443:127.0.0.1" "https://$host/" 2>/dev/null || echo 000
}

reload_npm() {
  docker exec npm nginx -t >/dev/null 2>&1 || return 1
  docker exec npm nginx -s reload >/dev/null 2>&1 || return 1
  sleep 2
}

restore_from() {
  local bak="$1" id
  [ -f "$bak/database.sqlite" ] || fail "в бэкапе нет database.sqlite: $bak"
  python3 - "$bak/database.sqlite" "$DB" <<'PY' || fail "не вернуть database.sqlite (sqlite backup)"
import sqlite3, sys
src = sqlite3.connect('file:' + sys.argv[1] + '?mode=ro', uri=True)
dst = sqlite3.connect(sys.argv[2], timeout=30)
src.backup(dst)
dst.close(); src.close()
PY
  chmod 600 "$DB" || fail "не выставить права на database.sqlite"
  for f in "$bak"/proxy_host-*.conf; do
    [ -f "$f" ] || continue
    id="${f##*/proxy_host-}"; id="${id%.conf}"
    [ -f "$CONF_DIR/$id.conf" ] || cp -a "$f" "$CONF_DIR/$id.conf" || fail "не вернуть конфиг $id"
  done
  reload_npm || fail "nginx не перезапустился после отката"
}

do_status() {
  local json
  json=$(py_list) || fail "не прочитать database.sqlite"
  echo "хосты: $json"
  local h
  for h in "${HOSTS[@]}"; do echo "$h -> $(http_code "$h")"; done
  echo "core.offlinenet.io -> $(http_code core.offlinenet.io)"
  echo "ports: portainer=$(docker port portainer 2>/dev/null | tr '\n' ' ') code=$(docker port code 2>/dev/null | tr '\n' ' ')"
  [ -f "$STATE" ] && echo "state: $(cat "$STATE")" || echo "state: нет"
}

do_apply() {
  local json stamp bak id
  json=$(py_list) || fail "не прочитать database.sqlite"
  [ "$json" != "[]" ] || fail "хосты infra.offlinenet.io/code.offlinenet.io уже не найдены в NPM"

  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  bak="$BACKUP_ROOT/${stamp}-npm-admin-exposure"
  mkdir -p "$bak"
  chmod 700 "$bak"
  # Согласованный бэкап SQLite через backup API (файл копируется на работающем NPM).
  python3 - "$DB" "$bak/database.sqlite" <<'PY' || fail "бэкап database.sqlite не прошёл"
import sqlite3, sys
src = sqlite3.connect(sys.argv[1], timeout=30)
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
dst.close(); src.close()
PY
  chmod 600 "$bak/database.sqlite"
  local f
  for f in "$CONF_DIR"/*.conf; do
    [ -f "$f" ] || continue
    if grep -qE 'server_name[^;]*(infra\.offlinenet\.io|code\.offlinenet\.io)' "$f" 2>/dev/null; then
      cp -a "$f" "$bak/proxy_host-${f##*/}" || fail "бэкап конфига ${f##*/} не прошёл"
    fi
  done
  printf '%s\n' "$json" > "$bak/affected.json"

  # Выключить proxy_host в БД и убрать его конфиги из nginx.
  python3 - "$DB" <<'PY' || fail "UPDATE proxy_host не прошёл"
import json, sqlite3, sys
con = sqlite3.connect(sys.argv[1], timeout=30)
rows = con.execute("select id, domain_names from proxy_host").fetchall()
ids = []
for i, domains in rows:
    try:
        ds = json.loads(domains)
    except Exception:
        ds = [domains]
    if any(h in ds for h in ('infra.offlinenet.io', 'code.offlinenet.io')):
        ids.append(i)
if not ids:
    raise SystemExit('no hosts')
con.execute('update proxy_host set enabled=0 where id in (%s)' % ','.join('?' for _ in ids), ids)
con.commit(); con.close()
PY
  for f in "$CONF_DIR"/*.conf; do
    [ -f "$f" ] || continue
    if grep -qE 'server_name[^;]*(infra\.offlinenet\.io|code\.offlinenet\.io)' "$f" 2>/dev/null; then
      rm -f "$f"
    fi
  done
  if ! reload_npm; then
    restore_from "$bak"; fail "NPM не перезагрузился — откат выполнен"
  fi
  sleep 2

  local bad=0 h c
  for h in "${HOSTS[@]}"; do
    c=$(http_code "$h")
    if [ "$c" != 404 ]; then echo "ожидали 404 (хост выключен), получили $h -> $c" >&2; bad=1; fi
  done
  c=$(http_code core.offlinenet.io)
  case "$c" in
    200|401|302) ;;
    *) echo "контрольный сайт core.offlinenet.io -> $c (ожидали 200/401/302)" >&2; bad=1 ;;
  esac
  if [ -n "$(docker port portainer 2>/dev/null)" ] || [ -n "$(docker port code 2>/dev/null)" ]; then
    echo "у portainer/code есть host-published порты — это не VPN-only" >&2; bad=1
  fi
  if [ "$bad" = 1 ]; then
    restore_from "$bak"; fail "проверка после меры не прошла — откат выполнен (бэкап $bak)"
  fi
  printf '{"at":"%s","hosts":["infra.offlinenet.io","code.offlinenet.io"],"backup":"%s","result":"ok"}\n' \
    "$stamp" "$bak" > "$STATE"
  echo "npm-admin-exposure: ok infra=$(http_code infra.offlinenet.io) code=$(http_code code.offlinenet.io) core=$(http_code core.offlinenet.io) бэкап=$bak"
}

case "$MODE" in
  --status) do_status ;;
  --apply) do_apply ;;
  --rollback)
    [ -n "$BACKUP_DIR" ] || fail "укажите каталог бэкапа"
    [ -d "$BACKUP_DIR" ] || fail "нет каталога $BACKUP_DIR"
    restore_from "$BACKUP_DIR"
    rm -f "$STATE"
    echo "откат выполнен из $BACKUP_DIR; infra=$(http_code infra.offlinenet.io) code=$(http_code code.offlinenet.io) core=$(http_code core.offlinenet.io)"
    ;;
  *) echo "использование: $0 --status | --apply | --rollback <бэкап>" >&2; exit 2 ;;
esac
