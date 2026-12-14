#!/bin/sh
# Ежедневный бэкап: локальный restic + внешняя копия архива на Яндекс Диск.
#
# История правок:
#   2026-11-30 — WebDAV-репозиторий на Диске перестал принимать пакеты (500/EOF на
#   больших PUT). Внешнюю копию вернули на проверенный путь: tar.gz локального
#   restic-репозитория + REST API Диска (stratum-offsite.py, хранит 7 архивов).
#   Кеш модели whisper (~460 МБ) из бэкапа исключён — он скачивается заново.
#   2026-12-02 — offsite-выгрузка падала по таймауту; добавлены 3 попытки и
#   push в Kuma на любом исходе (up/down), чтобы монитор не висел «down 51h».
set -eu
export RESTIC_PASSWORD_FILE=/root/.restic-pass
# Архив вырос до ~200 МБ; на медленном канале 30 минут мало.
export OFFSITE_TIMEOUT=3600

# Свой лог и состояние: юнит пишет только в журнал, а журнал root-юнита агенту
# недоступен — причину падения 11–12.12 пришлось искать в памяти сессий
# (offsite 401 UNAUTHORIZED). 14.12: лог копится здесь, причина — в backup-last-error.
BACKUP_LOG_FILE=${BACKUP_LOG_FILE:-/var/log/stratum-backup.log}
BACKUP_STATE_DIR=${BACKUP_STATE_DIR:-/var/lib/stratum}
if [ "${STRATUM_BACKUP_TEE:-0}" = 0 ] \
   && mkdir -p "$(dirname "$BACKUP_LOG_FILE")" 2>/dev/null \
   && [ -w "$(dirname "$BACKUP_LOG_FILE")" ]; then
  export STRATUM_BACKUP_TEE=1
  set +e
  # Вывод пишется в отдельный файл и только после выхода попадает в лог: при
  # `tee` в конвейере finish() читал лог раньше, чем tee успевал дописать строку,
  # и при первом сбое backup-last-error оставался пустым (проверено на хосте).
  run_log="${TMPDIR:-/tmp}/stratum-backup-run.$$.log"
  STRATUM_BACKUP_RUN_LOG="$run_log" sh "$0" "$@" > "$run_log" 2>&1
  rc=$?
  tee -a "$BACKUP_LOG_FILE" < "$run_log" 2>/dev/null || true
  rm -f "$run_log" 2>/dev/null || true
  exit "$rc"
fi

BACKUP_PATHS="/opt/stacks /srv/stratum/volume /opt/ops-runner /usr/local/bin /etc/systemd/system /root/.config/rclone"
# GeoIP-файлы счётчика (страна + города + кеш) — это ~850 МБ скачиваемого заново
# сырья: 2026-12-03 они раздули архив до 320 МБ и ночная выгрузка не уложилась в
# таймаут. В бэкап они не нужны: восстанавливаются ежемесячным таймером.
EXCLUDES="--exclude=/opt/stacks/stt/cache --exclude=/opt/stacks/stt/data --exclude=*.log --exclude=/opt/stacks/counter/data/geoip.csv --exclude=/opt/stacks/counter/data/geoip-city.csv --exclude=/opt/stacks/counter/data/geoip-city.csv.bin"
KUMA_TOKEN_FILE=/root/.kuma-push-token

kuma_push() {
  if [ -s "$KUMA_TOKEN_FILE" ]; then
    url="https://status.offlinenet.io/api/push/$(cat "$KUMA_TOKEN_FILE")"
    # -G + --data-urlencode: сообщение с пробелами («restic-… · 1239 MB») иначе
    # ломает URL и пуш молча не доходит.
    curl -fsS -m 15 -G "$url" \
      --data-urlencode "status=$1" --data-urlencode "msg=$2" \
      >/dev/null 2>&1 || true
  fi
}

# Имя и размер последнего комплекта — из файла состояния stratum-offsite.py.
# Нет файла — остаётся прежнее «backup-ok», монитор не падает.
last_set() {
  [ -s /var/lib/stratum/offsite-last ] || return 1
  name=$(sed -n 's/.*"set"[^"]*"\([^"]*\)".*/\1/p' /var/lib/stratum/offsite-last)
  bytes=$(sed -n 's/.*"bytes"[^0-9]*\([0-9]*\).*/\1/p' /var/lib/stratum/offsite-last)
  [ -n "$name" ] || return 1
  if [ -z "$bytes" ]; then
    printf '%s' "$name"
  else
    printf '%s · %s MB' "$name" "$(( bytes / 1000000 ))"
  fi
}

finish() {
  rc=$?
  mkdir -p "$BACKUP_STATE_DIR" 2>/dev/null || true
  printf '%s\n' "$rc" > "$BACKUP_STATE_DIR/backup-last-rc" 2>/dev/null || true
  if [ "$rc" -eq 0 ]; then
    rm -f "$BACKUP_STATE_DIR/backup-last-error" 2>/dev/null || true
    if msg=$(last_set); then
      kuma_push up "backup-ok · $msg"
    else
      kuma_push up backup-ok
    fi
  else
    # Последняя непустая строка: вывод часто кончается пустой строкой, и tail -n 1
    # возвращал пустое — причина снова терялась (14.12 на хосте).
    last=''
    if [ -n "${STRATUM_BACKUP_RUN_LOG:-}" ] && [ -s "$STRATUM_BACKUP_RUN_LOG" ]; then
      last=$(grep -v '^[[:space:]]*$' "$STRATUM_BACKUP_RUN_LOG" 2>/dev/null | tail -n 1 || true)
    else
      last=$(grep -v '^[[:space:]]*$' "$BACKUP_LOG_FILE" 2>/dev/null | tail -n 1 || true)
    fi
    last=$(printf '%s' "$last" | cut -c1-200)
    if [ -n "$last" ]; then
      printf '%s\n' "$last" > "$BACKUP_STATE_DIR/backup-last-error" 2>/dev/null || true
      kuma_push down "backup-failed · $last"
    else
      kuma_push down backup-failed
    fi
  fi
  exit "$rc"
}
trap finish EXIT

# 0. Слить WAL в основную базу. Без этого восстановление одного counter.db даёт
#    пустую базу: все свежие данные живут в counter.db-wal (проверено 2026-12-03).
checkpoint_sqlite() {
  if [ -f "$1" ]; then
    python3 - "$1" <<'PY' || echo "checkpoint skipped: $1"
import sqlite3, sys
try:
    conn = sqlite3.connect(sys.argv[1], timeout=10)
    conn.execute('PRAGMA wal_checkpoint(TRUNCATE)')
    conn.close()
except Exception as exc:  # noqa: BLE001 — бэкап не должен падать из-за этого
    print('checkpoint error:', exc)
PY
  fi
}

checkpoint_sqlite /opt/stacks/counter/data/counter.db

# 1. Локальный репозиторий — быстрое восстановление на месте.
export RESTIC_REPOSITORY=/opt/backups/restic
restic backup $BACKUP_PATHS $EXCLUDES --tag daily --pack-size 16 --quiet
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune --quiet

# 2. Внешняя копия: архив локального репозитория уезжает на Яндекс Диск по REST API.
#    Таймауты Диска бывают транзиентными — три попытки с паузой.
offsite_ok=0
attempt=1
while [ "$attempt" -le 3 ]; do
  if python3 /usr/local/bin/stratum-offsite.py; then
    offsite_ok=1
    break
  fi
  echo "offsite attempt $attempt failed"
  attempt=$((attempt + 1))
  [ "$attempt" -le 3 ] && sleep 120
done
if [ "$offsite_ok" -ne 1 ]; then
  echo "offsite failed after 3 attempts"
  exit 1
fi
