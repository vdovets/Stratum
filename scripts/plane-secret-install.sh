#!/usr/bin/env bash
# Установка секрета Plane для агента и MCP: /opt/stacks/dsh/secrets/plane.env (600).
#
# Использование:
#   bash scripts/ask-secret.sh plane-pat --pattern '^plane_api_[a-f0-9]{32}$'
#   bash scripts/plane-secret-install.sh
#
# Зачем файл, а не переменная стека: MCP-сервер читает его сам
# (`sh -c '. /run/secrets/plane.env; exec … plane-mcp-server stdio'`), а скрипты —
# через scripts/lib/plane-api.mjs. Ротация PAT — повторный запуск этих двух команд,
# без правки compose и без перезапуска DSH.
#
# Значение не печатается: только длина и результат проверки API.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
SECRET_FILE="${SECRET_FILE:-/tmp/dsh-secrets/plane-pat}"
BASE_URL="${PLANE_BASE_URL:-https://plane.offlinenet.io}"
SLUG="${PLANE_WORKSPACE_SLUG:-stratum}"
TARGET="/opt/stacks/dsh/secrets/plane.env"

if [ ! -s "$SECRET_FILE" ]; then
  echo "нет файла секрета $SECRET_FILE — сначала: bash scripts/ask-secret.sh plane-pat --pattern '^plane_api_[a-f0-9]{32}\$'" >&2
  exit 4
fi

PAT="$(tr -d '\r\n' < "$SECRET_FILE")"
if ! printf '%s' "$PAT" | grep -Eq '^plane_api_[a-f0-9]{32}$'; then
  echo "секрет не похож на PAT Plane (ожидается plane_api_ и 32 hex); длина $(printf '%s' "$PAT" | wc -c)" >&2
  exit 5
fi

echo "== проверка PAT до записи"
# Запрос делает node, а не curl: ключ не попадает в список процессов и в историю.
CHECK="$(CODE=0 PLANE_SECRET_FILE="$SECRET_FILE" PLANE_BASE_URL="$BASE_URL" PLANE_WORKSPACE_SLUG="$SLUG" node --input-type=module -e '
import { readFileSync } from "node:fs";
const pat = readFileSync(process.env.PLANE_SECRET_FILE, "utf8").trim();
const url = `${process.env.PLANE_BASE_URL}/api/v1/workspaces/${process.env.PLANE_WORKSPACE_SLUG}/projects/`;
const res = await fetch(url, { headers: { "X-API-Key": pat }, signal: AbortSignal.timeout(20000) });
const body = await res.text();
let count = "?";
try { const j = JSON.parse(body); count = (j.results || j || []).length; } catch {}
console.log(`${res.status} ${count} ${res.ok ? "" : body.slice(0, 200)}`);
')"
CODE="${CHECK%% *}"
REST="${CHECK#* }"
if [ "$CODE" != "200" ]; then
  echo "API ответил $CODE: $REST" >&2
  echo "PAT не подходит или воркспейс не тот; файл на хосте не менялся" >&2
  exit 6
fi
echo "API 200, проектов видно: ${REST%% *}"

echo "== запись $TARGET на $HOST"
ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
  "sudo sh -c 'umask 077; cat > \"$TARGET\"' " <<EOF
PLANE_BASE_URL=$BASE_URL
PLANE_WORKSPACE_SLUG=$SLUG
PLANE_API_KEY=$PAT
EOF

ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
  "sudo chmod 600 '$TARGET'; sudo stat -c '%a %s %n' '$TARGET'"

rm -f /tmp/plane-pat-check.json
echo "готово: MCP и скрипты читают PAT из /run/secrets/plane.env внутри dsh"
echo "проверка скрипта: node scripts/plane-task.mjs projects"
