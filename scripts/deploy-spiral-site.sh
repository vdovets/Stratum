#!/usr/bin/env bash
# Деплой публичной витрины Spiral Stratum: origin/main → /opt/stacks/spiral-site/html.
#
# Использование:  scripts/deploy-spiral-site.sh
# Нужны: SSH-ключ агента (ops/ssh/id_ed25519_stratum), токен Portainer (/run/secrets),
# контейнер `npm` на хосте. Повторный запуск идемпотентен: статика заменяется целиком,
# стек обновляется, proxy-host ищется по домену, сертификат выпускается один раз.
#
# Сборка — только из коммита: `git archive origin/main` в /tmp/build-XXXX, страницы
# истории генерируются там же. Рабочее дерево не читается, поэтому грязное дерево
# (чужая сессия) не попадает на сайт. Перед заменой — бэкап каталога; после —
# запись в /opt/stacks/journal/deploys.jsonl.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
DST="/opt/stacks/spiral-site/html"
STAMP="$(date +%Y%m%d-%H%M%S)"
DOMAIN="spiral.stratum.is"
VERSION="$(cat "$ROOT/infra/spiral-site/VERSION" 2>/dev/null || echo '?')"

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}
scp_file() {
  scp -P "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$1" "$HOST:/home/agent/$(basename "$1")"
}

mapfile -t INFO < <(bash "$ROOT/scripts/build-from-main.sh" "$ROOT")
BUILD="${INFO[0]}"
COMMIT="${INFO[1]}"
SHORT="$(git -C "$ROOT" rev-parse --short "$COMMIT")"
SRC="$BUILD/infra/spiral-site/html"
BACKUP="$DST.bak-$STAMP"
FILES=0
RESULT=ok

cleanup() {
  rm -rf "$BUILD"
  rm -f "/tmp/spiral-site-$STAMP.tgz"
}
journal() {
  bash "$ROOT/scripts/deploy-journal.sh" spiral-site "$SHORT" "$VERSION" "$FILES" \
    "$BACKUP" "$1" 2>/dev/null || echo "ВНИМАНИЕ: журнал выкладки не записан" >&2
}
on_exit() {
  local rc=$?
  cleanup
  if [ "$RESULT" != ok ] || [ "$rc" -ne 0 ]; then
    journal failed
    echo "Деплой сайта остановлен (код $rc). Бэкап: $BACKUP" >&2
  fi
}
trap on_exit EXIT

echo "== сборка из origin/main $SHORT"
node "$BUILD/scripts/release-history.mjs" --out "$SRC"

# Версия и коммит — внутрь страницы: владелец должен видеть, что именно выложено,
# а не догадываться по дате. Токены __version__ / __commit__ / __built__ в index.html.
BUILT="$(date -u +%Y-%m-%dT%H:%MZ)"
for f in "$SRC/index.html" "$SRC/en/index.html"; do
  [ -f "$f" ] || continue
  sed -i "s|__version__|$VERSION|g; s|__commit__|$SHORT|g; s|__built__|$BUILT|g" "$f"
done
echo "   версия в странице: v$VERSION · $SHORT · $BUILT"  # источники — из сборки, не из рабочего дерева
FILES="$(find "$SRC" -type f | wc -l)"
PAGES="$(find "$SRC" -type f -name '*.html' | wc -l)"
echo "   $FILES файлов, из них $PAGES HTML"

echo "== статика → $HOST:$DST"
find "$SRC" -type d -exec chmod 755 {} +
find "$SRC" -type f -exec chmod 644 {} +
tar -C "$SRC" -czf "/tmp/spiral-site-$STAMP.tgz" .
scp_file "/tmp/spiral-site-$STAMP.tgz"
ssh_run "sudo mkdir -p '$DST' && sudo chown -R agent:agent '$DST'"
ssh_run "sudo rm -rf '$BACKUP' && sudo cp -a '$DST' '$BACKUP'"
# Зеркало: всё, чего нет в сборке, из каталога уходит — иначе старые страницы живут
# годами (случай mysli.html). rsync на хосте нет, поэтому prune + копирование;
# если rsync появится, ветка с --delete предпочтительнее.
if ssh_run "command -v rsync >/dev/null 2>&1"; then
  ssh_run "sudo rm -rf '$DST.new' && sudo mkdir -p '$DST.new' && \
    sudo tar -xzf '/home/agent/spiral-site-$STAMP.tgz' -C '$DST.new' && \
    sudo rsync -a --delete '$DST.new/' '$DST/' && sudo rm -rf '$DST.new'"
else
  ssh_run "sudo rm -rf '$DST.new' && sudo mkdir -p '$DST.new' && \
    sudo tar -xzf '/home/agent/spiral-site-$STAMP.tgz' -C '$DST.new' && \
    sudo find '$DST' -mindepth 1 -delete && sudo cp -a '$DST.new/.' '$DST/' && \
    sudo rm -rf '$DST.new'"
fi
ssh_run "sudo find '$DST' -type d -exec chmod 755 {} + && sudo find '$DST' -type f -exec chmod 644 {} + && \
  ls -dt '$DST'.bak-* | tail -n +4 | xargs -r sudo rm -rf && \
  echo '   файлов после выкладки:' \$(sudo find '$DST' -type f | wc -l)"

echo "== стек spiral-site"
node "$ROOT/scripts/portainer-stack.mjs" deploy spiral-site "$ROOT/infra/spiral-site/docker-compose.yml"
ssh_run "sudo docker restart spiral-site >/dev/null"

echo "== proxy-host $DOMAIN"
scp_file "$ROOT/scripts/npm-host.cjs"
OUT="$(ssh_run "sudo docker cp /home/agent/npm-host.cjs npm:/tmp/npm-host.cjs >/dev/null && sudo docker exec npm node /tmp/npm-host.cjs --domains '$DOMAIN' --forward-host spiral-site --forward-port 80")"
echo "$OUT"
HOST_ID="$(echo "$OUT" | grep -o 'id [0-9]*' | head -1 | awk '{print $2}')"
if [ -z "$HOST_ID" ]; then
  echo "не удалось определить id proxy-host" >&2
  exit 4
fi

echo "== сертификат $DOMAIN"
scp_file "$ROOT/scripts/npm-cert.mjs"
ssh_run "sudo docker cp /home/agent/npm-cert.mjs npm:/tmp/npm-cert.cjs >/dev/null && sudo docker exec npm node /tmp/npm-cert.cjs --domains '$DOMAIN' --host-id '$HOST_ID'"

echo "== проверка"
CODE=""
for path in / /en/ /history.html /en/history.html; do
  for _ in 1 2 3 4 5; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$DOMAIN$path" || true)"
    [ "$code" = "200" ] && break
    sleep 3
  done
  echo "https://$DOMAIN$path -> ${code:-?}"
  [ "$code" = "200" ] || { echo "сайт не отдаёт 200: $path" >&2; exit 5; }
done

RESULT=ok
journal ok
trap - EXIT
cleanup
echo "готово: $DOMAIN · v$VERSION · $SHORT · $FILES файлов"
