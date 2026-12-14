#!/usr/bin/env bash
# Laptop side of the bridge: one reverse SSH session carries two forwards.
#
#   MCP  -> host 172.20.0.1:8410  ->  laptop 127.0.0.1:8410  (Perplexity sensor)
#   SSH  -> host 172.20.0.1:8411  ->  laptop 127.0.0.1:22    (agent keeps house)
#
# Nothing is exposed to the internet: both listeners sit on the docker bridge
# address and ufw allows them only from 172.20.0.0/16.
#
# Usage:
#   bash infra/laptop-bridge/laptop/tunnel.sh           # print the one line
#   bash infra/laptop-bridge/laptop/tunnel.sh --run     # run it in the foreground
#   bash infra/laptop-bridge/laptop/tunnel.sh --check   # explain what is missing
set -euo pipefail

SERVER_HOST=${SERVER_HOST:-82.23.177.216}
SERVER_PORT=${SERVER_PORT:-2222}
SERVER_USER=${SERVER_USER:-agent}
IDENTITY=${IDENTITY:-$HOME/.ssh/id_ed25519_hostkey_de}
BRIDGE_IP=${BRIDGE_IP:-172.20.0.1}
MCP_PORT=${MCP_PORT:-8410}
SSH_BACK_PORT=${SSH_BACK_PORT:-8411}
LOCAL_MCP_PORT=${LOCAL_MCP_PORT:-8000}
LOCAL_SSH_PORT=${LOCAL_SSH_PORT:-22}

compose() {
  local keepalive
  if command -v autossh >/dev/null 2>&1; then
    keepalive="autossh -M 0"
  else
    keepalive="ssh"
  fi
  cat <<EOF
$keepalive -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=accept-new -R $BRIDGE_IP:$MCP_PORT:127.0.0.1:$LOCAL_MCP_PORT -R $BRIDGE_IP:$SSH_BACK_PORT:127.0.0.1:$LOCAL_SSH_PORT -i $IDENTITY -p $SERVER_PORT $SERVER_USER@$SERVER_HOST
EOF
}

check() {
  local rc=0
  if [[ ! -f $IDENTITY ]]; then echo "нет ключа: $IDENTITY" >&2; rc=1; fi
  if ! command -v ssh >/dev/null 2>&1; then echo "нет ssh на ноутбуке" >&2; rc=1; fi
  if ! ss -lnt 2>/dev/null | grep -q ":$LOCAL_MCP_PORT "; then
    echo "внимание: локально на :$LOCAL_MCP_PORT никто не слушает — туннель поднимется, но MCP за ним молчит" >&2
  fi
  if ! ss -lnt 2>/dev/null | grep -q ":$LOCAL_SSH_PORT "; then
    echo "внимание: sshd ноутбука не слушает :$LOCAL_SSH_PORT — обратного доступа не будет" >&2
  fi
  return $rc
}

case ${1:-} in
  --run)
    check || true
    exec $(compose)
    ;;
  --check)
    check
    ;;
  *)
    compose
    ;;
esac
