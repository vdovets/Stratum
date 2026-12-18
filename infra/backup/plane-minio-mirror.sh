#!/bin/sh
# Ежедневное зеркало объекта-хранилища Plane MinIO (uploads) на диск хоста
# через `mc mirror` внутри контейнера (файловый снимок живого MinIO не
# согласован). Зеркало + sha256-манифест кладутся в /opt/stacks/plane/backups/minio
# и попадают в ночной restic-снимок. 0 ИИ.
set -eu

CONTAINER=${PLANE_MINIO_CONTAINER:-plane-plane-minio-1}
BUCKET=${PLANE_MINIO_BUCKET:-uploads}
DIR=${PLANE_MINIO_MIRROR_DIR:-/opt/stacks/plane/backups/minio}
STATE_DIR=${PLANE_MINIO_MIRROR_STATE_DIR:-/var/lib/stratum}

mkdir -p "$DIR" "$STATE_DIR"

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
WORK="/tmp/minio-mirror-$STAMP"

cleanup() {
  docker exec "$CONTAINER" rm -rf "$WORK" >/dev/null 2>&1 || true
  rm -rf "$DIR/latest.tmp" "$DIR/latest.tmp.sha256" 2>/dev/null || true
}
fail() {
  echo "plane-minio-mirror: $*" >&2
  cleanup
  exit 1
}

# mc alias из env самого контейнера: креды не покидают контейнер и не печатаются.
docker exec "$CONTAINER" sh -c '
  set -eu
  mc alias set local http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1
  mkdir -p "$1"
  mc mirror --quiet --overwrite --remove "local/$2" "$1" >/dev/null
' sh "$WORK" "$BUCKET" || fail "mc mirror не прошёл"

live=$(docker exec "$CONTAINER" sh -c '
  set -eu
  mc alias set local http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1
  mc ls --recursive "local/$1" | wc -l
' sh "$BUCKET" | tr -d ' ')

rm -rf "$DIR/latest.tmp" "$DIR/latest.tmp.sha256"
docker cp "$CONTAINER:$WORK" "$DIR/latest.tmp" > /dev/null || fail "docker cp не прошёл"

files=$(find "$DIR/latest.tmp" -type f | wc -l | tr -d ' ')
[ "$files" -eq "$live" ] || fail "объектов не совпало: live=$live files=$files"

bytes=$(find "$DIR/latest.tmp" -type f -exec stat -c %s {} + 2>/dev/null | awk '{s+=$1} END {print s+0}')
( cd "$DIR/latest.tmp" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum ) > "$DIR/latest.tmp.sha256" \
  || fail "sha256-манифест не собрался"

chmod -R u=rwX,go= "$DIR/latest.tmp"
rm -rf "$DIR/latest.previous"
[ -d "$DIR/latest" ] && mv "$DIR/latest" "$DIR/latest.previous"
mv "$DIR/latest.tmp" "$DIR/latest"
mv "$DIR/latest.tmp.sha256" "$DIR/latest.sha256"

printf '{"at":"%s","bucket":"%s","objects":%s,"files":%s,"bytes":%s,"result":"ok"}\n' \
  "$STAMP" "$BUCKET" "$live" "$files" "$bytes" > "$STATE_DIR/plane-minio-mirror.json"

cleanup
echo "plane-minio-mirror: ok bucket=$BUCKET objects=$live bytes=$bytes"
