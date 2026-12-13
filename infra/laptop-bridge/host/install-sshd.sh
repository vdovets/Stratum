#!/usr/bin/env bash
# Install the sshd drop-in that allows a client to pick the bind address of a
# reverse tunnel. Idempotent: a rerun re-writes the same file and does nothing
# else. Any failure restores the previous state and exits non-zero.
#
# Run on the host (as root), normally through:
#   ssh ... agent@172.20.0.1 'sudo -n bash -s' < infra/laptop-bridge/host/install-sshd.sh
set -euo pipefail

DROPIN=/etc/ssh/sshd_config.d/90-tunnel-gatewayports.conf
WANT='GatewayPorts clientspecified'
BACKUP=/var/backups/sshd-gatewayports-$(date +%Y%m%d-%H%M%S)

if [[ $EUID -ne 0 ]]; then
  echo "run as root" >&2
  exit 2
fi

had_dropin=0
[[ -f $DROPIN ]] && had_dropin=1
[[ $had_dropin -eq 1 ]] && cp -a "$DROPIN" "$BACKUP"

rollback() {
  if [[ $had_dropin -eq 1 ]]; then cp -a "$BACKUP" "$DROPIN"; else rm -f "$DROPIN"; fi
  sshd -t || true
  systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
  echo "rollback: drop-in restored" >&2
}

# Пишем во временный файл и переименовываем атомарно: живой drop-in не должен
# остаться обрезанным, если запись упадёт посередине (`set -e` вышел бы без отката).
tmp=$(mktemp "${DROPIN}.XXXXXX")
printf '# managed by infra/laptop-bridge/host/install-sshd.sh\n%s\n' "$WANT" > "$tmp"
chmod 644 "$tmp"
mv -f "$tmp" "$DROPIN"

if ! sshd -t; then
  echo "sshd -t rejected the drop-in" >&2
  rollback
  exit 1
fi

systemctl reload ssh 2>/dev/null || systemctl reload sshd

effective=$(sshd -T | awk '$1=="gatewayports"{print $2}')
if [[ $effective != "clientspecified" ]]; then
  echo "gatewayports is '$effective', expected 'clientspecified'" >&2
  rollback
  exit 1
fi

echo "ok: GatewayPorts clientspecified"
echo "drop-in: $DROPIN"
