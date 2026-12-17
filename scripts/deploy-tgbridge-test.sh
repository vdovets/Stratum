#!/usr/bin/env bash
# Тестовый стек tgbridge-test: каталоги, код, секреты и стек в Portainer.
#
# Использование:
#   scripts/deploy-tgbridge-test.sh                          # проверки и план, ничего не менять
#   scripts/deploy-tgbridge-test.sh --apply                  # применить: каталоги, код, секреты, стек
#   scripts/deploy-tgbridge-test.sh --apply --prepare-only   # только файлы, без стека в Portainer
#   scripts/deploy-tgbridge-test.sh --apply --no-app         # не перекладывать код (только секреты/стек)
#   scripts/deploy-tgbridge-test.sh --apply --skip-health    # без проверки /health после старта
#
# Почему скрипт, а не клики: стек создаётся и обновляется в Portainer (владелец видит его
# в UI и может открыть), но операция должна быть повторяемой и записанной в docs/.
#
# Прод-стек не пересекается: другой каталог (/opt/stacks/tgbridge-test), другой контейнер,
# другой токен бота и другой чат. Секреты читаются из /workspace/secrets/testbot.env
# и в вывод не попадают.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
TEST_ENV="${TEST_ENV:-$MAIN_ROOT/secrets/testbot.env}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
SRC="$ROOT/projects/tgbridge"
COMPOSE="$ROOT/infra/tgbridge-test/docker-compose.yml"
STACK="tgbridge-test"
DST="/opt/stacks/$STACK"
STAMP="$(date +%Y%m%d-%H%M%S)"
ALLOWED_USERS_DEFAULT="60148637"
APPLY=0
PREPARE_ONLY=0
NO_APP=0
SKIP_HEALTH=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --prepare-only) PREPARE_ONLY=1 ;;
    --no-app) NO_APP=1 ;;
    --skip-health) SKIP_HEALTH=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

[ -f "$TEST_ENV" ] || { echo "нет $TEST_ENV" >&2; exit 1; }
[ -f "$KEY" ] || { echo "нет SSH-ключа агента: $KEY" >&2; exit 1; }
[ -f "$COMPOSE" ] || { echo "нет $COMPOSE" >&2; exit 1; }

# Значение ключа без конвейеров: grep|head под pipefail иногда падает на SIGPIPE.
env_get() {
  local v="" line
  while IFS= read -r line; do
    case "$line" in
      "$1="*) v="${line#*=}" ;;
    esac
  done < "$TEST_ENV"
  printf '%s' "$v" | tr -d '\r'
}
TOKEN="$(env_get TELEGRAM_BOT_TOKEN)"
CHAT_ID="$(env_get TEST_CHAT_ID)"
ALLOWED_USERS="$(env_get ALLOWED_USERS)"
[ -n "$ALLOWED_USERS" ] || ALLOWED_USERS="$ALLOWED_USERS_DEFAULT"
OPS_URL="$(env_get OPS_URL)"
OPS_TOKEN="$(env_get OPS_TOKEN)"
OPS_URL_LINE=""
OPS_TOKEN_LINE=""
if [ -n "$OPS_URL" ] && [ -n "$OPS_TOKEN" ]; then
  OPS_URL_LINE="OPS_URL=$OPS_URL"
  OPS_TOKEN_LINE="OPS_TOKEN=$OPS_TOKEN"
fi

if [ -z "$TOKEN" ]; then echo "в testbot.env пустой TELEGRAM_BOT_TOKEN" >&2; exit 1; fi
if [ -z "$CHAT_ID" ]; then echo "в testbot.env пустой TEST_CHAT_ID (нужен chat.id тестовой группы)" >&2; exit 1; fi
case "$CHAT_ID" in
  -*) ;;
  *) echo "TEST_CHAT_ID должен быть id группы (начинается с -): $CHAT_ID" >&2; exit 1 ;;
esac

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}
ssh_script() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" 'bash -s'
}

# Проверка Telegram: бот состоит в чате, чат — форум, у бота есть право на темы.
# Токен не печатается; вывод — только факты о чате.
echo "== Telegram: бот и тестовый чат"
TG_CHECK="$(TOKEN="$TOKEN" CHAT_ID="$CHAT_ID" node -e '
const { TOKEN, CHAT_ID } = process.env;
const api = (m, q = "") => fetch(`https://api.telegram.org/bot${TOKEN}/${m}${q}`).then((r) => r.json());
(async () => {
  const me = await api("getMe");
  if (!me.ok) throw new Error("getMe: " + me.description);
  const chat = await api("getChat", `?chat_id=${CHAT_ID}`);
  if (!chat.ok) throw new Error("getChat: " + chat.description);
  const member = await api("getChatMember", `?chat_id=${CHAT_ID}&user_id=${me.result.id}`);
  if (!member.ok) throw new Error("getChatMember: " + member.description);
  const m = member.result;
  const isForum = Boolean(chat.result.is_forum);
  const canTopics = Boolean(m.can_manage_topics);
  console.log(JSON.stringify({ bot: me.result.username, chat: chat.result.title, type: chat.result.type,
    is_forum: isForum, member_status: m.status, can_manage_topics: canTopics }));
  if (m.status !== "administrator" || !canTopics) {
    console.error("бот должен быть админом с правом Manage topics");
    process.exit(1);
  }
})().catch((e) => { console.error("telegram:", e.message); process.exit(1); });
')"
echo "   $TG_CHECK"

if [ "$APPLY" = 0 ]; then
  cat <<EOF
== план (ничего не изменено)
   1. каталоги: $DST/{app,secrets,data}
   2. код: $SRC → $DST/app (bridge.js, src/, package.json), бэкап app.bak-$STAMP
   3. секреты: $DST/secrets/bridge.env (600): TELEGRAM_BOT_TOKEN, ALLOWED_CHATS=$CHAT_ID,
      ALLOWED_USERS=$ALLOWED_USERS, MINIAPP_URL; OPS_URL/OPS_TOKEN — если заданы в testbot.env
   4. стек $STACK в Portainer (создать или обновить) из infra/tgbridge-test/docker-compose.yml
   5. проверки: логи контейнера, GET /health внутри контейнера
   Запуск: scripts/deploy-tgbridge-test.sh --apply
EOF
  exit 0
fi

echo "== каталоги $DST"
ssh_run "sudo install -d -m 755 '$DST' '$DST/app' '$DST/data' && sudo install -d -m 700 '$DST/secrets' && ls -ld '$DST' '$DST/app' '$DST/secrets' '$DST/data'"

if [ "$NO_APP" = 0 ]; then
  echo "== код: $SRC → $HOST:$DST/app"
  ssh_run "sudo rm -rf '$DST/app.new' && sudo install -d -m 755 '$DST/app.new'"
  tar -C "$SRC" -cz bridge.js src package.json \
    | ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
        "sudo tar -xzf - -C '$DST/app.new'"
  ssh_run "if [ -d '$DST/app' ] && [ -f '$DST/app/bridge.js' ]; then \
      sudo rm -rf '$DST/app.bak-$STAMP' && sudo cp -a '$DST/app' '$DST/app.bak-$STAMP'; fi; \
    sudo rm -rf '$DST/app' && sudo mv '$DST/app.new' '$DST/app' && sudo chmod -R a+rX '$DST/app' && \
    ls -dt '$DST'/app.bak-* 2>/dev/null | tail -n +4 | xargs -r sudo rm -rf; \
    echo '   js-файлов:' \$(find '$DST/app/src' -name '*.js' | wc -l)"
else
  echo "== код не трогаем (--no-app)"
fi

echo "== секреты: $DST/secrets/bridge.env (600)"
ssh_script <<EOF
set -e
sudo install -d -m 700 '$DST/secrets'
sudo install -d -m 755 '$DST/data'
if sudo test -f '$DST/secrets/bridge.env'; then sudo cp -a '$DST/secrets/bridge.env' '$DST/secrets/bridge.env.bak-$STAMP'; fi
umask 077
sudo tee '$DST/secrets/bridge.env' >/dev/null <<'BRIDGE'
TELEGRAM_BOT_TOKEN=$TOKEN
ALLOWED_CHATS=$CHAT_ID
ALLOWED_USERS=$ALLOWED_USERS
MINIAPP_URL=https://agents.offlinenet.io/
$OPS_URL_LINE
$OPS_TOKEN_LINE
BRIDGE
sudo chmod 600 '$DST/secrets/bridge.env'
sudo chmod 700 '$DST/secrets'
sudo chmod 755 '$DST/data'
echo "   bridge.env: \$(sudo stat -c '%a %U:%G' '$DST/secrets/bridge.env'), ключей: \$(sudo grep -c '=' '$DST/secrets/bridge.env')"
EOF

if [ "$PREPARE_ONLY" = 1 ]; then
  echo "== --prepare-only: стек в Portainer не создаём"
  exit 0
fi

echo "== стек $STACK в Portainer"
node "$ROOT/scripts/portainer-stack.mjs" deploy "$STACK" "$COMPOSE"
if [ "$NO_APP" = 0 ]; then
  echo "== restart $STACK для загрузки нового кода"
  ssh_run "sudo docker restart '$STACK' >/dev/null"
fi

echo "== ожидание контейнера и логов"
found=0
for i in $(seq 1 20); do
  sleep 3
  LOGS="$(node "$ROOT/scripts/portainer-stack.mjs" logs "$STACK" 30 2>/dev/null || true)"
  case "$LOGS" in *"tgbridge: started"*) found=1; break ;; esac
done
printf '%s\n' "$LOGS" | tail -20
if [ "$found" = 0 ]; then
  echo "ВНИМАНИЕ: в логах нет 'tgbridge: started' — смотри Portainer → Stacks → $STACK и Dozzle" >&2
  exit 1
fi
case "$LOGS" in *"TELEGRAM_BOT_TOKEN is required"*)
  echo "ОШИБКА: контейнер не увидел токен — проверь $DST/secrets/bridge.env" >&2
  exit 1
  ;;
esac

if [ "$SKIP_HEALTH" = 0 ]; then
  echo "== /health внутри контейнера"
  ok=0
  for i in $(seq 1 10); do
    if HEALTH="$(ssh_run "sudo docker exec '$STACK' node -e \"fetch('http://127.0.0.1:8098/health').then(r=>r.text()).then(t=>console.log(t)).catch(e=>{console.error(e.message);process.exit(1)})\"" 2>/dev/null)"; then
      echo "   $HEALTH"; ok=1; break
    fi
    sleep 3
  done
  if [ "$ok" = 0 ]; then echo "ВНИМАНИЕ: /health не ответил — смотри Dozzle → $STACK" >&2; exit 1; fi
  EXPECT_VER="$(node -e "console.log(require('$SRC/package.json').version)")"
  case "$HEALTH" in *"\"version\":\"$EXPECT_VER\""*) ;; *) echo "ОШИБКА: Версия /health не совпала с исходником ($EXPECT_VER)" >&2; exit 1 ;; esac
fi

echo "== готово: стек $STACK в Portainer, контейнер $STACK; прод-стек tgbridge не тронут"
