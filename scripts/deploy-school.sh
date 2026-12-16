#!/usr/bin/env bash
# Выкладка «Школы ИТ Stratum» на ai-school.offlinenet.io.
#
# Что делает: собирает сайт локально (node), кладёт html/nginx.conf на хост,
# обновляет стек school в Portainer, создаёт/находит NPM-хост с Access List
# Stratum_admin (id 1) и выпускает сертификат Let's Encrypt.
#
# Требуется явное подтверждение владельца на DNS/NPM (получено 16.12.2026).
# Откат: вернуть html из /opt/stacks/school/html.bak-<штамп> и nginx.conf из
# nginx.conf.bak-<штамп>; NPM-хост отключить в UI; стек school остановить.
#
# Использование: scripts/deploy-school.sh [--no-npm]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
DOMAIN="${DOMAIN:-ai-school.offlinenet.io}"
STACK="${STACK:-school}"
ACCESS_LIST="${ACCESS_LIST:-1}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
STAMP="$(date +%Y%m%d-%H%M%S)"
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)"
NO_NPM=0
for arg in "$@"; do
  case "$arg" in
    --no-npm) NO_NPM=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes -o ConnectTimeout=15 "$HOST" "$@"
}

BACKUP_DIR="/srv/stratum/volume/inbox/backups/$STAMP-school"
OUT="$(mktemp -d /tmp/school-out-XXXXXX)"
trap 'rm -rf "$OUT"' EXIT

echo "== сборка школы (коммит $COMMIT)"
SCHOOL_OUT="$OUT" SCHOOL_COMMIT="$COMMIT" node "$ROOT/infra/school/build.mjs"

echo "== подготовка каталога и бэкап на хосте ($BACKUP_DIR)"
ssh_run "sudo mkdir -p /opt/stacks/school '$BACKUP_DIR' && sudo chmod 700 '$BACKUP_DIR' && \
  if sudo test -d /opt/stacks/school/html; then sudo cp -a /opt/stacks/school/html '$BACKUP_DIR/html' && sudo cp -a /opt/stacks/school/html /opt/stacks/school/html.bak-$STAMP; fi && \
  if sudo test -f /opt/stacks/school/nginx.conf; then sudo cp -a /opt/stacks/school/nginx.conf '$BACKUP_DIR/nginx.conf' && sudo cp -a /opt/stacks/school/nginx.conf /opt/stacks/school/nginx.conf.bak-$STAMP; fi && \
  f=\$(sudo docker inspect school --format '{{index .Config.Labels \"com.docker.compose.project.config_files\"}}' 2>/dev/null || true); \
  case \"\$f\" in /data/*) f=\"/var/lib/docker/volumes/portainer_data/_data/\${f#/data/}\";; esac; \
  if [ -n \"\$f\" ] && sudo test -f \"\$f\"; then sudo cp -a \"\$f\" '$BACKUP_DIR/docker-compose.yml'; fi; \
  sudo docker inspect school --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | cut -d= -f1 | sort -u | sudo tee '$BACKUP_DIR/env.names' >/dev/null || true; \
  printf 'Профиль DSH не используется: стек school — статический nginx.\n' | sudo tee '$BACKUP_DIR/profile.note' >/dev/null; \
  sudo chmod 600 '$BACKUP_DIR/docker-compose.yml' '$BACKUP_DIR/nginx.conf' '$BACKUP_DIR/env.names' '$BACKUP_DIR/profile.note' 2>/dev/null || true"
ssh_run "sudo tee '$BACKUP_DIR/rollback.sh' >/dev/null" < "$ROOT/infra/school/rollback.sh"
ssh_run "sudo chmod 750 '$BACKUP_DIR/rollback.sh'"
echo "== загрузка html"
tar -C "$OUT" -czf - . | ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes -o ConnectTimeout=15 "$HOST" \
  "sudo rm -rf /opt/stacks/school/html.new && sudo mkdir -p /opt/stacks/school/html.new && \
   sudo tar -xzf - -C /opt/stacks/school/html.new && \
   sudo chown -R root:root /opt/stacks/school/html.new && sudo chmod -R a+rX /opt/stacks/school/html.new && \
   if sudo test -d /opt/stacks/school/html; then \
     sudo find /opt/stacks/school/html -mindepth 1 -maxdepth 1 -exec rm -rf -- {} + && \
     sudo cp -a /opt/stacks/school/html.new/. /opt/stacks/school/html/ && \
     sudo rm -rf /opt/stacks/school/html.new; \
   else sudo mv /opt/stacks/school/html.new /opt/stacks/school/html; fi"

echo "== загрузка nginx.conf"
ssh_run "sudo tee /opt/stacks/school/nginx.conf >/dev/null" < "$ROOT/infra/school/nginx.conf"

echo "== стек school в Portainer"
node "$ROOT/scripts/portainer-stack.mjs" deploy "$STACK" "$ROOT/infra/school/docker-compose.yml"

if [ "$NO_NPM" = 1 ]; then
  echo "== NPM пропущен (--no-npm)"
  exit 0
fi

echo "== NPM-хост $DOMAIN (Access List $ACCESS_LIST)"
ssh_run "sudo tee /tmp/npm-host.cjs >/dev/null" < "$ROOT/scripts/npm-host.cjs"
HOST_OUT="$(ssh_run "sudo docker cp /tmp/npm-host.cjs npm:/tmp/npm-host.cjs && sudo docker exec npm node /tmp/npm-host.cjs --domains '$DOMAIN' --forward-host '$STACK' --forward-port 80 --access-list '$ACCESS_LIST'")"
echo "$HOST_OUT"
HOST_ID="$(printf '%s\n' "$HOST_OUT" | sed -n 's/.*id \([0-9][0-9]*\).*/\1/p' | head -1)"
if [ -z "$HOST_ID" ]; then
  echo "не удалось понять id NPM-хоста из вывода" >&2
  exit 1
fi

echo "== сертификат Let's Encrypt и HTTPS для хоста id $HOST_ID"
ssh_run "sudo tee /tmp/npm-cert.cjs >/dev/null" < "$ROOT/scripts/npm-cert.mjs"
ssh_run "sudo docker cp /tmp/npm-cert.cjs npm:/tmp/npm-cert.cjs && sudo docker exec npm node /tmp/npm-cert.cjs --domains '$DOMAIN' --host-id '$HOST_ID'"

echo "== проверка"
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://$DOMAIN/" || true)"
echo "https://$DOMAIN/ -> HTTP $code (401/403 — закрытый доступ, это норма)"
ssh_run "ls -dt /opt/stacks/school/html.bak-* 2>/dev/null | head -3 || true"
echo "готово: $DOMAIN, бэкап html.bak-$STAMP"
