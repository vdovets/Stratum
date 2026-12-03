#!/bin/sh
set -eu
DIR=/opt/stacks/btc/backup
mkdir -p "$DIR"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT="$DIR/crypto-$STAMP.dump"
docker exec btc-db pg_dump -U crypto -d crypto -Fc > "$OUT"
chmod 600 "$OUT"
ls -1t "$DIR"/crypto-*.dump 2>/dev/null | tail -n +8 | xargs -r rm -f
