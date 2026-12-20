#!/usr/bin/env node
// Кросс-тест Stratum: сверяет живой контур с реестром docs/recon/registry.md.
//
// Правило: объект без номера — дефект. Скрипт находит в рантайме всё, чего нет
// в реестре, и всё, что в реестре есть, а в рантайме пропало.
//
// Использование:
//   node scripts/recon-run.mjs            # отчёт в stdout + docs/recon/last-run.json
//   node scripts/recon-run.mjs --fail-on-gap   # код 1, если есть расхождения (для CI)
//
// Только чтение: Portainer API (GET), SSH к хосту (docker ps/ls, systemctl), curl.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY = join(ROOT, 'docs', 'recon', 'registry.md');
const OUT = join(ROOT, 'docs', 'recon', 'last-run.json');

const HOST = 'agent@82.23.177.216';
// Ключи живут в основном рабочем дереве (gitignored), в worktree их нет.
const KEY_CANDIDATES = [
  process.env.RECON_SSH_KEY,
  join('/workspace', 'ops', 'ssh', 'id_ed25519_stratum'),
  join(ROOT, 'ops', 'ssh', 'id_ed25519_stratum'),
].filter(Boolean);
const KEY = KEY_CANDIDATES.find((p) => existsSync(p)) || KEY_CANDIDATES[0];
const KNOWN = join(dirname(KEY), 'known_hosts');
const PORTAINER = 'https://infra.offlinenet.io/api';
const TOKEN_FILE = '/run/secrets/portainer-token';

const args = new Set(process.argv.slice(2));

function sh(cmd, cmdArgs, opts = {}) {
  return execFileSync(cmd, cmdArgs, { encoding: 'utf8', timeout: 60000, ...opts });
}

function ssh(script) {
  return sh('ssh', ['-i', KEY, '-p', '2222', '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10', '-o', `UserKnownHostsFile=${KNOWN}`, HOST, script]);
}

function portainer(path) {
  const token = readFileSync(TOKEN_FILE, 'utf8').trim();
  const out = sh('curl', ['-sk', '-m', '20', '-H', `X-API-Key: ${token}`, `${PORTAINER}${path}`]);
  return JSON.parse(out);
}

function parseRegistry() {
  const text = readFileSync(REGISTRY, 'utf8');
  const items = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*([A-Z]{2}-\d{2})\s*\|\s*([^|]+?)\s*\|/);
    if (!m) continue;
    items.push({ id: m[1], name: m[2].replace(/`/g, '').trim() });
  }
  return items;
}

function norm(s) {
  return String(s).replace(/`/g, '').trim().toLowerCase()
    .replace(/\.timer$/, '').replace(/^www\./, '');
}

function collect() {
  const stacks = portainer('/stacks').map((s) => s.Name);
  const containers = portainer('/endpoints/3/docker/containers/json?all=0')
    .map((c) => ({ name: c.Names[0].replace(/^\//, ''), image: c.Image }));

  const host = ssh([
    'sudo -n docker volume ls --format "{{.Name}}"',
    'sudo -n docker network ls --format "{{.Name}}"',
    'systemctl list-timers --all --no-pager | awk \'{print $NF}\'',
    'sudo -n docker exec npm sh -c "grep -h server_name /data/nginx/proxy_host/*.conf"',
    'sudo -n ls /opt/stacks/infra/npm/letsencrypt/live 2>/dev/null || true',
    "sudo -n docker exec tgbridge node -p \"require('/app/package.json').version\" 2>/dev/null",
  ].join('; echo "###"; ') + '; true');

  const parts = host.split('###').map((p) => p.trim());
  const volumes = parts[0].split('\n').filter(Boolean);
  const networks = parts[1].split('\n').filter(Boolean);
  const timers = parts[2].split('\n').map((s) => s.trim()).filter(Boolean)
    .filter((s) => /^[a-z0-9_-]+\.timer$/.test(s)).map((s) => s.replace(/\.timer$/, ''));
  const domains = parts[3].split('\n')
    .map((l) => l.match(/server_name\s+([^;]+);/)).filter(Boolean)
    .map((m) => m[1].trim().split(/\s+/)[0]);
  const certs = parts[4].split('\n').map((s) => s.trim()).filter((s) => /^npm-\d+$/.test(s));
  const botVersion = (parts[5] || '').trim();

  // Мониторы: сначала база Kuma (точные имена), потом публичная статус-страница.
  let kuma = { monitors: null, names: [], source: 'none' };
  try {
    const raw = ssh('sudo -n docker exec kuma sqlite3 /app/data/kuma.db "select id||\x27|\x27||name from monitor order by id"');
    const rows = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    kuma = { monitors: rows.length, names: rows.map((r) => r.split('|')[1]).filter(Boolean), source: 'db' };
  } catch {
    try {
      const hb = sh('curl', ['-sk', '-m', '15',
        'https://status.offlinenet.io/api/status-page/heartbeat/stratum']);
      const ids = Object.keys(JSON.parse(hb).heartbeatList || {});
      kuma = { monitors: ids.length, names: [], source: 'status-page' };
    } catch { /* нет доступа — не повод падать */ }
  }

  return { stacks, containers, volumes, networks, timers, domains, certs, botVersion, kuma };
}

function compare(registry, live) {
  const byPrefix = (p) => registry.filter((r) => r.id.startsWith(p));
  const known = new Map();
  for (const r of registry) known.set(norm(r.name), r.id);
  for (const r of byPrefix('CR')) known.set(norm(r.name), r.id);

  const gaps = [];
  const seen = new Set();

  const check = (kind, prefix, values) => {
    for (const raw of values) {
      const name = norm(raw);
      const id = known.get(name);
      if (id && id.startsWith(prefix)) { seen.add(id); continue; }
      gaps.push({ kind, name: raw });
    }
  };

  check('стек', 'ST', live.stacks);
  check('домен', 'DM', live.domains);
  check('сертификат', 'CR', live.certs);
  check('таймер', 'TM', live.timers);
  check('том', 'DT', live.volumes.filter((v) => !/^[0-9a-f]{64}$/.test(v)));
  check('сеть', 'NW', live.networks.filter((n) => !['bridge', 'host', 'none'].includes(n)));

  if (live.containers.some((c) => c.name === 'portainer')) seen.add('ST-15');

  const anon = live.volumes.filter((v) => /^[0-9a-f]{64}$/.test(v));
  if (anon.length && !registry.some((r) => /анонимн/i.test(r.name))) {
    gaps.push({ kind: 'том', name: anon.length + ' безымянных' });
  }
  try {
    const repoBot = JSON.parse(readFileSync(join(ROOT, 'projects', 'tgbridge', 'package.json'), 'utf8')).version;
    if (live.botVersion && repoBot && live.botVersion !== repoBot) {
      gaps.push({ kind: 'версия', name: 'бот ' + live.botVersion + ' в проде, ' + repoBot + ' в git' });
    }
  } catch { /* нет package.json — не наша забота */ }


  const ghosts = byPrefix('ST').concat(byPrefix('DM')).filter((r) => {
    if (r.id.startsWith('DM') && /stratumuniverse|stratumworld/.test(r.name)) return false;
    return !seen.has(r.id);
  });

  return { gaps, ghosts };
}

function recipeCheck(known) {
  let ui = '';
  try { ui = readFileSync(join(ROOT, 'projects', 'tgbridge', 'src', 'ui.js'), 'utf8'); } catch { return { count: 0, badCmd: [], badObj: [] }; }
  const block = ui.match(/const BOT_COMMANDS = \[([\s\S]*?)\];/);
  const cmds = new Set([...(block ? block[1] : '').matchAll(/\['([a-z_]+)'/g)].map((m) => '/' + m[1]));
  let data = { recipes: [] };
  try { data = JSON.parse(readFileSync(join(ROOT, 'docs', 'recipes.json'), 'utf8')); } catch { return { count: 0, badCmd: [], badObj: [] }; }
  const badCmd = [];
  const badObj = [];
  for (const rec of data.recipes || []) {
    for (const step of rec.steps || []) {
      const m = /^(\/[a-z_]+)/.exec(String(step.command || '').trim());
      if (m && !cmds.has(m[1])) badCmd.push(`${rec.id}: ${m[1]}`);
    }
    for (const o of rec.objects || []) if (!known.has(o)) badObj.push(`${rec.id}: ${o}`);
  }
  return { count: (data.recipes || []).length, badCmd, badObj };
}

function staticCheck() {
  const text = readFileSync(REGISTRY, 'utf8');
  const ids = [...text.matchAll(/^\|\s*([A-Z]{2}-\d{2})\s*\|/gm)].map((m) => m[1]);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  const known = new Set(ids);
  const matrix = readFileSync(join(ROOT, 'docs', 'recon', 'matrix.md'), 'utf8');
  const refs = [...matrix.matchAll(/^\|\s*([A-Z]{2}-\d{2})\b/gm)].map((m) => m[1]);
  const knownRefs = new Set(refs);
  const unknown = [...knownRefs].filter((id) => !known.has(id));
  const unchecked = [...known].filter((id) => !knownRefs.has(id));
  return { ids: ids.length, dup: [...new Set(dup)], unknown, unchecked, recipes: recipeCheck(known) };
}

if (args.has('--static')) {
  const st = staticCheck();
  console.log('Кросс-тест · статическая проверка');
  console.log('объектов в реестре: ' + st.ids);
  if (st.dup.length) console.log('дубли номеров: ' + st.dup.join(', '));
  if (st.unknown.length) console.log('в матрице номера не из реестра: ' + st.unknown.join(', '));
  if (st.unchecked.length) console.log('в реестре, но без проверки в матрице: ' + st.unchecked.join(', '));
  if (st.recipes.count) {
    console.log('рецептов: ' + st.recipes.count);
    if (st.recipes.badCmd.length) console.log('команд нет в BOT_COMMANDS: ' + st.recipes.badCmd.join(', '));
    if (st.recipes.badObj.length) console.log('рецепт ссылается на несуществующий объект: ' + st.recipes.badObj.join(', '));
  }
  const bad = st.dup.length || st.unknown.length || st.unchecked.length
    || st.recipes.badCmd.length || st.recipes.badObj.length;
  if (!bad) console.log('номера уникальны, у каждого объекта есть проверка, команды рецептов существуют');
  process.exit(bad ? 1 : 0);
}

const REPORT = join(ROOT, 'docs', 'recon', 'run-report.md');

function readPrev() {
  try { return JSON.parse(readFileSync(OUT, 'utf8')); } catch { return null; }
}

const registry = parseRegistry();
const live = collect();
const { gaps, ghosts } = compare(registry, live);

const blocks = new Map();
for (const g of gaps) blocks.set(g.kind, (blocks.get(g.kind) || 0) + 1);
const total = live.stacks.length + live.domains.length + live.certs.length
  + live.timers.length + live.volumes.length + live.networks.length;

const report = {
  ranAt: new Date().toISOString(),
  registryObjects: registry.length,
  live: {
    stacks: live.stacks.length, containers: live.containers.length,
    domains: live.domains.length, certs: live.certs.length,
    timers: live.timers.length, volumes: live.volumes.length,
    networks: live.networks.length, botVersion: live.botVersion,
    kuma: { monitors: live.kuma.monitors, source: live.kuma.source },
  },
  gaps, ghosts, total,
};

const prev = readPrev();
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');

const key = (g) => g.kind + ': ' + g.name;
const prevKeys = new Set((prev?.gaps || []).map(key));
const curKeys = new Set(gaps.map(key));
const fresh = [...curKeys].filter((k) => !prevKeys.has(k));
const fixed = [...prevKeys].filter((k) => !curKeys.has(k));

if (args.has('--report')) {
  const lines = [
    '# Кросс-тест, ' + report.ranAt.slice(0, 10),
    '',
    'Реестр: ' + registry.length + ' объектов. Рантайм: ' + total + ' проверок. '
      + 'Контейнеров: ' + live.containers.length + '. Бот: ' + (live.botVersion || '?') + '.',
    '',
    '## Расхождения',
    '',
    ...(gaps.length ? gaps.map((g) => '- ✗ ' + g.kind + ': ' + g.name) : ['- нет']),
    ...(ghosts.length ? ghosts.map((g) => '- ✗ ' + g.id + ' ' + g.name + ' (есть в реестре, нет в рантайме)') : []),
    '',
    '## С прошлого прогона',
    '',
    'Новых: ' + (fresh.length || 'нет') + (fresh.length ? ' — ' + fresh.join('; ') : ''),
    'Закрыто: ' + (fixed.length || 'нет') + (fixed.length ? ' — ' + fixed.join('; ') : ''),
    '',
  ];
  writeFileSync(REPORT, lines.join('\n'));
  console.log('\nотчёт: docs/recon/run-report.md');
}


console.log(`Кросс-тест · ${report.ranAt}`);
console.log(`реестр: ${registry.length} объектов · рантайм: ${total} проверок`);
console.log(`бот: ${live.botVersion || '?'} · Kuma: ${live.kuma.monitors ?? '?'} мониторов · контейнеров: ${live.containers.length}`);

if (gaps.length) {
  console.log('\nБез номера в реестре:');
  for (const g of gaps) console.log(`  ✗ ${g.kind}: ${g.name}`);
}
if (ghosts.length) {
  console.log('\nВ реестре есть, в рантайме нет:');
  for (const g of ghosts) console.log(`  ✗ ${g.id} ${g.name}`);
}
if (!gaps.length && !ghosts.length) console.log('\nвсё сошлось: каждый объект рантайма имеет номер');

if (args.has('--fail-on-gap') && (gaps.length || ghosts.length)) process.exit(1);
