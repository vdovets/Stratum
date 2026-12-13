#!/bin/sh
# Свежесть бэкапа: последний restic-снимок старше 36 ч → down в Kuma.
# Время берём max() по всем снимкам, а не первый элемент списка: restic не
# обещает порядок, и при `snapshots --latest 1` монитор мог смотреть не туда
# (13.12 на хосте уже стоял max(), в репозитории — нет; расхождение убрано).
# Push-URL лежит в /root/.kuma-freshness-push (600), ставится владельцем.
# Установка: bash scripts/install-backup-freshness.sh (кладёт в /usr/local/bin).
set -u
URL_FILE="${KUMA_FRESHNESS_FILE:-/root/.kuma-freshness-push}"
PASS="${RESTIC_PASSWORD_FILE:-/root/.restic-pass}"
REPO="${RESTIC_REPO:-/opt/backups/restic}"
LIMIT_H="${FRESH_LIMIT_HOURS:-36}"
# Подмена бинарей нужна тесту: он подставляет фальшивые restic и curl.
RESTIC_BIN="${RESTIC_BIN:-restic}"
CURL_BIN="${CURL_BIN:-curl}"

if [ ! -s "$URL_FILE" ]; then
  echo "нет $URL_FILE — нечего пушить" >&2
  exit 1
fi
URL=$(cat "$URL_FILE")

LATEST=$("$RESTIC_BIN" -r "$REPO" --password-file "$PASS" snapshots --json 2>/dev/null \
  | python3 -c 'import sys,json
try:
    d=json.load(sys.stdin)
except Exception:
    d=[]
print(max((x.get("time","") for x in d), default=""))')

if [ -z "$LATEST" ]; then
  "$CURL_BIN" -fsS -m 15 "$URL?status=down&msg=no-snapshots" >/dev/null 2>&1 || true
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
"$CURL_BIN" -fsS -m 15 "$URL?status=$STATUS&msg=age-${AGE}h" >/dev/null 2>&1 || true
echo "$STATUS: последний снимок ${AGE} ч назад (лимит ${LIMIT_H} ч)"
