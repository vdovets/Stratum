#!/usr/bin/env bash
# C2 R-28: убрать публичные NPM-хосты Portainer (infra.offlinenet.io) и code-server (code.offlinenet.io) из интернета (бэкап, выкл., проверка, откат).
# Выключает proxy_host через API NPM внутри контейнера (enabled:false), без правки
# database.sqlite и файлов nginx; NPM сам перегенерирует конфиг и перезагрузит nginx.
# Проверяет, что снаружи хосты отвечают 404, а контрольные сайты живы; при сбое
# возвращает enabled:true по сохранённому бэкапу. Доступ после меры — через
# SSH-туннель/VPN к контейнеру (порты на хост не опубликованы). 0 ИИ.
# Запуск на хосте stratum (root):
#   bash scripts/npm-admin-exposure.sh --status|--apply|--rollback <бэкап>
set -euo pipefail

MODE="${1:-}"; shift || true
BACKUP_DIR="${1:-}"

NPM_CONTAINER="${NPM_CONTAINER:-npm}"
BACKUP_ROOT="${NPM_EXPOSURE_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
STATE=/var/lib/stratum/npm-admin-exposure.json
HOSTS=(infra.offlinenet.io code.offlinenet.io)

fail() { echo "npm-admin-exposure: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "нужен root"

# NPM API внутри контейнера: JWT из /data/keys.json (значение не печатается).
npm_node() {
  local op="$1" ids="$2"
  docker exec -i -e NPM_OP="$op" -e NPM_IDS="$ids" "$NPM_CONTAINER" node - <<'JS'
const fs = require('node:fs')
const { createRequire } = require('node:module')
const req = createRequire('/app/package.json')
const jwt = req('jsonwebtoken')
const keys = JSON.parse(fs.readFileSync('/data/keys.json', 'utf8'))
const token = jwt.sign({ attrs: { id: Number(process.env.NPM_USER_ID || 1) }, scope: ['user'] }, keys.key,
  { algorithm: 'RS256', expiresIn: '5m' })
const BASE = 'http://127.0.0.1:81/api/nginx'
const op = process.env.NPM_OP
const ids = String(process.env.NPM_IDS || '').split(',').map(Number).filter(Boolean)
async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60000),
  })
  const text = await res.text()
  let data
  try { data = JSON.parse(text) } catch { data = text }
  return { status: res.status, data }
}
const TARGET = ['infra.offlinenet.io', 'code.offlinenet.io']
async function list() {
  const r = await call('GET', '/proxy-hosts')
  if (r.status !== 200) throw new Error('GET proxy-hosts: ' + r.status)
  return r.data.filter((h) => ids.length ? ids.includes(h.id) : (h.domain_names || []).some((d) => TARGET.includes(d)))
}
async function setEnabled(h, enabled) {
  // Штатные маршруты NPM: POST /proxy-hosts/<id>/disable|enable — они сами
  // удаляют/создают nginx-конфиг и перезагружают nginx (PUT enabled только меняет поле в БД).
  const r = await call('POST', '/proxy-hosts/' + h.id + (enabled ? '/enable' : '/disable'))
  if (r.status >= 400) throw new Error((enabled ? 'enable' : 'disable') + ' proxy-host ' + h.id + ': ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 300))
}
;(async () => {
  if (op === 'list') {
    const rows = (await list()).map((h) => ({
      id: h.id, domains: h.domain_names, enabled: h.enabled,
      forward_host: h.forward_host, forward_port: h.forward_port,
    }))
    console.log(JSON.stringify(rows))
  } else if (op === 'backup') {
    console.log(JSON.stringify(await list()))
  } else if (op === 'disable' || op === 'enable') {
    const rows = await list()
    if (!rows.length) throw new Error('целевые proxy-hosts не найдены')
    for (const h of rows) await setEnabled(h, op === 'enable')
    console.log(JSON.stringify(rows.map((h) => ({ id: h.id, domains: h.domain_names }))))
  } else {
    throw new Error('неизвестная операция: ' + op)
  }
})().catch((e) => { console.error(e.message); process.exit(1) })
JS
}

http_code() {
  local host="$1" code i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    code=$(curl -sk -o /dev/null -w '%{http_code}' -m 10 --resolve "$host:443:127.0.0.1" "https://$host/" 2>/dev/null || true)
    [ -n "$code" ] || code=000
    if [ "$code" != 000 ]; then printf '%s' "$code"; return 0; fi
    sleep 2
  done
  printf '%s' "$code"
}

host_ids() {
  npm_node list "" | python3 -c 'import json,sys; print(",".join(str(x["id"]) for x in json.load(sys.stdin)))'
}

restore_from() {
  local bak="$1"
  [ -f "$bak/proxy_hosts.json" ] || fail "в бэкапе нет proxy_hosts.json: $bak"
  local ids
  ids=$(python3 -c 'import json,sys; print(",".join(str(x["id"]) for x in json.load(open(sys.argv[1]))))' "$bak/proxy_hosts.json") \
    || fail "не разобрать бэкап $bak/proxy_hosts.json"
  npm_node enable "$ids" >/dev/null || fail "не вернуть enabled=true для host id $ids"
  local i code
  for i in 1 2 3 4 5 6 7 8 9 10; do
    code=$(http_code infra.offlinenet.io)
    case "$code" in 200|302|401) return 0 ;; esac
    sleep 2
  done
  fail "после отката infra.offlinenet.io -> $code (ожидали 200/302/401)"
}

do_status() {
  local json h
  json=$(npm_node list "") || fail "не получить список proxy-hosts через API NPM"
  echo "хосты: $json"
  for h in "${HOSTS[@]}"; do echo "$h -> $(http_code "$h")"; done
  echo "core.offlinenet.io -> $(http_code core.offlinenet.io)"
  echo "ports: portainer=$(docker port portainer 2>/dev/null | tr '\n' ' ') code=$(docker port code 2>/dev/null | tr '\n' ' ')"
  [ -f "$STATE" ] && echo "state: $(cat "$STATE")" || echo "state: нет"
}

do_apply() {
  local stamp bak ids json bad h c
  ids=$(host_ids) || fail "не получить ids proxy-hosts через API NPM"
  [ -n "$ids" ] || fail "хосты infra.offlinenet.io/code.offlinenet.io уже не найдены в NPM"

  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  bak="$BACKUP_ROOT/${stamp}-npm-admin-exposure"
  mkdir -p "$bak"
  chmod 700 "$bak"
  npm_node backup "$ids" > "$bak/proxy_hosts.json" || { rm -rf "$bak"; fail "бэкап proxy-hosts не прошёл"; }
  chmod 600 "$bak/proxy_hosts.json"

  if ! npm_node disable "$ids" >/dev/null; then
    restore_from "$bak" || true
    fail "выключение proxy-hosts не прошло — откат выполнен (бэкап $bak)"
  fi
  sleep 3

  bad=0
  for h in "${HOSTS[@]}"; do
    c=$(http_code "$h")
    # NPM default_server на 443 делает ssl_reject_handshake + return 444 → curl видит 000;
    # 404 — если default отвечает кодом. Всё, что отдаёт приложение/редирект, — провал.
    case "$c" in
      000|404) ;;
      *) echo "хост всё ещё обслуживается: $h -> $c (ожидали 000/404)" >&2; bad=1 ;;
    esac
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
    restore_from "$bak"
    fail "проверка после меры не прошла — откат выполнен (бэкап $bak)"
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
