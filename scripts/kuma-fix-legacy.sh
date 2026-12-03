#!/usr/bin/env bash
# «Сиротские» мониторы Uptime Kuma: user_id IS NULL.
#
# Kuma до мультипользовательской версии создавала мониторы без владельца.
# Такие мониторы продолжают проверять и слать алерты, но в админском UI их не видно
# (monitorList фильтруется по user_id), поэтому их нельзя открыть, поправить или удалить.
# Присвоение владельца — ровно то, что делает миграция Kuma при обновлении:
# все существующие мониторы переходят первому пользователю.
#
# Использование:
#   scripts/kuma-fix-legacy.sh            # только показать сирот, ничего не менять
#   scripts/kuma-fix-legacy.sh --apply    # бэкап базы + UPDATE user_id
#
# Бэкап: VACUUM INTO /app/data/kuma.db.bak-<штамп> внутри контейнера kuma.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
APPLY=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

echo "== мониторы Kuma без владельца"
ssh_run "sudo docker exec -i kuma node -" <<'JS'
const s = require('/app/node_modules/@louislam/sqlite3');
const db = new s.Database('/app/data/kuma.db', { readonly: true });
db.all('select id,name,url,type,active from monitor where user_id is null order by id', (e, r) => {
  if (e) { console.error(e.message); process.exit(1); }
  for (const m of r) console.log(`${m.id}\t${m.name}\t${m.active ? 'on' : 'off'}\t${m.url || m.type}`);
  console.log(`сирот: ${r.length}`);
  db.close();
});
JS

if [ "$APPLY" = 0 ]; then
  echo "== план (ничего не изменено)"
  echo "   бэкап /app/data/kuma.db.bak-<штамп> (VACUUM INTO)"
  echo "   UPDATE monitor SET user_id=<первый пользователь> WHERE user_id IS NULL"
  echo "   запуск: scripts/kuma-fix-legacy.sh --apply"
  exit 0
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
echo "== бэкап и присвоение владельца (штамп $STAMP)"
ssh_run "sudo docker exec -i -e STAMP='$STAMP' kuma node -" <<'JS'
const s = require('/app/node_modules/@louislam/sqlite3');
const stamp = process.env.STAMP;
const db = new s.Database('/app/data/kuma.db');
const backup = `/app/data/kuma.db.bak-${stamp}`;
db.all('select id from user order by id limit 1', (e, users) => {
  if (e || !users.length) { console.error('нет пользователя Kuma'); process.exit(1); }
  const uid = users[0].id;
  db.run(`VACUUM INTO '${backup}'`, (err) => {
    if (err) { console.error('бэкап:', err.message); process.exit(1); }
    console.log(`бэкап: ${backup}`);
    db.run('UPDATE monitor SET user_id = ? WHERE user_id IS NULL', [uid], function (err2) {
      if (err2) { console.error('update:', err2.message); process.exit(1); }
      console.log(`присвоено мониторов: ${this.changes} (user_id=${uid})`);
      db.close();
    });
  });
});
JS

echo "== теперь видно в UI:"
ssh_run "sudo docker exec -i kuma node -" <<'JS'
const s = require('/app/node_modules/@louislam/sqlite3');
const db = new s.Database('/app/data/kuma.db', { readonly: true });
db.all('select count(*) c, sum(user_id is null) orphans from monitor', (e, r) => {
  console.log(`мониторов: ${r[0].c}, сирот: ${r[0].orphans}`);
  db.close();
});
JS
