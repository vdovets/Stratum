#!/usr/bin/env bash
# Снимок, сборка и выкладка журнала из текущего worktree.
# Использование: scripts/journal-deploy.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
KEY="${KEY:-$ROOT/ops/ssh/id_ed25519_stratum}"
[ -f "$KEY" ] || KEY="/workspace/ops/ssh/id_ed25519_stratum"
KNOWN="${KNOWN:-$ROOT/ops/ssh/known_hosts}"
[ -f "$KNOWN" ] || KNOWN="/workspace/ops/ssh/known_hosts"
HOST_ROOT="${ROOT/#\/workspace//srv/stratum/volume}"
IMAGE="stratum/journal-tests:1.0"

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

echo "== снимок и сборка: $HOST_ROOT/journal"
ssh_run "cd '$HOST_ROOT/journal' && sudo python3 status.py && sudo python3 kuma.py && sudo python3 build.py"

echo "== og-обложки (Playwright-контейнер)"
if ! ssh_run "sudo docker image inspect '$IMAGE' >/dev/null 2>&1"; then
  echo "== сборка образа $IMAGE"
  ssh_run "sudo docker build -t '$IMAGE' '$HOST_ROOT/infra/journal-tests'"
fi
ssh_run "sudo docker run --rm -v '$HOST_ROOT:/workspace' -w /workspace '$IMAGE' node scripts/journal-og.mjs"

echo "== выкладка на FTP"
ssh_run "sudo python3 - '$HOST_ROOT/journal'" <<'PY'
import os, subprocess, sys
root = sys.argv[1]
env = dict(os.environ)
for line in open('/opt/stacks/dsh/secrets/ftp.env', encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('#') or '=' not in line:
        continue
    k, v = line.split('=', 1)
    k = k.strip()
    if k.startswith('export '):
        k = k[7:]
    env[k] = v.strip()
os.chdir(root)
subprocess.run(['python3', 'deploy.py'], env=env, check=True)
PY
echo "== готово"
