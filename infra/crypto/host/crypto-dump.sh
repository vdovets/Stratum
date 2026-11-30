#!/bin/sh
# Daily logical dump of the crypto database.
# Installed as /usr/local/bin/crypto-dump.sh, run by crypto-dump.timer at 03:00,
# before restic (03:30) picks up /opt/stacks.
set -eu

BACKUP_DIR=/opt/stacks/crypto/backup
STAMP=$(date -u +%Y%m%dT%H%M%SZ)

umask 077
mkdir -p "$BACKUP_DIR"

docker exec crypto-db pg_dump -U crypto -d crypto -Fc > "$BACKUP_DIR/crypto-$STAMP.dump"

# Keep the seven newest dumps.
ls -1t "$BACKUP_DIR"/crypto-*.dump 2>/dev/null | tail -n +8 | while read -r old; do
    rm -f "$old"
done
