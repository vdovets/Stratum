#!/usr/bin/env node
// Волна G: после переноса лимитов в compose (волна F) упрощаем runtime-таймер:
// оставляем только portainer (standalone) + Valkey/RabbitMQ runtime-настройки.
// Использование: node scripts/tune-wave-g-trim-timer.mjs --status|--apply|--rollback
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const OUT = '/workspace/.tmp/optimization';
const STATE = path.join(OUT, 'wave-g-state.json');
fs.mkdirSync(OUT, { recursive: true });

function ssh(script, timeout = 120000) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
    { input: script, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

const NEW_SCRIPT = `#!/bin/bash
# stratum-opt-runtime.sh — остаточная персистентность runtime-настроек (волна G, 2026-12-17).
# Лимиты памяти/swap 39 контейнеров перенесены в compose/Portainer (волна F);
# здесь только portainer (standalone, не в стеке) и runtime-настройки Valkey/RabbitMQ.
# Запускается systemd-таймером stratum-opt-runtime.timer (при загрузке и каждые 5 минут).
set -u
LOG=/var/log/stratum-opt-runtime.log
log() { printf '%s %s\\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG" 2>/dev/null || true; }
LIMITS=$(cat <<'LIMEOF'
portainer 536870912 805306368
LIMEOF
)
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  while read -r name mem total; do
    [ -n "$name" ] || continue
    if docker inspect "$name" >/dev/null 2>&1; then
      cm=$(docker inspect -f '{{.HostConfig.Memory}}' "$name" 2>/dev/null || echo ?)
      cs=$(docker inspect -f '{{.HostConfig.MemorySwap}}' "$name" 2>/dev/null || echo ?)
      if [ "$cm" != "$mem" ] || [ "$cs" != "$total" ]; then
        if docker update --memory "$mem" --memory-swap "$total" "$name" >/dev/null 2>&1; then
          log "limit restored: $name -> $mem/$total"
        fi
      fi
    fi
  done <<< "$LIMITS"
  if docker inspect plane-plane-redis-1 >/dev/null 2>&1; then
    vm=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory 2>/dev/null | tail -1)
    vp=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy 2>/dev/null | tail -1)
    if [ "$vm" != "209715200" ]; then docker exec plane-plane-redis-1 valkey-cli CONFIG SET maxmemory 209715200 >/dev/null 2>&1 && log "valkey maxmemory restored"; fi
    if [ "$vp" != "allkeys-lru" ]; then docker exec plane-plane-redis-1 valkey-cli CONFIG SET maxmemory-policy allkeys-lru >/dev/null 2>&1 && log "valkey policy restored"; fi
  fi
  if docker inspect plane-plane-mq-1 >/dev/null 2>&1; then
    line=$(docker exec plane-plane-mq-1 rabbitmqctl status 2>/dev/null | grep -m1 'Memory high watermark setting' || true)
    case "$line" in
      *0.6291*) ;;
      *) if docker exec plane-plane-mq-1 rabbitmqctl set_vm_memory_high_watermark absolute 600MiB >/dev/null 2>&1; then log "rabbitmq watermark restored"; fi ;;
    esac
  fi
fi
exit 0
`;

const CHECK = `set -u
echo "timer=$(systemctl is-active stratum-opt-runtime.timer 2>/dev/null)"
echo "portainer_mem=$(docker inspect -f '{{.HostConfig.Memory}}' portainer 2>/dev/null)"
echo "portainer_swap=$(docker inspect -f '{{.HostConfig.MemorySwap}}' portainer 2>/dev/null)"
echo "valkey_maxmemory=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory 2>/dev/null | tail -1)"
echo "valkey_policy=$(docker exec plane-plane-redis-1 valkey-cli CONFIG GET maxmemory-policy 2>/dev/null | tail -1)"
echo "rabbit_wm=$(docker exec plane-plane-mq-1 rabbitmqctl status 2>/dev/null | grep -m1 'Memory high watermark setting' | tr -d '\\n')"
echo "running=$(docker ps -q | wc -l) restarting=$(docker ps -q --filter status=restarting | wc -l) unhealthy=$(docker ps -q --filter health=unhealthy | wc -l)"
echo "nginx_test=$(docker exec npm nginx -t 2>&1 | tail -1)"
`;

function status() { console.log(ssh(CHECK).trim()); }

function apply() {
  const stamp = `wave-g-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
  const b = `/root/stratum-opt-backup/${stamp}`;
  const b64 = Buffer.from(NEW_SCRIPT, 'utf8').toString('base64');
  const script = `set -euo pipefail
umask 077
mkdir -p ${b}; chmod 700 ${b}
cp -a /usr/local/bin/stratum-opt-runtime.sh ${b}/stratum-opt-runtime.sh.before
base64 -d > ${b}/stratum-opt-runtime.sh.new <<'B64'
${b64}
B64
chmod 755 ${b}/stratum-opt-runtime.sh.new
bash -n ${b}/stratum-opt-runtime.sh.new
install -m 755 ${b}/stratum-opt-runtime.sh.new /usr/local/bin/stratum-opt-runtime.sh
systemctl daemon-reload
systemctl restart stratum-opt-runtime.timer
systemctl start stratum-opt-runtime.service
echo APPLIED
`;
  console.log(ssh(script).trim());
  const st = ssh(CHECK).trim();
  const state = { stamp, backup: b, at: new Date().toISOString(), status: st };
  fs.writeFileSync(STATE, JSON.stringify({ stamp, backup: b, at: state.at }, null, 2));
  fs.writeFileSync(path.join(OUT, `wave-g-${stamp}.json`), JSON.stringify({ wave: 'g', mode: 'apply', ...state }, null, 2));
  console.log(st);
}

function rollback() {
  if (!fs.existsSync(STATE)) throw new Error('no state');
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const out = ssh(`set -euo pipefail
install -m 755 ${st.backup}/stratum-opt-runtime.sh.before /usr/local/bin/stratum-opt-runtime.sh
systemctl restart stratum-opt-runtime.timer
systemctl start stratum-opt-runtime.service
echo ROLLED_BACK
`);
  console.log(out.trim());
  console.log(ssh(CHECK).trim());
  fs.writeFileSync(path.join(OUT, `wave-g-rollback-${st.stamp}.json`), JSON.stringify({ wave: 'g', mode: 'rollback', stamp: st.stamp, at: new Date().toISOString(), status: ssh(CHECK).trim() }, null, 2));
}

try {
  const mode = process.argv[2] || '--status';
  if (mode === '--status') status();
  else if (mode === '--apply') apply();
  else if (mode === '--rollback') rollback();
  else throw new Error('usage: --status|--apply|--rollback');
} catch (e) { console.error('ERROR:', String(e.message || e).slice(0, 500)); process.exit(1); }
