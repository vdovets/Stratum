#!/bin/sh
# Свежесть бэкапа: последний restic-снимок старше 36 ч → down в Kuma.
# Push-URL лежит в /root/.kuma-freshness-push (600), ставится владельцем.
set -u
URL_FILE="${KUMA_FRESHNESS_FILE:-/root/.kuma-freshness-push}"
PASS="${RESTIC_PASSWORD_FILE:-/root/.restic-pass}"
REPO="${RESTIC_REPO:-/opt/backups/restic}"
LIMIT_H="${FRESH_LIMIT_HOURS:-36}"

if [ ! -s "$URL_FILE" ]; then
  echo "нет $URL_FILE — нечего пушить" >&2
  exit 1
fi
URL=$(cat "$URL_FILE")

LATEST=$(restic -r "$REPO" --password-file "$PASS" snapshots --json --latest 1 2>/dev/null \
  | python3 -c 'import sys,json
try:
    d=json.load(sys.stdin)
except Exception:
    d=[]
print(d[0].get("time","") if d else "")')

if [ -z "$LATEST" ]; then
  curl -fsS -m 15 "$URL?status=down&msg=no-snapshots" >/dev/null 2>&1 || true
  echo "down: снимков нет"
  exit 0
fi

AGE=$(python3 - "$LATEST" <<'PY'
import sys, datetime
raw = sys.argv[1].replace('Z', '+00:00')
t = datetime.datetime.fromisoformat(raw)
if t.tzinfo is None:
    t = t.replace(tzinfo=datetime.timezone.utc)
print(int((datetime.datetime.now(datetime.timezone.utc) - t).total_seconds() // 3600))
PY
)

if [ "$AGE" -gt "$LIMIT_H" ]; then
  STATUS=down
else
  STATUS=up
fi
curl -fsS -m 15 "$URL?status=$STATUS&msg=age-${AGE}h" >/dev/null 2>&1 || true
echo "$STATUS: последний снимок ${AGE} ч назад (лимит ${LIMIT_H} ч)"
