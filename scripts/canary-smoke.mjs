#!/usr/bin/env node
// Canary/smoke после выкладки (0 ИИ): public-эндпоинты + health прода и staging.
// Staging = tgbridge-test (отдельный бот/стек), прод = tgbridge.
// Запуск: node scripts/canary-smoke.mjs [--json]
// Ключ SSH читается с диска, секреты не печатаются; при FAIL — exit 1.
import { execFileSync } from 'node:child_process';

const KEY = '/run/secrets/ssh/id_ed25519_stratum';
const HOST = 'agent@82.23.177.216';
const JSON_OUT = process.argv.includes('--json');
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail: detail || '' });
}
async function httpCheck(name, url, expected) {
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    const ok = expected.includes(res.status);
    let detail = String(res.status);
    if (ok && url.endsWith('/health')) {
      const body = await res.text();
      try { const j = JSON.parse(body); detail += ' ' + JSON.stringify({ ok: j.ok, version: j.version }); if (!j.ok) check(name + ':body', false, 'ok=false'); } catch { detail += ' non-json'; }
    }
    check(name, ok, detail);
  } catch (e) { check(name, false, String(e.message || e).slice(0, 120)); }
}
function hostHealth(name, container) {
  try {
    const out = execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
      '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', '2222', HOST, 'sudo -n bash -s'],
      { input: `set -u\ndocker exec ${container} node -e "fetch('http://127.0.0.1:8098/health').then(r=>r.text()).then(t=>console.log(t)).catch(e=>console.log('ERR '+e.message))" 2>/dev/null\n`,
        encoding: 'utf8', timeout: 30000 }).trim();
    let j = null;
    try { j = JSON.parse(out); } catch { /* ignore */ }
    check(name, Boolean(j && j.ok === true && j.version), j ? `ok=${j.ok} version=${j.version}` : (out || 'нет ответа').slice(0, 120));
    return j || null;
  } catch (e) { check(name, false, String(e.message || e).slice(0, 120)); return null; }
}

await Promise.all([
  httpCheck('agents_root', 'https://agents.offlinenet.io/', [200, 302, 401]),
  httpCheck('core_root', 'https://core.offlinenet.io/', [200, 302, 401]),
  httpCheck('infra_root', 'https://infra.offlinenet.io/', [200, 302, 401]),
  httpCheck('plane_health', 'https://plane.offlinenet.io/health', [200]),
]);
const prod = hostHealth('prod_tgbridge_health', 'tgbridge');
const test = hostHealth('staging_tgbridge_health', 'tgbridge-test');
if (prod && test && prod.version !== test.version) {
  check('canary_versions_match', false, `prod=${prod.version} staging=${test.version}`);
} else if (prod && test) {
  check('canary_versions_match', true, `version=${prod.version}`);
}

const failed = results.filter((r) => !r.ok);
if (JSON_OUT) console.log(JSON.stringify({ ok: failed.length === 0, results }, null, 2));
else {
  for (const r of results) console.log(`${r.ok ? 'OK' : 'FAIL'} ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
  console.log(failed.length ? `SMOKE FAIL (${failed.length})` : 'SMOKE OK');
}
process.exitCode = failed.length ? 1 : 0;
