#!/usr/bin/env bash
# Firewall for Xray VLESS+REALITY: open or close 8443/tcp on the host stratum.
#
# Run on the host (as root) after the owner's "yes":
#   ssh -p 2222 -i ops/ssh/id_ed25519_stratum agent@82.23.177.216 \
#     'sudo -n bash -s' < infra/x-ui/host/ufw-xray-port.sh
# Rollback (same path, only the rule is removed):
#   ... 'sudo -n bash -s -- --delete' < infra/x-ui/host/ufw-xray-port.sh
#
# Idempotent: ufw skips an existing identical rule; --delete ignores a missing one.
set -euo pipefail

PORT=${XRAY_PORT:-8443}
ACTION=allow
[[ "${1:-}" == "--delete" ]] && ACTION=delete

if [[ $EUID -ne 0 ]]; then
  echo "run as root" >&2
  exit 2
fi

if [[ $ACTION == delete ]]; then
  ufw --force delete allow "$PORT/tcp" >/dev/null 2>&1 || true
else
  ufw allow "$PORT/tcp" comment "x-ui xray $PORT"
fi
ufw --force reload >/dev/null

if ufw status | grep -Eq "^$PORT/tcp[[:space:]]+ALLOW"; then
  [[ $ACTION == allow ]] || { echo "still open: $PORT/tcp" >&2; exit 1; }
  echo "ok: ufw allows $PORT/tcp"
else
  [[ $ACTION == delete ]] || { echo "not opened: $PORT/tcp" >&2; exit 1; }
  echo "ok: ufw rule $PORT/tcp removed"
fi
ufw status | grep -E "(^| )$PORT(/tcp)?" || true
