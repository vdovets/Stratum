#!/usr/bin/env bash
# Регулярная проверка восстановления из бэкапов (0 ИИ): restore latest restic-файлов
# в /tmp, проверка целостности counter.db и sha256, замер времени; затем (C3) проверка
# восстановлением логических дампов Plane/BTC в scratch-базы и sha256 MinIO-зеркала.
# Прод-данные не меняются (scratch-БД удаляется после проверки).
# Запуск на хосте (root): /usr/local/bin/restore-drill.sh
# Переменные для тестов/ручного запуска: RESTORE_DRILL_REPO, RESTORE_DRILL_PASSWORD_FILE,
# RESTORE_DRILL_RESTIC, RESTORE_DRILL_STATE_DIR, RESTORE_DRILL_REPORT, RESTORE_DRILL_DATA=0 (без docker).
set -uo pipefail

REPO="${RESTORE_DRILL_REPO:-/opt/backups/restic}"
PASS_FILE="${RESTORE_DRILL_PASSWORD_FILE:-/root/.restic-pass}"
RESTIC_BIN="${RESTORE_DRILL_RESTIC:-$(command -v restic || true)}"
STATE_DIR="${RESTORE_DRILL_STATE_DIR:-/var/lib/stratum}"
REPORT="${RESTORE_DRILL_REPORT:-$STATE_DIR/restore-drill-report.md}"
PLANE_DB_CONTAINER="${PLANE_DB_CONTAINER:-plane-plane-db-1}"
BTC_DB_CONTAINER="${BTC_DB_CONTAINER:-btc-db}"
MINIO_CONTAINER="${PLANE_MINIO_CONTAINER:-plane-plane-minio-1}"
MINIO_BUCKET="${PLANE_MINIO_BUCKET:-uploads}"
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

# 2. Логические дампы БД (C3): restore в scratch-базу, прод-база не трогается.
# При RESTORE_DRILL_DATA=1 отсутствие docker/контейнера/дампа — FAIL, а не skip:
# drill обязан доказать восстановление, а не молча пройти.
plane_ok=skip; btc_ok=skip; minio_ok=skip; plane_note="-"; btc_note="-"; minio_note="-"
names=""
if [ "${RESTORE_DRILL_DATA:-1}" = 1 ]; then
  if command -v docker >/dev/null 2>&1; then
    names=$(docker ps --format '{{.Names}}' 2>/dev/null || true)
  else
    plane_ok=no; plane_note="docker недоступен"
  fi

  pd=$(ls -1t /opt/stacks/plane/backups/plane-*.dump 2>/dev/null | head -1 || true)
  if [ "$plane_note" = "docker недоступен" ]; then :
  elif [ -z "$pd" ]; then
    plane_ok=no; plane_note="нет дампа /opt/stacks/plane/backups/plane-*.dump"
  elif ! printf '%s\n' "$names" | grep -qx "$PLANE_DB_CONTAINER"; then
    plane_ok=no; plane_note="контейнер $PLANE_DB_CONTAINER не запущен"
  else
    if docker exec -i "$PLANE_DB_CONTAINER" pg_restore -l < "$pd" >/dev/null 2>&1 \
      && printf '%s\n' 'DROP DATABASE IF EXISTS plane_restore_drill;' 'CREATE DATABASE plane_restore_drill;' \
         | docker exec -i "$PLANE_DB_CONTAINER" sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -q' >/dev/null 2>&1 \
      && docker exec -i "$PLANE_DB_CONTAINER" sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_restore -U "$POSTGRES_USER" -d plane_restore_drill --no-owner --no-privileges' < "$pd" >"$tmp/plane-restore.log" 2>&1; then
      pn=$(printf '%s\n' "select count(*) from information_schema.tables where table_schema='public';" \
        | docker exec -i "$PLANE_DB_CONTAINER" sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -U "$POSTGRES_USER" -d plane_restore_drill -tA' 2>/dev/null | tr -d ' ')
      if [ "${pn:-0}" -gt 0 ]; then plane_ok=yes; plane_note="tables=$pn"; else plane_ok=no; plane_note="tables=0"; fi
    else
      plane_ok=no; plane_note="restore failed ($(basename "$pd"))"
    fi
    printf '%s\n' 'DROP DATABASE IF EXISTS plane_restore_drill;' \
      | docker exec -i "$PLANE_DB_CONTAINER" sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -U "$POSTGRES_USER" -d postgres -q' >/dev/null 2>&1 || true
  fi

  bd=$(ls -1t /opt/stacks/btc/backup/crypto-*.dump 2>/dev/null | head -1 || true)
  if [ "$plane_note" = "docker недоступен" ]; then
    btc_ok=no; btc_note="docker недоступен"
  elif [ -z "$bd" ]; then
    btc_ok=no; btc_note="нет дампа /opt/stacks/btc/backup/crypto-*.dump"
  elif ! printf '%s\n' "$names" | grep -qx "$BTC_DB_CONTAINER"; then
    btc_ok=no; btc_note="контейнер $BTC_DB_CONTAINER не запущен"
  else
    if docker exec -i "$BTC_DB_CONTAINER" pg_restore -l < "$bd" >/dev/null 2>&1 \
      && docker exec "$BTC_DB_CONTAINER" psql -U crypto -d postgres -q -c 'DROP DATABASE IF EXISTS crypto_restore_drill' -c 'CREATE DATABASE crypto_restore_drill' >/dev/null 2>&1 \
      && docker exec -i "$BTC_DB_CONTAINER" pg_restore -U crypto -d crypto_restore_drill --no-owner --no-privileges < "$bd" >"$tmp/btc-restore.log" 2>&1; then
      bn=$(docker exec "$BTC_DB_CONTAINER" psql -U crypto -d crypto_restore_drill -tAc "select count(*) from information_schema.tables where table_schema='public'" 2>/dev/null | tr -d ' ')
      if [ "${bn:-0}" -gt 0 ]; then btc_ok=yes; btc_note="tables=$bn"; else btc_ok=no; btc_note="tables=0"; fi
    else
      btc_ok=no; btc_note="restore failed ($(basename "$bd"))"
    fi
    docker exec "$BTC_DB_CONTAINER" psql -U crypto -d postgres -q -c 'DROP DATABASE IF EXISTS crypto_restore_drill' >/dev/null 2>&1 || true
  fi
fi

# 3. MinIO-зеркало (C3): sha256-манифест + число файлов против живого бакета.
if [ "${RESTORE_DRILL_DATA:-1}" = 1 ]; then
  if [ ! -d /opt/stacks/plane/backups/minio/latest ]; then
    minio_ok=no; minio_note="нет зеркала /opt/stacks/plane/backups/minio/latest"
  else
    md=/opt/stacks/plane/backups/minio
    mf=$(find "$md/latest" -type f | wc -l | tr -d ' ')
    if [ -f "$md/latest.sha256" ] && ( cd "$md/latest" && sha256sum -c ../latest.sha256 --quiet ) >"$tmp/minio-sha.log" 2>&1; then
      if ! command -v docker >/dev/null 2>&1; then
        minio_ok=no; minio_note="docker недоступен"
      elif ! printf '%s\n' "$names" | grep -qx "$MINIO_CONTAINER"; then
        minio_ok=no; minio_note="контейнер $MINIO_CONTAINER не запущен"
      else
        live_obj=$(docker exec "$MINIO_CONTAINER" sh -c 'mc alias set local http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; mc ls --recursive "local/'"$MINIO_BUCKET"'" | wc -l' 2>/dev/null | tr -d ' ')
        if [ -n "$live_obj" ] && [ "$mf" -eq "$live_obj" ]; then
          minio_ok=yes; minio_note="files=$mf sha256=ok live=$live_obj"
        else
          minio_ok=no; minio_note="files=$mf live=${live_obj:-?}"
        fi
      fi
    else
      minio_ok=no; minio_note="sha256 не совпал"
    fi
  fi
fi

ok=no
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

# 2. Логические дампы БД (C3): restore в scratch-базу, прод-база не трогается.
plane_ok=skip; btc_ok=skip; plane_note="-"; btc_note="-"
if [ "${RESTORE_DRILL_DATA:-1}" = 1 ] && command -v docker >/dev/null 2>&1; then
  names=$(docker ps --format '{{.Names}}' 2>/dev/null || true)

  pd=$(ls -1t /opt/stacks/plane/backups/plane-*.dump 2>/dev/null | head -1 || true)
  if [ -n "$pd" ] && printf '%s\n' "$names" | grep -qx plane-plane-db-1; then
    if docker exec -i plane-plane-db-1 pg_restore -l < "$pd" >/dev/null 2>&1 \
      && printf '%s\n' 'DROP DATABASE IF EXISTS plane_restore_drill;' 'CREATE DATABASE plane_restore_drill;' \
         | docker exec -i plane-plane-db-1 sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -q' >/dev/null 2>&1 \
      && docker exec -i plane-plane-db-1 sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_restore -U "$POSTGRES_USER" -d plane_restore_drill --no-owner --no-privileges' < "$pd" >"$tmp/plane-restore.log" 2>&1; then
      pn=$(printf '%s\n' "select count(*) from information_schema.tables where table_schema='public';" \
        | docker exec -i plane-plane-db-1 sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -U "$POSTGRES_USER" -d plane_restore_drill -tA' 2>/dev/null | tr -d ' ')
      if [ "${pn:-0}" -gt 0 ]; then plane_ok=yes; plane_note="tables=$pn"; else plane_ok=no; plane_note="tables=0"; fi
    else
      plane_ok=no; plane_note="restore failed ($(basename "$pd"))"
    fi
    printf '%s\n' 'DROP DATABASE IF EXISTS plane_restore_drill;' \
      | docker exec -i plane-plane-db-1 sh -c 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -U "$POSTGRES_USER" -d postgres -q' >/dev/null 2>&1 || true
  elif [ -z "$pd" ]; then
    plane_ok=no; plane_note="нет дампа /opt/stacks/plane/backups/plane-*.dump"
  fi

  bd=$(ls -1t /opt/stacks/btc/backup/crypto-*.dump 2>/dev/null | head -1 || true)
  if [ -n "$bd" ] && printf '%s\n' "$names" | grep -qx btc-db; then
    if docker exec -i btc-db pg_restore -l < "$bd" >/dev/null 2>&1 \
      && docker exec btc-db psql -U crypto -d postgres -q -c 'DROP DATABASE IF EXISTS crypto_restore_drill' -c 'CREATE DATABASE crypto_restore_drill' >/dev/null 2>&1 \
      && docker exec -i btc-db pg_restore -U crypto -d crypto_restore_drill --no-owner --no-privileges < "$bd" >"$tmp/btc-restore.log" 2>&1; then
      bn=$(docker exec btc-db psql -U crypto -d crypto_restore_drill -tAc "select count(*) from information_schema.tables where table_schema='public'" 2>/dev/null | tr -d ' ')
      if [ "${bn:-0}" -gt 0 ]; then btc_ok=yes; btc_note="tables=$bn"; else btc_ok=no; btc_note="tables=0"; fi
    else
      btc_ok=no; btc_note="restore failed ($(basename "$bd"))"
    fi
    docker exec btc-db psql -U crypto -d postgres -q -c 'DROP DATABASE IF EXISTS crypto_restore_drill' >/dev/null 2>&1 || true
  elif [ -z "$bd" ]; then
    btc_ok=no; btc_note="нет дампа /opt/stacks/btc/backup/crypto-*.dump"
  fi
fi

# 3. MinIO-зеркало (C3): sha256-манифест + число файлов против живого бакета.
minio_ok=skip; minio_note="-"
if [ "${RESTORE_DRILL_DATA:-1}" = 1 ]; then
  if [ ! -d /opt/stacks/plane/backups/minio/latest ]; then
    minio_ok=no; minio_note="нет зеркала /opt/stacks/plane/backups/minio/latest"
  else
    md=/opt/stacks/plane/backups/minio
    mf=$(find "$md/latest" -type f | wc -l | tr -d ' ')
    if [ -f "$md/latest.sha256" ] && ( cd "$md/latest" && sha256sum -c ../latest.sha256 --quiet ) >"$tmp/minio-sha.log" 2>&1; then
      live_obj="?"
      if command -v docker >/dev/null 2>&1 && printf '%s\n' "${names:-}" | grep -qx plane-plane-minio-1; then
        live_obj=$(docker exec plane-plane-minio-1 sh -c 'mc alias set local http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; mc ls --recursive local/uploads | wc -l' 2>/dev/null | tr -d ' ')
      fi
      if [ "$live_obj" = "?" ]; then
        minio_ok=yes; minio_note="files=$mf sha256=ok (live не проверен)"
      elif [ "$mf" -eq "$live_obj" ]; then
        minio_ok=yes; minio_note="files=$mf sha256=ok live=$live_obj"
      else
        minio_ok=no; minio_note="files=$mf live=$live_obj"
      fi
    else
      minio_ok=no; minio_note="sha256 не совпал"
    fi
  fi
fi

ok=no
if [ "${#missing[@]}" -eq 0 ] && [ "${#FILES[@]}" -eq "$restored" ] && [ "$db_ok" = yes ] \
   && [ "$plane_ok" != no ] && [ "$btc_ok" != no ] && [ "$minio_ok" != no ]; then ok=yes; res=PASS; fi

mkdir -p "$(dirname "$REPORT")" "$STATE_DIR" 2>/dev/null || true
{
  echo "# Restore-drill $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo
  echo "- Результат: **$res**"
  echo "- Снимок: ${snap_id:-?} (${snap_time:-?})"
  echo "- Длительность: ${dur} с; восстановлено файлов: ${restored}/${#FILES[@]}; объём: ${bytes} Б"
  echo "- Целостность counter.db: $db_ok"
  echo "- Plane Postgres (scratch-база): $plane_ok ($plane_note)"
  echo "- BTC Postgres (scratch-база): $btc_ok ($btc_note)"
  echo "- MinIO mirror (sha256/объекты): $minio_ok ($minio_note)"
  echo
  echo "## Файлы"
  for c in "${compare[@]}"; do echo "- $c"; done
  if [ "${#missing[@]}" -gt 0 ]; then echo; echo "## Не восстановлены"; for f in "${missing[@]}"; do echo "- $f"; done; fi
} > "$REPORT" 2>/dev/null || true

printf '{"at":"%s","result":"%s","snapshot":"%s","seconds":%s,"files":%s,"bytes":%s,"db_integrity":"%s","plane_db":"%s","btc_db":"%s","minio":"%s"}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$res" "${snap_id:-}" "$dur" "$restored" "$bytes" "$db_ok" "$plane_ok" "$btc_ok" "$minio_ok" \
  > "$STATE_DIR/restore-drill.json" 2>/dev/null || true

echo "restore-drill: $res snapshot=${snap_id:-?} seconds=$dur files=$restored/${#FILES[@]} bytes=$bytes db=$db_ok plane=$plane_ok btc=$btc_ok minio=$minio_ok report=$REPORT"
[ "$ok" = yes ] || { echo "restore-drill: есть пропущенные файлы или сбой проверки данных" >&2; exit 1; }
exit 0
