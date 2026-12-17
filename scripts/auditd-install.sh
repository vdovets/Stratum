#!/usr/bin/env bash
# Установка/включение auditd с базовыми правилами (0 ИИ): бэкап → установка →
# правила → проверка; при ошибке откат; ручной --rollback <бэкап>.
# Запуск на хосте (root): bash scripts/auditd-install.sh --apply
# Из контейнера: ssh ... -p 2222 'sudo -n bash -s -- --apply' < scripts/auditd-install.sh
# Коды: 0 — ок; 1 — ошибка/откат; 2 — неверный вызов.
set -uo pipefail

MODE="${1:-}"
BACKUP_DIR="${2:-}"
BACKUP_ROOT="${AUDITD_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
RULES_DIR=/etc/audit/rules.d
RULES="$RULES_DIR/99-stratum.rules"

fail() { echo "auditd-install: $*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || fail "нужен root"
have_auditd() { command -v auditctl >/dev/null 2>&1; }

write_rules() {
  mkdir -p "$RULES_DIR"
  cat > "$RULES" <<'RULES'
-D
-b 8192
-f 1
-w /etc/passwd -p wa -k identity
-w /etc/shadow -p wa -k identity
-w /etc/group -p wa -k identity
-w /etc/sudoers -p wa -k sudoers
-w /etc/sudoers.d/ -p wa -k sudoers
-w /etc/ssh/sshd_config -p wa -k sshd
RULES
  chmod 640 "$RULES"
}

backup_now() {
  local stamp bak
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  bak="$BACKUP_ROOT/${stamp}-auditd"
  mkdir -p "$bak"
  [ -d /etc/audit ] && cp -a /etc/audit "$bak/etc-audit" || true
  if [ -f "$RULES" ]; then cp -a "$RULES" "$bak/99-stratum.rules"; echo had_rules > "$bak/meta"; else echo no_rules > "$bak/meta"; fi
  if have_auditd; then echo auditd_present > "$bak/installed_before"; else echo auditd_absent > "$bak/installed_before"; fi
  echo "$bak"
}

restore_rules() {
  local bak="$1"
  if [ -f "$bak/99-stratum.rules" ]; then
    cp -a "$bak/99-stratum.rules" "$RULES"
  else
    rm -f "$RULES"
  fi
  if have_auditd; then
    augenrules --load >/dev/null 2>&1 || true
  fi
}

do_apply() {
  local bak
  bak=$(backup_now)
  echo "бэкап: $bak"
  local installed_before=0
  grep -q auditd_present "$bak/installed_before" && installed_before=1

  if [ "$installed_before" = 0 ]; then
    if ! DEBIAN_FRONTEND=noninteractive apt-get install -y auditd >"$bak/apt-install.log" 2>&1; then
      echo "apt-get install auditd не прошёл (см. $bak/apt-install.log)" >&2
      tail -5 "$bak/apt-install.log" >&2 || true
      fail "установка auditd не выполнена"
    fi
  fi
  write_rules
  systemctl enable auditd >/dev/null 2>&1 || true
  systemctl start auditd >>"$bak/restart.log" 2>&1 || true
  if ! augenrules --load >>"$bak/restart.log" 2>&1; then
    echo "augenrules --load не прошёл — откат" >&2
    restore_rules "$bak"
    systemctl disable --now auditd >/dev/null 2>&1 || true
    fail "откат выполнен: правила возвращены"
  fi
  sleep 1
  local active rules
  active=$(systemctl is-active auditd 2>/dev/null || true)
  rules=$(auditctl -l 2>/dev/null | grep -c . || echo 0)
  if [ "$active" != "active" ] || [ "$rules" -lt 4 ]; then
    echo "проверка не прошла: active=$active rules=$rules — откат" >&2
    restore_rules "$bak"
    if [ "$installed_before" = 0 ]; then
      systemctl disable --now auditd >/dev/null 2>&1 || true
      DEBIAN_FRONTEND=noninteractive apt-get remove -y auditd >"$bak/apt-remove.log" 2>&1 || true
    fi
    fail "откат выполнен (бэкап: $bak)"
  fi
  echo "auditd: active=$active rules=$rules; включён и добавлены правила ($RULES)"
}

do_rollback() {
  local bak="$1"
  [ -n "$bak" ] || fail "укажите каталог бэкапа"
  [ -d "$bak" ] || fail "нет бэкапа $bak"
  restore_rules "$bak"
  if grep -q auditd_absent "$bak/installed_before"; then
    systemctl disable --now auditd >/dev/null 2>&1 || true
    DEBIAN_FRONTEND=noninteractive apt-get remove -y auditd >/dev/null 2>&1 || true
  else
    systemctl restart auditd >/dev/null 2>&1 || true
  fi
  echo "откат auditd выполнен из $bak"
}

case "$MODE" in
  --apply) do_apply ;;
  --rollback) do_rollback "$BACKUP_DIR" ;;
  --status)
    echo "active=$(systemctl is-active auditd 2>/dev/null || true) enabled=$(systemctl is-enabled auditd 2>/dev/null || true) rules=$(auditctl -l 2>/dev/null | grep -c . || echo 0)"
    ;;
  *) echo "использование: $0 --apply | --rollback <бэкап> | --status" >&2; exit 2 ;;
esac
