#!/usr/bin/env bash
# Firewall rules for the laptop bridge. Only the docker subnet may talk to the
# two tunneled ports; nothing is exposed to the internet.
#
# Idempotent: ufw skips rules that already exist. Mirrors the existing precedent
# for ops-runner (172.20.0.1 8099/tcp ALLOW 172.20.0.0/16).
set -euo pipefail

BRIDGE_IP=172.20.0.1
DOCKER_NET=172.20.0.0/16
MCP_PORT=${MCP_PORT:-8410}
SSH_BACK_PORT=${SSH_BACK_PORT:-8411}

if [[ $EUID -ne 0 ]]; then
  echo "run as root" >&2
  exit 2
fi

for port in "$MCP_PORT" "$SSH_BACK_PORT"; do
  ufw allow from "$DOCKER_NET" to "$BRIDGE_IP" port "$port" proto tcp comment "dsh laptop bridge $port"
done

ufw --force reload >/dev/null
echo "ok: ufw allows $DOCKER_NET -> $BRIDGE_IP tcp/$MCP_PORT,$SSH_BACK_PORT"
ufw status | grep -E "$MCP_PORT|$SSH_BACK_PORT" || true
