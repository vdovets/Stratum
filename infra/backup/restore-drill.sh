#!/usr/bin/env bash
# Ежеквартальная проверка восстановления из restic (0 ИИ): restore latest в /tmp,
# проверка целостности counter.db и sha256, замер времени; прод не меняется.
# Запуск на хосте (root): /usr/local/bin/restore-drill.sh
# Переменные для тестов/ручного запуска: RESTORE_DRILL_REPO, RESTORE_DRILL_PASSWORD_FILE,
# RESTORE_DRILL_RESTIC, RESTORE_DRILL_STATE_DIR, RESTORE_DRILL_REPORT.
set -uo pipefail

REPO="${RESTORE_DRILL_REPO:-/opt/backups/restic}"
PASS_FILE="${RESTORE_DRILL_PASSWORD_FILE:-/root/.restic-pass}"
RESTIC_BIN="${RESTORE_DRILL_RESTIC:-$(command -v restic || true)}"
STATE_DIR="${RESTORE_DRILL_STATE_DIR:-/var/lib/stratum}"
REPORT="${RESTORE_DRILL_REPORT:-$STATE_DIR/restore-drill-report.md}"
FILES=(
  "/srv/stratum/volume/docs/runbook.md"
  "/opt/stacks/counter/data/counter.db"
  "/usr/local/bin/stratum-backup.sh"
)

res=FAIL
fail() { echo "restore-drill: $*" >&2; exit 1; }

[ -n "$RESTIC_BIN" ] && [ -x "$RESTIC_BIN" ] || fail "restic не найден"
[ -r "$PASS_FILE" ] || fail "нет доступа к файлу пароля restic"
[ -d "$REPO" ] || fail "нет репозитория $REPO"

r() { RESTIC_REPOSITORY="$REPO" RESTIC_PASSWORD_FILE="$PASS_FILE" "$RESTIC_BIN" "$@"; }

tmp=$(mktemp -d /tmp/stratum-restore-drill.XXXXXX) || fail "не создать временный каталог"
trap 'rm -rf "$tmp"' EXIT

snap_json=$(r snapshots --json --latest 1 2>"$tmp/snap.err" || true)
snap_id=$(printf '%s' "$snap_json" | python3 -c 'import sys,json
try:
 d=json.load(sys.stdin)
 print(d[-1].get("short_id","") if d else "")
except Exception: print("")' 2>/dev/null || true)
snap_time=$(printf '%s' "$snap_json" | python3 -c 'import sys,json
try:
 d=json.load(sys.stdin)
 print(d[-1].get("time","") if d else "")
except Exception: print("")' 2>/dev/null || true)

includes=()
for f in "${FILES[@]}"; do includes+=(--include "$f"); done

start=$(date +%s)
if ! r restore latest --target "$tmp" "${includes[@]}" >"$tmp/restore.log" 2>&1; then
  end=$(date +%s); dur=$((end - start))
  tail -5 "$tmp/restore.log" >&2 || true
  mkdir -p "$(dirname "$REPORT")" "$STATE_DIR" 2>/dev/null || true
  {
    echo "# Restore-drill $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo
    echo "- Результат: **FAIL** (restic restore не прошёл)"
    echo "- Длительность: ${dur} с"
    echo "- Снимок: ${snap_id:-?} (${snap_time:-?})"
  } > "$REPORT" 2>/dev/null || true
  echo "restore-drill: FAIL restore (${dur}s, snapshot ${snap_id:-?})" >&2
  exit 1
fi
end=$(date +%s); dur=$((end - start))

restored=0; bytes=0; compare=(); missing=()
for f in "${FILES[@]}"; do
  rf="$tmp$f"
  if [ ! -s "$rf" ]; then missing+=("$f"); continue; fi
  restored=$((restored + 1))
  bytes=$((bytes + $(stat -c %s "$rf")))
  if [ -f "$f" ]; then
    h1=$(sha256sum "$f" | awk '{print $1}'); h2=$(sha256sum "$rf" | awk '{print $1}')
    if [ "$h1" = "$h2" ]; then compare+=("$f: match"); else compare+=("$f: diff (текущий отличается от снимка)"); fi
  else
    compare+=("$f: нет текущего файла (восстановлен)")
  fi
done

db="$tmp/opt/stacks/counter/data/counter.db"
db_ok=no
if [ -s "$db" ]; then
  if python3 - "$db" >"$tmp/db.log" 2>&1 <<'PY'
import sqlite3, sys
con = sqlite3.connect('file:' + sys.argv[1] + '?mode=ro', uri=True)
row = con.execute('PRAGMA integrity_check').fetchone()
print(row[0] if row else 'no result')
sys.exit(0 if row and row[0] == 'ok' else 1)
PY
  then db_ok=yes; fi
fi

ok=no
if [ "${#missing[@]}" -eq 0 ] && [ "${#FILES[@]}" -eq "$restored" ] && [ "$db_ok" = yes ]; then ok=yes; res=PASS; fi

mkdir -p "$(dirname "$REPORT")" "$STATE_DIR" 2>/dev/null || true
{
  echo "# Restore-drill $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo
  echo "- Результат: **$res**"
  echo "- Снимок: ${snap_id:-?} (${snap_time:-?})"
  echo "- Длительность: ${dur} с; восстановлено файлов: ${restored}/${#FILES[@]}; объём: ${bytes} Б"
  echo "- Целостность counter.db: $db_ok"
  echo
  echo "## Файлы"
  for c in "${compare[@]}"; do echo "- $c"; done
  if [ "${#missing[@]}" -gt 0 ]; then echo; echo "## Не восстановлены"; for f in "${missing[@]}"; do echo "- $f"; done; fi
} > "$REPORT" 2>/dev/null || true

printf '{"at":"%s","result":"%s","snapshot":"%s","seconds":%s,"files":%s,"bytes":%s,"db_integrity":"%s"}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$res" "${snap_id:-}" "$dur" "$restored" "$bytes" "$db_ok" \
  > "$STATE_DIR/restore-drill.json" 2>/dev/null || true

echo "restore-drill: $res snapshot=${snap_id:-?} seconds=$dur files=$restored/$#FILES bytes=$bytes db=$db_ok report=$REPORT"
[ "$ok" = yes ] || { echo "restore-drill: есть пропущенные файлы или сбой integrity_check" >&2; exit 1; }
exit 0
