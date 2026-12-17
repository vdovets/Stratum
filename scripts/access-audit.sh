#!/usr/bin/env bash
# Read-only аудит доступа и патчей на хосте stratum (0 ИИ, ничего не меняет).
# Печатает только факты: статусы служб, порты, параметры sshd, СЧЁТЧИКИ ключей
# (не содержимое), число правил auditd, обновления, сроки сертификатов NPM.
# Запуск на хосте (root): bash scripts/access-audit.sh
# Из контейнера: ssh ... -p 2222 'sudo -n bash -s' < scripts/access-audit.sh
set -uo pipefail

section() { echo "== $1 =="; }

section ufw
if command -v ufw >/dev/null 2>&1; then
  ufw status 2>/dev/null | head -12
  echo "ufw_state=$(ufw status 2>/dev/null | head -1 | sed 's/Status: //')"
else
  echo "ufw установлен=no"
fi

section services
for s in fail2ban auditd unattended-upgrades; do
  printf '%s active=%s enabled=%s\n' "$s" "$(systemctl is-active "$s" 2>/dev/null || true)" "$(systemctl is-enabled "$s" 2>/dev/null || true)"
done

section sshd
sshd -T 2>/dev/null | grep -E '^(permitrootlogin|passwordauthentication|pubkeyauthentication|permitemptypasswords|maxauthtries|kbdinteractiveauthentication) ' || echo "sshd -T недоступен"

section authorized_keys
for f in /root/.ssh/authorized_keys /home/agent/.ssh/authorized_keys; do
  if [ -f "$f" ]; then
    printf '%s lines=%s mode=%s\n' "$f" "$(grep -c . "$f")" "$(stat -c %a "$f")"
  else
    echo "$f absent"
  fi
done

section auditd
echo "rules=$(auditctl -l 2>/dev/null | grep -c . || echo 0)"

section fail2ban
fail2ban-client status 2>/dev/null | head -6 || echo "fail2ban-client недоступен"

section unattended
grep -hs -E '^(APT::Periodic::|Unattended-Upgrade::(Automatic-Reboot|Remove))' /etc/apt/apt.conf.d/20auto-upgrades /etc/apt/apt.conf.d/50unattended-upgrades 2>/dev/null | head -10 || true
echo "apt_upgradable=$(apt list --upgradable 2>/dev/null | grep -c upgradable || true)"
echo "security_upgradable=$(apt list --upgradable 2>/dev/null | grep -ci security || true)"
echo "reboot_required=$([ -f /var/run/reboot-required ] && echo yes || echo no)"

section tools
for t in trivy docker-scout; do
  if command -v "$t" >/dev/null 2>&1; then echo "$t yes"; else echo "$t no"; fi
done

section certs
now=$(date +%s)
min_days=""
soon=0
total=0
for f in /opt/stacks/infra/npm/letsencrypt/live/*/fullchain.pem; do
  [ -f "$f" ] || continue
  total=$((total + 1))
  end=$(openssl x509 -enddate -noout -in "$f" 2>/dev/null | cut -d= -f2-)
  endts=$(date -d "$end" +%s 2>/dev/null || echo 0)
  days=$(( (endts - now) / 86400 ))
  [ -z "$min_days" ] || [ "$days" -lt "$min_days" ] && min_days=$days
  [ "$days" -lt 14 ] && soon=$((soon + 1))
done
echo "certs_total=$total min_days=${min_days:-none} expiring_lt14=$soon"
