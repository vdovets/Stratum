#!/usr/bin/env bash
# Создание резервного Xray VLESS+REALITY на 8443 в уже развёрнутой 3x-ui.
# Запуск на хосте stratum от root:
#   ssh ... 'sudo -n bash -s' < infra/x-ui/setup-inbound.sh
# Секреты (пароль панели, UUID/ключи) не печатаются: пароль — в root-only файле,
# UUID/ключи — только в панели; в git и чат не попадают.
set -Eeuo pipefail

CONTAINER=x-ui
PANEL="http://127.0.0.1:2053"
REMARK="${REMARK:-vpn-offlinenet}"
PORT="${PORT:-8443}"
TARGET="${TARGET:-www.microsoft.com:443}"
SERVER_NAME="${SERVER_NAME:-www.microsoft.com}"
CLIENTS="${CLIENTS:-laptop phone family-1 family-2}"
DB_DIR="/opt/stacks/x-ui/db"
SECRETS_DIR="/opt/stacks/x-ui/secrets"
CRED_FILE="$SECRETS_DIR/panel-admin.txt"
STAMP=$(date -u +%Y%m%d-%H%M%S)
BACKUP="/srv/stratum/volume/inbox/backups/${STAMP}-x-ui-inbound"

CHANGED=0
JAR=$(mktemp)
TMP_CRED=""
chmod 600 "$JAR"

cleanup() {
  local rc=$?
  rm -f "$JAR"
  if [ -n "$TMP_CRED" ]; then rm -f "$TMP_CRED"; fi
  if [ "$rc" -ne 0 ]; then
    echo "ошибка setup-inbound (код $rc)"
    if [ "$CHANGED" -eq 1 ]; then
      echo "откат: возвращаю базу x-ui из $BACKUP/db"
      docker stop "$CONTAINER" >/dev/null 2>&1 || true
      rm -rf "$DB_DIR"
      cp -a "$BACKUP/db" "$DB_DIR"
      if [ -f "$BACKUP/panel-admin.txt" ]; then
        cp -a "$BACKUP/panel-admin.txt" "$CRED_FILE"
      else
        rm -f "$CRED_FILE"
      fi
      docker start "$CONTAINER" >/dev/null 2>&1 || true
      echo "откат выполнен; бэкап: $BACKUP"
    else
      echo "изменений не было; бэкап: $BACKUP"
    fi
  fi
}
trap cleanup EXIT
trap 'exit 1' ERR

[ "$(id -u)" -eq 0 ] || { echo "нужен root"; exit 1; }
for c in docker curl jq openssl; do command -v "$c" >/dev/null; done
docker inspect "$CONTAINER" >/dev/null

mkdir -p "$BACKUP" && chmod 700 "$BACKUP"
cp -a "$DB_DIR" "$BACKUP/db"
if [ -f "$CRED_FILE" ]; then cp -a "$CRED_FILE" "$BACKUP/panel-admin.txt"; fi
cat > "$BACKUP/rollback.sh" <<ROLLBACK
#!/bin/bash
set -Eeuo pipefail
docker stop $CONTAINER || true
rm -rf "$DB_DIR"
cp -a "$BACKUP/db" "$DB_DIR"
if [ -f "$BACKUP/panel-admin.txt" ]; then cp -a "$BACKUP/panel-admin.txt" "$CRED_FILE"; else rm -f "$CRED_FILE"; fi
docker start $CONTAINER
echo "rollback x-ui inbound: база и учётка возвращены из $BACKUP"
ROLLBACK
chmod 700 "$BACKUP/rollback.sh"

csrf_get() {
  curl -sS --max-time 10 -b "$JAR" -c "$JAR" "$PANEL/csrf-token" | jq -r '.obj // empty'
}

api() {
  local method=$1 path=$2
  shift 2
  local csrf
  csrf=$(csrf_get)
  [ -n "$csrf" ] || { echo "нет CSRF-токена панели"; return 1; }
  curl -sS --max-time 15 -X "$method" -b "$JAR" -c "$JAR" -H "X-CSRF-Token: $csrf" "$@" "$PANEL$path"
}

login_panel() {
  local u=$1 p=$2 csrf resp
  : > "$JAR"
  csrf=$(csrf_get)
  [ -n "$csrf" ] || return 1
  resp=$(curl -sS --max-time 15 -b "$JAR" -c "$JAR" -H "X-CSRF-Token: $csrf" \
    --data-urlencode "username=$u" --data-urlencode "password=$p" "$PANEL/login")
  echo "$resp" | jq -e '.success == true' >/dev/null
}

PANEL_USER=""
PANEL_PASS=""
if [ -f "$CRED_FILE" ]; then
  PANEL_USER=$(sed -n 's/^username=//p' "$CRED_FILE" | head -1)
  PANEL_PASS=$(sed -n 's/^password=//p' "$CRED_FILE" | head -1)
fi
if [ -z "$PANEL_USER" ] || [ -z "$PANEL_PASS" ]; then
  PANEL_USER="${PANEL_USER:-admin}"
  PANEL_PASS=$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-24)
  mkdir -p "$SECRETS_DIR" && chmod 700 "$SECRETS_DIR"
  TMP_CRED=$(mktemp "$SECRETS_DIR/.panel-admin.XXXXXX")
  printf 'username=%s\npassword=%s\n' "$PANEL_USER" "$PANEL_PASS" > "$TMP_CRED"
  chmod 600 "$TMP_CRED"
  echo "учётка панели не найдена — задаю новую через CLI"
  docker exec "$CONTAINER" /app/x-ui setting -username "$PANEL_USER" -password "$PANEL_PASS" >/dev/null
  mv "$TMP_CRED" "$CRED_FILE"
  TMP_CRED=""
  CHANGED=1
fi

if ! login_panel "$PANEL_USER" "$PANEL_PASS"; then
  echo "вход не удался — перезапускаю x-ui и пробую снова"
  docker restart "$CONTAINER" >/dev/null
  for _ in $(seq 1 30); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$PANEL/" || true)
    [ "$code" = "200" ] && break
    sleep 1
  done
  login_panel "$PANEL_USER" "$PANEL_PASS"
fi

LIST=$(api GET /panel/api/inbounds/list)
echo "$LIST" | jq -e '.success == true' >/dev/null
EXISTING=$(echo "$LIST" | jq -r --argjson port "$PORT" '.obj[]? | select(.port == $port) | .id' | head -1)
if [ -n "$EXISTING" ]; then
  COUNT=$(echo "$LIST" | jq -r --argjson port "$PORT" '.obj[]? | select(.port == $port) | (.settings | if type == "string" then fromjson else . end | .clients | length)' | head -1)
  echo "ok: inbound на $PORT уже есть (id $EXISTING), клиентов: ${COUNT:-?}"
  echo "учётка панели: $CRED_FILE (root, 600)"
  exit 0
fi

KEYS=$(api GET /panel/api/server/getNewX25519Cert)
echo "$KEYS" | jq -e '.success == true' >/dev/null
PRIV=$(echo "$KEYS" | jq -r '.obj.privateKey // empty')
PUB=$(echo "$KEYS" | jq -r '.obj.publicKey // empty')
[ -n "$PRIV" ] && [ -n "$PUB" ]
SHORT=$(openssl rand -hex 4)

CLIENTS_JSON='[]'
COUNT=0
for name in $CLIENTS; do
  id=$(cat /proc/sys/kernel/random/uuid)
  CLIENTS_JSON=$(jq -c --arg id "$id" --arg email "$name" \
    '. + [{id:$id,email:$email,flow:"xtls-rprx-vision",enable:true}]' <<< "$CLIENTS_JSON")
  COUNT=$((COUNT + 1))
done

SETTINGS=$(jq -nc --argjson clients "$CLIENTS_JSON" '{clients:$clients,decryption:"none",fallbacks:[]}')
STREAM=$(jq -nc --arg target "$TARGET" --arg sni "$SERVER_NAME" --arg priv "$PRIV" --arg short "$SHORT" \
  '{network:"tcp",security:"reality",externalProxy:[],realitySettings:{show:false,xver:0,target:$target,serverNames:[$sni],privateKey:$priv,minClientVer:"",maxClientVer:"",maxTimediff:0,shortIds:[$short]},tcpSettings:{acceptProxyProtocol:false,header:{type:"none"}}}')
SNIFFING='{"enabled":false}'

RESP=$(api POST /panel/api/inbounds/add \
  --data-urlencode "remark=$REMARK" \
  --data-urlencode "enable=true" \
  --data-urlencode "port=$PORT" \
  --data-urlencode "protocol=vless" \
  --data-urlencode "settings=$SETTINGS" \
  --data-urlencode "streamSettings=$STREAM" \
  --data-urlencode "sniffing=$SNIFFING")
if ! echo "$RESP" | jq -e '.success == true' >/dev/null; then
  echo "добавление inbound не удалось: $(echo "$RESP" | jq -r '.msg // "без сообщения"')"
  exit 1
fi
CHANGED=1

LIST2=$(api GET /panel/api/inbounds/list)
IB_ID=$(echo "$LIST2" | jq -r --argjson port "$PORT" '.obj[]? | select(.port == $port) | .id' | head -1)
[ -n "$IB_ID" ]
GOT_CLIENTS=$(echo "$LIST2" | jq -r --argjson port "$PORT" '.obj[]? | select(.port == $port) | (.settings | if type == "string" then fromjson else . end | .clients | length)' | head -1)
[ "${GOT_CLIENTS:-0}" -ge "$COUNT" ]

ok=0
for _ in $(seq 1 15); do
  if docker exec "$CONTAINER" sh -c 'ps 2>/dev/null | grep -q "[x]ray-linux-amd64"' 2>/dev/null; then ok=1; break; fi
  sleep 1
done
[ "$ok" -eq 1 ]

echo "ok: inbound $REMARK на $PORT/TCP создан (id $IB_ID); клиентов: $COUNT ($CLIENTS)"
echo "target/SNI: $TARGET / $SERVER_NAME"
echo "учётка панели: $CRED_FILE (root, 600) — не печатать; ссылки/QR — в панели"
echo "бэкап/откат: $BACKUP/rollback.sh"
