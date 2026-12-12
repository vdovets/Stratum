#!/usr/bin/env bash
# Деплой приёмника вебхуков Plane: infra/plane/hook → /opt/stacks/plane-hook/app.
#
# Использование:
#   bash scripts/deploy-plane-hook.sh                 # тесты → файлы → health (без стека)
#   bash scripts/deploy-plane-hook.sh --stack         # ещё и поднять/обновить стек в Portainer
#   bash scripts/deploy-plane-hook.sh --secret        # вписать секрет вебхука из /tmp/dsh-secrets/plane-webhook
#
# Стек по умолчанию НЕ трогается: запуск контейнера на сервере требует «да» владельца.
# Файлы и тесты — безопасная часть, её можно делать всегда.
#
# Нужен SSH-ключ агента (ops/ssh/id_ed25519_stratum) и токен Portainer в /run/secrets.
# Откат: /opt/stacks/plane-hook/app.bak-<штамп> → app, затем Portainer → Restart.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
SRC="$ROOT/infra/plane/hook"
DST="/opt/stacks/plane-hook/app"
STAGE="/opt/stacks/plane-hook/app.new"
SECRETS="/opt/stacks/plane-hook/secrets"
STAMP="$(date +%Y%m%d-%H%M%S)"
SECRET_FILE="${SECRET_FILE:-/tmp/dsh-secrets/plane-webhook}"
KUMA_TOKEN_FILE="${KUMA_TOKEN_FILE:-/tmp/dsh-secrets/plane-kuma-token}"
STACK=0
WITH_SECRET=0
ALLOW_DIRTY=0
for arg in "$@"; do
  case "$arg" in
    --stack) STACK=1 ;;
    --no-stack) STACK=0 ;;   # оставлено для совместимости: это поведение по умолчанию
    --secret) WITH_SECRET=1 ;;
    --allow-dirty) ALLOW_DIRTY=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

echo "== проверка дерева"
if [ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ] && [ "$ALLOW_DIRTY" = 0 ]; then
  echo "Деплой остановлен: в дереве есть незакоммиченные изменения (--allow-dirty, если осознанно)." >&2
  git -C "$ROOT" status --porcelain >&2
  exit 3
fi

echo "== тесты приёмника"
node --test "$SRC"/test/*.test.mjs >/dev/null

echo "== сборка $SRC → $HOST:$STAGE"
ssh_run "sudo rm -rf '$STAGE' && sudo mkdir -p '$STAGE' && sudo chown \$(id -u):\$(id -g) '$STAGE'"
tar -C "$SRC" -cz hook.js notify.json | ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" \
  -o BatchMode=yes "$HOST" "tar -C '$STAGE' -xz"

echo "== каталог секретов"
ssh_run "sudo mkdir -p '$SECRETS' && sudo chmod 700 '$SECRETS'"
if [ "$WITH_SECRET" = 1 ]; then
  if [ ! -s "$SECRET_FILE" ]; then
    echo "нет файла секрета $SECRET_FILE — сначала: bash scripts/ask-secret.sh plane-webhook" >&2
    exit 4
  fi
  # Значение не печатается: передаём потоком и сразу закрываем права.
  # Значение не печатается: передаём потоком и сразу закрываем права.
  # KUMA_TOKEN — отдельный файл: без него /kuma отвечает 503, но вебхук Plane продолжает работать.
  if [ -s "$KUMA_TOKEN_FILE" ]; then
    ssh_run "sudo sh -c 'umask 077; cat > \"$SECRETS/hook.env\"'" < <(printf 'WEBHOOK_SECRET=%s\nKUMA_TOKEN=%s\n' "$(tr -d '\r\n' < "$SECRET_FILE")" "$(tr -d '\r\n' < "$KUMA_TOKEN_FILE")")
    echo "секреты вебхука и Kuma записаны в $SECRETS/hook.env (600)"
  else
    ssh_run "sudo sh -c 'umask 077; cat > \"$SECRETS/hook.env\"'" < <(printf 'WEBHOOK_SECRET=%s\n' "$(tr -d '\r\n' < "$SECRET_FILE")")
    echo "секрет вебхука записан в $SECRETS/hook.env (600); KUMA_TOKEN не задан — /kuma вернёт 503"
  fi
fi

echo "== подмена каталога"
ssh_run "sudo rm -rf '$DST.bak-$STAMP'; if [ -d '$DST' ]; then sudo mv '$DST' '$DST.bak-$STAMP'; fi; sudo mv '$STAGE' '$DST'"

# Каталог app примонтирован в контейнер: после подмены он держит старый inode,
# и новый код не виден. Перезапуск обязателен, иначе «выложили» — а работает старое
# (инцидент 13.12: подпись вебхука не сходилась, потому что крутился старый код).
echo "== перезапуск контейнера приёмника"
node "$ROOT/scripts/portainer-stack.mjs" restart plane-hook || echo "перезапуск не выполнен — сделайте Restart в Portainer"

if [ "$STACK" = 1 ]; then
  # Стек поднимается только по явному --stack: запуск контейнера на сервере
  # требует «да» владельца (`AGENTS.md` — «Границы и подтверждения»).
  node "$ROOT/scripts/portainer-stack.mjs" deploy plane-hook "$SRC/docker-compose.yml"
fi

echo "== smoke: /health из контейнера Plane"
sleep 4
node "$ROOT/scripts/ct-exec.mjs" plane-api-1 6000 <<'SH' || true
wget -qO- http://plane-hook:8080/health || echo "health недоступен"
SH

echo "готово: откат — '$DST.bak-$STAMP'"
