#!/usr/bin/env bash
# Установка ежедневных дампов Plane (Postgres + MinIO mirror) на хост stratum
# (0 ИИ): бэкап → установка скриптов и systemd-юнитов → проверка; при ошибке
# авто-откат. Запускать из чекаута репозитория: sudo bash scripts/install-plane-data-backup.sh --apply
# (из контейнера: ssh ... 'sudo -n bash -s -- --apply' < scripts/install-plane-data-backup.sh;
# тогда источник — /srv/stratum/volume). Откат: --rollback <бэкап>; статус: --status.
# Коды: 0 — ок; 1 — ошибка/откат; 2 — неверный вызов.
set -euo pipefail

MODE="${1:-}"; shift || true
BACKUP_DIR=""
for arg in "$@"; do
  case "$arg" in
    *) BACKUP_DIR="$arg" ;;
  esac
done

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" 2>/dev/null && pwd || echo "")
ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." 2>/dev/null && pwd || echo "")
if [ -z "$ROOT" ] || [ ! -f "$ROOT/infra/backup/plane-db-dump.sh" ]; then
  ROOT="${STRATUM_ROOT:-/srv/stratum/volume}"
fi
SRC="$ROOT/infra/backup"
BACKUP_ROOT="${PLANE_DATA_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"

TARGETS=(
  "/usr/local/bin/plane-db-dump.sh:$SRC/plane-db-dump.sh:755"
  "/usr/local/bin/plane-minio-mirror.sh:$SRC/plane-minio-mirror.sh:755"
  "/etc/systemd/system/plane-db-dump.service:$SRC/plane-db-dump.service:644"
  "/etc/systemd/system/plane-db-dump.timer:$SRC/plane-db-dump.timer:644"
  "/etc/systemd/system/plane-minio-mirror.service:$SRC/plane-minio-mirror.service:644"
  "/etc/systemd/system/plane-minio-mirror.timer:$SRC/plane-minio-mirror.timer:644"
)
TIMERS=(plane-db-dump.timer plane-minio-mirror.timer)

fail() { echo "install-plane-data-backup: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "нужен root"

timer_state() { systemctl is-enabled "$1" >/dev/null 2>&1 && echo -n enabled || echo -n disabled; }
timer_active() { systemctl is-active "$1" >/dev/null 2>&1 && echo -n active || echo -n inactive; }

restore_from() {
  local bak="$1" entry dst src mode saved
  for entry in "${TARGETS[@]}"; do
    dst="${entry%%:*}"; entry="${entry#*:}"; src="${entry%%:*}"; mode="${entry##*:}"
    saved="$bak/$(echo "$dst" | tr '/' '_')"
    if [ -e "$saved" ]; then
      mkdir -p "$(dirname "$dst")" || return 1; cp -a "$saved" "$dst" || return 1
    else
      rm -f "$dst"
    fi
  done
  systemctl daemon-reload >/dev/null 2>&1 || true
  local t
  for t in "${TIMERS[@]}"; do
    if [ -f "$bak/$t.was-enabled" ] && grep -q enabled "$bak/$t.was-enabled"; then
      systemctl enable "$t" >/dev/null 2>&1 || true
    else
      systemctl disable --now "$t" >/dev/null 2>&1 || true
    fi
  done
}

do_apply() {
  local need f
  for need in plane-db-dump.sh plane-db-dump.service plane-db-dump.timer \
              plane-minio-mirror.sh plane-minio-mirror.service plane-minio-mirror.timer; do
    [ -f "$SRC/$need" ] || fail "нет $SRC/$need — запускайте из чекаута репозитория (или укажите STRATUM_ROOT)"
  done

  local stamp bak entry dst src mode saved t
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  bak="$BACKUP_ROOT/${stamp}-plane-data-backup"
  mkdir -p "$bak" || fail "не создать каталог бэкапа $bak"
  chmod 700 "$bak" || fail "не выставить права на $bak"
  for entry in "${TARGETS[@]}"; do
    dst="${entry%%:*}"
    if [ -e "$dst" ]; then cp -a "$dst" "$bak/$(echo "$dst" | tr '/' '_')" || fail "не сбэкапить $dst"; fi
  done
  for t in "${TIMERS[@]}"; do
    { timer_state "$t"; echo; } > "$bak/$t.was-enabled"
    { timer_active "$t"; echo; } > "$bak/$t.was-active"
  done
  echo "бэкап: $bak"

  for entry in "${TARGETS[@]}"; do
    dst="${entry%%:*}"; entry="${entry#*:}"; src="${entry%%:*}"; mode="${entry##*:}"
    if ! install -o root -g root -m "$mode" "$src" "$dst"; then
      restore_from "$bak"; fail "установка $dst не прошла — откат выполнен"
    fi
  done

  if ! sh -n /usr/local/bin/plane-db-dump.sh || ! sh -n /usr/local/bin/plane-minio-mirror.sh; then
    restore_from "$bak"; fail "синтаксис скриптов не прошёл — откат выполнен"
  fi
  if ! systemctl daemon-reload; then
    restore_from "$bak"; fail "systemctl daemon-reload не прошёл — откат выполнен"
  fi
  if ! systemd-analyze verify /etc/systemd/system/plane-db-dump.service /etc/systemd/system/plane-db-dump.timer \
        /etc/systemd/system/plane-minio-mirror.service /etc/systemd/system/plane-minio-mirror.timer \
        >"$bak/verify.log" 2>&1; then
    echo "systemd-analyze verify: см. $bak/verify.log" >&2
    restore_from "$bak"; fail "юниты не прошли проверку — откат выполнен"
  fi
  for t in "${TIMERS[@]}"; do
    if ! systemctl enable --now "$t" >>"$bak/enable.log" 2>&1; then
      restore_from "$bak"; fail "enable $t не прошёл — откат выполнен"
    fi
  done
  for entry in "${TARGETS[@]}"; do
    dst="${entry%%:*}"; entry="${entry#*:}"; src="${entry%%:*}"
    [ "$(sha256sum "$dst" | awk '{print $1}')" = "$(sha256sum "$src" | awk '{print $1}')" ] \
      || { restore_from "$bak"; fail "файл $dst не совпадает с исходником — откат выполнен"; }
  done
  echo "установлено: plane-db-dump.sh, plane-minio-mirror.sh и 4 юнита"
  for t in "${TIMERS[@]}"; do echo "таймер $t: enabled=$(timer_state "$t") active=$(timer_active "$t")"; done
}

do_status() {
  local t entry dst
  for entry in "${TARGETS[@]}"; do
    dst="${entry%%:*}"
    printf '%s=%s\n' "$dst" "$([ -e "$dst" ] && echo yes || echo no)"
  done
  for t in "${TIMERS[@]}"; do
    echo "timer $t: enabled=$(timer_state "$t") active=$(timer_active "$t")"
    systemctl list-timers "$t" --no-pager 2>/dev/null | sed -n '1,2p' || true
  done
  for f in /var/lib/stratum/plane-db-dump.json /var/lib/stratum/plane-minio-mirror.json; do
    [ -f "$f" ] && echo "state $f: $(cat "$f")" || echo "state $f: нет прогонов"
  done
  local latest
  latest=$(ls -1t /opt/stacks/plane/backups/plane-*.dump 2>/dev/null | head -1 || true)
  echo "latest_dump=${latest:-нет}"
  [ -d /opt/stacks/plane/backups/minio/latest ] \
    && echo "mirror_files=$(find /opt/stacks/plane/backups/minio/latest -type f | wc -l | tr -d ' ')" \
    || echo "mirror=нет"
}

case "$MODE" in
  --apply) do_apply ;;
  --rollback)
    [ -n "$BACKUP_DIR" ] || fail "укажите каталог бэкапа"
    [ -d "$BACKUP_DIR" ] || fail "нет каталога $BACKUP_DIR"
    restore_from "$BACKUP_DIR"
    echo "откат выполнен из $BACKUP_DIR"
    ;;
  --status) do_status ;;
  *) echo "использование: $0 --apply | --rollback <бэкап> | --status" >&2; exit 2 ;;
esac
