#!/usr/bin/env bash
# Защищённый деплой стека x-ui на stratum:
#   бэкап (Portainer compose + env-имена, состояние хоста, данные) ->
#   проверка compose на хосте -> Portainer deploy -> проверка; при сбое — откат.
#
# Запуск только из контейнера dsh в /workspace после мержа и «да» владельца:
#   bash infra/x-ui/deploy.sh
# Секреты не печатает: env-значения не выводятся, только имена.
set -Eeuo pipefail

ROOT=$(git rev-parse --show-toplevel)
[[ "$ROOT" == "/workspace" ]] || { echo "deploy запускать из /workspace (main после мержа)" >&2; exit 2; }
cd "$ROOT"

STACK=x-ui
COMPOSE_REL=infra/x-ui/docker-compose.yml
COMPOSE="$ROOT/$COMPOSE_REL"
HOST_COMPOSE="/srv/stratum/volume/$COMPOSE_REL"
SSH_KEY="${SSH_KEY:-$ROOT/ops/ssh/id_ed25519_stratum}"
SSH_TARGET="${SSH_TARGET:-agent@82.23.177.216}"
SSH_PORT="${SSH_PORT:-2222}"
[[ -f "$SSH_KEY" ]] || { echo "нет ключа ssh: $SSH_KEY" >&2; exit 2; }
[[ -f "$COMPOSE" ]] || { echo "нет compose: $COMPOSE" >&2; exit 2; }
ssh_host() {
  ssh -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new \
    -o UserKnownHostsFile=/tmp/known_hosts_xui -i "$SSH_KEY" -p "$SSH_PORT" "$SSH_TARGET" "$@"
}

STAMP=$(date +%Y%m%d-%H%M%S)
BK="$ROOT/inbox/backups/${STAMP}-x-ui"
mkdir -p "$BK" && chmod 700 "$BK"

# 1. Бэкап: прежний compose и env-имена (если стек уже есть), состояние хоста, данные.
if node scripts/portainer-stack.mjs status "$STACK" >/dev/null 2>&1; then
  node scripts/portainer-stack.mjs export "$STACK" "$BK/previous-stack"
fi
node scripts/portainer-stack.mjs status "$STACK" > "$BK/stack-before.txt" 2>&1 || true
ssh_host 'sudo -n ufw status numbered; sudo -n ss -ltn; sudo -n docker ps --format "{{.Names}}"' \
  > "$BK/host-before.txt" 2>&1 || true
if ssh_host 'test -d /opt/stacks/x-ui'; then
  ssh_host "sudo -n tar -C /opt/stacks -czf /srv/stratum/volume/inbox/backups/${STAMP}-x-ui/x-ui-data.tgz x-ui"
fi
find "$BK" -maxdepth 1 -type f -exec chmod 600 {} + 2>/dev/null || true

cat > "$BK/rollback.sh" <<EOF
#!/usr/bin/env bash
# Откат деплоя x-ui от $STAMP (запускать из /workspace).
set -euo pipefail
cd /workspace
if [[ -f "$BK/previous-stack/compose.yml" ]]; then
  node scripts/portainer-stack.mjs deploy x-ui "$BK/previous-stack/compose.yml"
else
  if node scripts/portainer-stack.mjs status x-ui >/dev/null 2>&1; then
    node scripts/portainer-stack.mjs delete x-ui --backup "$BK/delete-backup"
  fi
fi
echo "rollback x-ui: готово (бэкап $BK)"
EOF
chmod 700 "$BK/rollback.sh"

DEPLOYED=0
rollback() {
  trap - ERR
  set +e
  echo "ошибка deploy x-ui — откат" >&2
  if [[ $DEPLOYED -eq 1 ]]; then
    bash "$BK/rollback.sh" || echo "откат не удался — разобрать вручную, бэкап $BK" >&2
  fi
}
trap 'rollback; exit 1' ERR

# 2. Валидация YAML на хосте (правило подписанных стеков): без неё не начинаем.
ssh_host "sudo -n docker compose -f '$HOST_COMPOSE' config -q"

# 3. Каталог данных панели.
ssh_host 'sudo -n install -d -m 700 /opt/stacks/x-ui/db'

# 4. Деплой через Portainer (создать новый стек или обновить существующий).
DEPLOYED=1
node scripts/portainer-stack.mjs deploy "$STACK" "$COMPOSE"

# 5. Проверки после деплоя: контейнер Up, панель только loopback, 8443 опубликован,
#    NPM/сайты живы (443 не сменил хозяина).
# Свежий образ может скачиваться и стартовать дольше 2 с — ждём до 90 с.
up_ok=0
for _ in $(seq 1 45); do
  if ssh_host 'sudo -n docker ps --format "{{.Names}}|{{.Status}}" | grep -q "^x-ui|Up"'; then up_ok=1; break; fi
  sleep 2
done
[[ $up_ok -eq 1 ]]
ports_ok=0
for _ in $(seq 1 45); do
  if ssh_host 'sudo -n ss -ltn | grep -q "127.0.0.1:2053"' && ssh_host 'sudo -n ss -ltn | grep -q ":8443 "'; then ports_ok=1; break; fi
  sleep 2
done
[[ $ports_ok -eq 1 ]]
node scripts/portainer-stack.mjs status "$STACK" >/dev/null
code_npm=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 https://nginx.offlinenet.io || true)
code_core=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 https://core.offlinenet.io || true)
[[ -n "$code_npm" && "$code_npm" != "000" ]]
[[ -n "$code_core" && "$code_core" != "000" ]]
panel_ok=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  panel_code=$(ssh_host "curl -sS -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:2053/" || true)
  if [[ -n "$panel_code" && "$panel_code" != "000" ]]; then panel_ok=1; break; fi
  sleep 2
done
[[ $panel_ok -eq 1 ]]

trap - ERR
echo "ok: стек x-ui развёрнут; панель 127.0.0.1:2053, Xray 8443/TCP; NPM/сайты живы"
echo "бэкап: $BK"
echo "откат: bash $BK/rollback.sh"
echo "первый вход: docker logs x-ui (логин/пароль печатаются один раз) — сменить пароль сразу"
