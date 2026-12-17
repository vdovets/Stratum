#!/usr/bin/env bash
# Обновление пакетов хоста stratum (0 ИИ): бэкап состояния → apt-get update/upgrade →
# проверка остатка; откат — best-effort downgrade из dpkg-снимка (или restic).
# Запуск на хосте (root): bash scripts/host-patch-upgrade.sh --apply
# Из контейнера: ssh ... -p 2222 'sudo -n bash -s -- --apply' < scripts/host-patch-upgrade.sh
# Статус: --status; откат: --rollback <бэкап>.
# Коды: 0 — ок; 1 — ошибка/неполный откат; 2 — неверный вызов.
set -uo pipefail

MODE="${1:-}"
BACKUP_DIR="${2:-}"
BACKUP_ROOT="${PATCH_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"

fail() { echo "host-patch-upgrade: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "нужен root"

count_upgradable() { apt list --upgradable 2>/dev/null | grep -c upgradable || true; }
count_security() { apt list --upgradable 2>/dev/null | grep -ci security || true; }

backup_now() {
  local stamp bak
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  bak="$BACKUP_ROOT/${stamp}-host-patches"
  mkdir -p "$bak"
  dpkg-query -W -f='${Package}\t${Version}\n' > "$bak/dpkg-before.tsv" 2>/dev/null || true
  apt-mark showmanual > "$bak/manual-before.txt" 2>/dev/null || true
  cp -a /etc/apt "$bak/etc-apt" 2>/dev/null || true
  apt list --upgradable > "$bak/upgradable-before.txt" 2>&1 || true
  echo "$bak"
}

do_apply() {
  local bak before after sec reboot
  bak=$(backup_now)
  echo "бэкап: $bak"
  before=$(count_upgradable)
  if ! DEBIAN_FRONTEND=noninteractive apt-get update >"$bak/apt-update.log" 2>&1; then
    echo "apt-get update не прошёл (см. $bak/apt-update.log)" >&2
    tail -5 "$bak/apt-update.log" >&2 || true
    fail "обновление не применено"
  fi
  if ! DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --with-new-pkgs \
      -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold \
      >"$bak/apt-upgrade.log" 2>&1; then
    echo "apt-get upgrade не прошёл (см. $bak/apt-upgrade.log)" >&2
    tail -10 "$bak/apt-upgrade.log" >&2 || true
    fail "обновление частично/не применено; проверьте лог и при необходимости --rollback $bak"
  fi
  after=$(count_upgradable); sec=$(count_security)
  reboot=no; [ -f /var/run/reboot-required ] && reboot=yes
  echo "пакеты обновлены: было upgradable=$before, стало upgradable=$after (security=$sec), reboot_required=$reboot"
  echo "лог: $bak/apt-upgrade.log; откат: bash scripts/host-patch-upgrade.sh --rollback $bak"
}

do_rollback() {
  local bak="$1"
  [ -n "$bak" ] || fail "укажите каталог бэкапа"
  [ -f "$bak/dpkg-before.tsv" ] || fail "нет dpkg-before.tsv в $bak"
  local cur old pkg oldver changed=0 failed=0
  while IFS=$'\t' read -r pkg oldver; do
    cur=$(dpkg-query -W -f='${Version}' "$pkg" 2>/dev/null || true)
    if [ -n "$cur" ] && [ "$cur" != "$oldver" ]; then
      changed=$((changed + 1))
      if ! DEBIAN_FRONTEND=noninteractive apt-get install -y --allow-downgrades "$pkg=$oldver" \
          -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold \
          >>"$bak/apt-rollback.log" 2>&1; then
        failed=$((failed + 1))
      fi
    fi
  done < "$bak/dpkg-before.tsv"
  echo "откат: изменённых пакетов $changed, не удалось вернуть $failed (лог $bak/apt-rollback.log)"
  if [ "$failed" -gt 0 ]; then
    echo "часть версий недоступна в apt — восстановление из restic-снимка/локальный бэкап (см. docs/backup-checks.md)" >&2
    return 1
  fi
  return 0
}

case "$MODE" in
  --apply) do_apply ;;
  --rollback) do_rollback "$BACKUP_DIR" ;;
  --status)
    echo "upgradable=$(count_upgradable) security=$(count_security) reboot_required=$([ -f /var/run/reboot-required ] && echo yes || echo no)"
    ;;
  *) echo "использование: $0 --apply | --rollback <бэкап> | --status" >&2; exit 2 ;;
esac
