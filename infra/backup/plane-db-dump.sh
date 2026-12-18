#!/bin/sh
# Ежедневный логический дамп Plane Postgres (pg_dump -Fc) с проверкой архива.
# Живёт на хосте stratum; дампы кладутся в /opt/stacks/plane/backups и попадают
# в ночной restic-снимок (BACKUP_PATHS включает /opt/stacks). 0 ИИ.
set -eu

CONTAINER=${PLANE_DB_CONTAINER:-plane-plane-db-1}
DIR=${PLANE_DB_DUMP_DIR:-/opt/stacks/plane/backups}
KEEP=${PLANE_DB_DUMP_KEEP:-7}
MIN_BYTES=${PLANE_DB_DUMP_MIN_BYTES:-1048576}
STATE_DIR=${PLANE_DB_DUMP_STATE_DIR:-/var/lib/stratum}

mkdir -p "$DIR" "$STATE_DIR"

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT="$DIR/plane-$STAMP.dump"
TMP="$OUT.tmp"

fail() {
  echo "plane-db-dump: $*" >&2
  rm -f "$TMP" 2>/dev/null || true
  exit 1
}

# Имя контейнера, база и креды — из его собственного окружения; значения не печатаем.
docker exec "$CONTAINER" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$TMP" \
  || fail "pg_dump не прошёл"

size=$(wc -c < "$TMP" | tr -d ' ')
[ "$size" -ge "$MIN_BYTES" ] || fail "дамп слишком мал: $size Б (порог $MIN_BYTES)"

# Проверка, что архив читается (список объектов), до того как считать дамп успешным.
docker exec -i "$CONTAINER" pg_restore -l < "$TMP" > /dev/null \
  || fail "pg_restore -l не читает дамп"

chmod 600 "$TMP"
mv "$TMP" "$OUT"

# Ретенция: последние KEEP дампов.
ls -1t "$DIR"/plane-*.dump 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f

printf '{"at":"%s","file":"%s","bytes":%s,"result":"ok"}\n' \
  "$STAMP" "$OUT" "$size" > "$STATE_DIR/plane-db-dump.json"
echo "plane-db-dump: ok $OUT bytes=$size keep=$KEEP"
