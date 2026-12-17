#!/usr/bin/env node
/**
 * tune-wave-d2-ollama.mjs — волна D2 (2026-12-17): Ollama OLLAMA_KEEP_ALIVE 10m -> 2m.
 *
 * Безопасный цикл: экспорт текущего стека в бэкап → новый compose → проверка YAML на хосте →
 * baseline → deploy через Portainer (пересоздаёт только ollama, модели в томе сохраняются) →
 * ожидание /api/tags 200 и проверка env → при ошибке авто-откат на бэкап-стек.
 * OLLAMA_FLASH_ATTENTION не включаем: на CPU-хосте не проверено, риск ненужный.
 *
 * Запуск: node scripts/tune-wave-d2-ollama.mjs --apply|--rollback|--status
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const PORT = '2222';
const STATE_DIR = '/workspace/.tmp/optimization';
const STATE_FILE = join(STATE_DIR, 'wave-d2-state.json');
const mode = process.argv[2] || '--status';
mkdirSync(STATE_DIR, { recursive: true });

function sshRun(script, timeout = 180000) {
  const r = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=6', '-p', PORT, HOST, 'sudo -n bash -s'],
    { input: script, encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { rc: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
function ps(args, timeout = 150000) {
  const r = spawnSync('node', args, { cwd: '/workspace', encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { rc: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
function waitOllama() {
  return sshRun(`
OK=0
for i in $(seq 1 45); do
  code=$(curl -s -o /tmp/ollama-tags.out -w '%{http_code}' --max-time 3 http://172.20.0.1:11434/api/tags 2>/dev/null || true)
  if [ "$code" = "200" ] && grep -q '"name"' /tmp/ollama-tags.out 2>/dev/null; then OK=1; echo "ollama_ready_try=$i"; break; fi
  sleep 2
done
if [ "$OK" != 1 ]; then echo "OLLAMA_NOT_READY"; exit 7; fi
echo "env_keep_alive=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' ollama | grep '^OLLAMA_KEEP_ALIVE=' || true)"
echo "state=$(docker inspect -f '{{.State.Status}}' ollama) started=$(docker inspect -f '{{.State.StartedAt}}' ollama)"
echo "tags_bytes=$(wc -c < /tmp/ollama-tags.out)"
`, 140000);
}
const measureScript = `
set -u
echo "DATE=$(date -u +%FT%TZ)"
echo "MEM_AVAIL=$(free -m | awk '/^Mem:/{print $7}')"
echo "MEM_USED=$(free -m | awk '/^Mem:/{print $3}')"
echo "SWAP_USED=$(free -m | awk '/^Swap:/{print $3}')"
echo "LOAD=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "RUNNING=$(docker ps -q | wc -l)"
echo "RESTARTING=$(docker ps -q --filter status=restarting | wc -l)"
echo "UNHEALTHY=$(docker ps -q --filter health=unhealthy | wc -l)"
echo "OLLAMA_STARTED=$(docker inspect -f '{{.State.StartedAt}}' ollama 2>/dev/null)"
echo "OLLAMA_KEEP=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' ollama 2>/dev/null | grep '^OLLAMA_KEEP_ALIVE=' || true)"
echo "OLLAMA_MEM=$(docker stats --no-stream --format '{{.MemUsage}}' ollama 2>/dev/null | tr -d ' ')"
echo "OLLAMA_HTTP=$(curl -s -o /tmp/ollama-tags-m.out -w '%{http_code}' --max-time 5 http://172.20.0.1:11434/api/tags 2>/dev/null || true)"
echo "OLLAMA_TAGS_BYTES=$(wc -c < /tmp/ollama-tags-m.out 2>/dev/null || echo 0)"
for d in agents.offlinenet.io plane.offlinenet.io; do
  printf 'HTTP_%s=%s\\n' "$(echo "$d" | tr '.' '_')" "$(curl -sk --resolve $d:443:127.0.0.1 -o /dev/null -w '%{http_code} %{time_total}' --max-time 8 https://$d/ 2>/dev/null || true)"
done
SSE=$(mktemp)
curl -sk -N --resolve agents.offlinenet.io:443:127.0.0.1 --max-time 5 -o "$SSE" https://agents.offlinenet.io/plugins/events >/dev/null 2>&1 || true
echo "SSE_BYTES=$(wc -c < "$SSE")"
rm -f "$SSE"
`;

const parse = (s) => Object.fromEntries(s.split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));

if (mode === '--status') {
  const r = sshRun(measureScript);
  console.log(r.out + (r.err ? '\n' + r.err : ''));
  if (existsSync(STATE_FILE)) console.log('last state:', readFileSync(STATE_FILE, 'utf8'));
  process.exit(0);
}
if (mode === '--rollback') {
  if (!existsSync(STATE_FILE)) { console.error('нет state-файла wave-d2'); process.exit(2); }
  const st = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const d = ps(['scripts/portainer-stack.mjs', 'deploy', 'ollama', join(st.backupDir, 'compose.yml')]);
  console.log(d.out + (d.err ? '\n' + d.err : ''));
  if (d.rc !== 0) process.exit(d.rc || 2);
  const w = waitOllama();
  console.log(w.out + (w.err ? '\n' + w.err : ''));
  if (w.rc !== 0) process.exit(w.rc);
  // вернуть и repo-файл
  if (existsSync(join(st.backupDir, 'compose.yml'))) writeFileSync('/workspace/infra/ollama/docker-compose.yml', readFileSync(join(st.backupDir, 'compose.yml'), 'utf8'));
  console.log('ROLLBACK_OK (Ollama keep_alive возвращён)');
  process.exit(0);
}
if (mode !== '--apply') { console.error('usage: --apply|--rollback|--status'); process.exit(2); }

const stamp = `wave-d2-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z')}`;
const backupDir = `/workspace/inbox/backups/${stamp}-ollama`;
mkdirSync(backupDir, { recursive: true, mode: 0o700 });

// 1) Экспорт текущего стека (Portainer — источник истины) в бэкап
const exp = ps(['scripts/portainer-stack.mjs', 'export', 'ollama', backupDir]);
console.log(exp.out + (exp.err ? '\n' + exp.err : ''));
if (exp.rc !== 0) process.exit(exp.rc || 2);
const oldCompose = readFileSync(join(backupDir, 'compose.yml'), 'utf8');
if (!oldCompose.includes('services:')) { console.error('пустой экспорт compose'); process.exit(2); }

// 2) Новый compose: keep_alive 10m -> 2m (с комментарием). Если уже 2m — идемпотентно.
let newCompose;
if (/OLLAMA_KEEP_ALIVE:\s*2m/.test(oldCompose)) {
  newCompose = oldCompose;
} else if (/OLLAMA_KEEP_ALIVE:\s*10m/.test(oldCompose)) {
  newCompose = oldCompose.replace(/^(\s*)OLLAMA_KEEP_ALIVE:\s*10m\s*$/m,
    '$1# Держим модель в RAM 2 минуты: память возвращается между запросами (второе мнение 17.12).\n$1OLLAMA_KEEP_ALIVE: 2m');
} else {
  console.error('не найден OLLAMA_KEEP_ALIVE: 10m в compose'); process.exit(2);
}
const newPath = join(STATE_DIR, 'ollama-wave-d2.yml');
writeFileSync(newPath, newCompose, { mode: 0o600 });
chmodSync(newPath, 0o600);
// rollback-команда рядом с бэкапом
writeFileSync(join(backupDir, 'rollback.sh'),
  `#!/bin/sh\n# Откат wave-d2 (Ollama keep_alive): пересоздать стек из бэкапа\ncd /workspace && node scripts/portainer-stack.mjs deploy ollama inbox/backups/${stamp}-ollama/compose.yml\n`, { mode: 0o700 });

// 3) Валидация YAML на хосте (compose config -q)
const hostCompose = `/srv/stratum/volume/.tmp/optimization/ollama-wave-d2.yml`;
const val = sshRun(`test -f ${hostCompose} && docker compose -f ${hostCompose} config -q && echo compose_config_ok`, 60000);
console.log(val.out + (val.err ? '\n' + val.err : ''));
if (val.rc !== 0) { console.error('валидация compose не прошла — отменяю'); process.exit(3); }

// 4) baseline
console.log('\n=== BASELINE ===');
const before = sshRun(measureScript);
console.log(before.out + (before.err ? '\n' + before.err : ''));
const b = parse(before.out);

// 5) deploy + ожидание + проверки; при ошибке — откат
console.log(`\n=== APPLY (${stamp}) ===`);
let applied = ps(['scripts/portainer-stack.mjs', 'deploy', 'ollama', newPath]);
console.log(applied.out + (applied.err ? '\n' + applied.err : ''));
let healthy = applied.rc === 0;
let w = null;
if (healthy) {
  w = waitOllama();
  console.log(w.out + (w.err ? '\n' + w.err : ''));
  healthy = w.rc === 0 && /env_keep_alive=OLLAMA_KEEP_ALIVE=2m/.test(w.out);
}
if (!healthy) {
  console.error('ПРОВАЛ применения/проверки Ollama — авто-откат на бэкап');
  const d = ps(['scripts/portainer-stack.mjs', 'deploy', 'ollama', join(backupDir, 'compose.yml')]);
  console.log(d.out + (d.err ? '\n' + d.err : ''));
  const w2 = waitOllama();
  console.log(w2.out + (w2.err ? '\n' + w2.err : ''));
  process.exit(5);
}

// 6) repo-синхронизация рабочей копии
writeFileSync('/workspace/infra/ollama/docker-compose.yml', newCompose, { mode: 0o644 });

// 7) после + сравнение
console.log('\n=== AFTER ===');
const after = sshRun(measureScript);
console.log(after.out + (after.err ? '\n' + after.err : ''));
const a = parse(after.out);
console.log('\n=== COMPARE ===');
for (const k of ['MEM_AVAIL','MEM_USED','SWAP_USED','LOAD','RUNNING','RESTARTING','UNHEALTHY','OLLAMA_KEEP','OLLAMA_MEM','OLLAMA_HTTP','OLLAMA_TAGS_BYTES','HTTP_agents_offlinenet_io','HTTP_plane_offlinenet_io','SSE_BYTES']) {
  console.log(`${k}\n  до:    ${b[k] ?? '?'}\n  после: ${a[k] ?? '?'}`);
}
const report = { stamp, backupDir, compose: newPath, appliedAt: new Date().toISOString(), rollback: join(backupDir, 'rollback.sh'), before: b, after: a };
writeFileSync(join(STATE_DIR, `wave-d2-${stamp}.json`), JSON.stringify(report, null, 2));
writeFileSync(STATE_FILE, JSON.stringify({ stamp, backupDir, compose: newPath, appliedAt: new Date().toISOString() }, null, 2));
console.log(`\nOK: волна D2 (Ollama keep_alive=2m) применена. Отчёт: ${join(STATE_DIR, `wave-d2-${stamp}.json`)}`);
console.log(`Откат: node scripts/tune-wave-d2-ollama.mjs --rollback`);
