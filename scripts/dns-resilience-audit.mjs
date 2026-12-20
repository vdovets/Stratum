#!/usr/bin/env node
// Периодический аудит DNS/IP-устойчивости (P2 475, 0 ИИ):
// NPM keepalive/nginx -T, сеть proxy_net, gateway/ufw/DOCKER-USER, публичные хосты (502/504).
// Режимы:
//   node scripts/dns-resilience-audit.mjs [--check|--offline] [--json]  — офлайн: только локальная проверка, без сети и SSH (по умолчанию)
//   node scripts/dns-resilience-audit.mjs --live [--json] [--alert]    — живой аудит: SSH на хост и синтетика публичных хостов
//   --scripts-dir <dir> — каталог скриптов хоста (по умолчанию ./scripts)
// Секреты не печатаются.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HOST = process.env.DNS_AUDIT_HOST || 'agent@82.23.177.216';
const PORT = process.env.DNS_AUDIT_PORT || '2222';
const KEY = process.env.SSH_KEY || '/run/secrets/ssh/id_ed25519_stratum';
const SSH_OPTS = ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=no',
  '-o', 'UserKnownHostsFile=/dev/null', '-o', 'ConnectTimeout=8', '-p', PORT];
const ROOT = process.cwd();

/** Скрипты хоста, без которых живой аудит невозможен (проверяются офлайн). */
export const REQUIRED_HOST_SCRIPTS = ['npm-upstream-keepalive.sh', 'proxy-net-ensure.sh'];

/** Синтетические HTTP-пробы публичных хостов (ожидаемые коды). */
export const SYNTHETIC = [
  { name: 'agents_root', url: 'https://agents.offlinenet.io/', expected: [200, 302, 401] },
  { name: 'core_root', url: 'https://core.offlinenet.io/', expected: [200, 302, 401] },
  { name: 'infra_root', url: 'https://infra.offlinenet.io/', expected: [200, 302, 401] },
  { name: 'plane_health', url: 'https://plane.offlinenet.io/health', expected: [200] },
];

/** Разбор аргументов: по умолчанию офлайн; сеть — только по явному --live. */
export function parseArgs(argv) {
  const out = { mode: 'offline', modeSet: false, json: false, alert: false, scriptsDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') { out.json = true; continue; }
    if (a === '--alert') { out.alert = true; continue; }
    if (a === '--live' || a === '--check' || a === '--offline') {
      const mode = a === '--live' ? 'live' : 'offline';
      if (out.modeSet && out.mode !== mode) return { error: 'несовместимые режимы: --live и --check/--offline' };
      out.mode = mode;
      out.modeSet = true;
      continue;
    }
    if (a === '--scripts-dir') {
      const dir = argv[i + 1];
      if (!dir) return { error: 'нужен путь после --scripts-dir' };
      out.scriptsDir = dir;
      i += 1;
      continue;
    }
    return { error: 'неизвестный аргумент ' + a };
  }
  if (out.alert && out.mode !== 'live') return { error: '--alert работает только с --live' };
  return out;
}

/** Офлайн-режим: только чтение локальных файлов, без сети и SSH. */
export function offlineCheck({ scriptsDir } = {}) {
  const dir = scriptsDir || path.join(ROOT, 'scripts');
  const missing = REQUIRED_HOST_SCRIPTS.filter((name) => {
    const file = path.join(dir, name);
    try { return !fs.existsSync(file) || !fs.statSync(file).isFile(); } catch { return true; }
  });
  const scriptsOk = missing.length === 0;
  const probesOk = Array.isArray(SYNTHETIC) && SYNTHETIC.length > 0
    && SYNTHETIC.every((s) => s && typeof s.url === 'string' && /^https:\/\//.test(s.url)
      && Array.isArray(s.expected) && s.expected.length > 0);
  return {
    ok: scriptsOk && probesOk,
    results: [
      {
        name: 'host_scripts',
        ok: scriptsOk,
        detail: scriptsOk ? `${REQUIRED_HOST_SCRIPTS.length}/${REQUIRED_HOST_SCRIPTS.length} на месте` : `нет: ${missing.join(', ')}`,
      },
      {
        name: 'probe_definitions',
        ok: probesOk,
        detail: probesOk ? `${SYNTHETIC.length} проб описаны` : 'описание синтетических проб неполное',
      },
    ],
  };
}

/** Разбор вывода host-проверки gateway/ufw: UFW active, правила 8099/8410/8411, DOCKER-USER пуст. */
export function parseGatewayUfw(text) {
  const s = String(text || '');
  const sec = (name) => {
    const m = s.match(new RegExp(`==${name}==\\r?\\n([\\s\\S]*?)(?=\\r?\\n==|$)`));
    return m ? m[1] : '';
  };
  const ufw = sec('UFW');
  const dockerUser = sec('DOCKER-USER');
  const listen = sec('LISTEN');
  const missing = [];
  if (!/^Status: active\s*$/m.test(ufw)) missing.push('ufw inactive');
  for (const port of ['8099', '8410', '8411']) {
    const re = new RegExp(`172\\.20\\.0\\.1 ${port}/tcp\\s+ALLOW(?:\\s+IN)?\\s+172\\.20\\.0\\.0/16`);
    if (!re.test(ufw)) missing.push(`ufw allow 172.20.0.1:${port}`);
  }
  const added = dockerUser.split(/\r?\n/).filter((l) => /^-A\s+DOCKER-USER\b/.test(l.trim()));
  if (added.length) missing.push(`DOCKER-USER rules=${added.length}`);
  if (!/-N\s+DOCKER-USER\b/.test(dockerUser)) missing.push('DOCKER-USER chain missing');
  const ufwActive = /^Status: active\s*$/m.test(ufw);
  let rulesCount = 0;
  for (const port of ['8099', '8410', '8411']) {
    const re = new RegExp(`172\\.20\\.0\\.1 ${port}/tcp\\s+ALLOW(?:\\s+IN)?\\s+172\\.20\\.0\\.0/16`);
    if (re.test(ufw)) rulesCount++;
  }
  const requiredListen = ['8099', '8410', '8411', '11434'];
  const presentListen = requiredListen.filter((p) => new RegExp(`172\\.20\\.0\\.1:${p}\\b`).test(listen));
  for (const p of requiredListen) {
    if (!presentListen.includes(p)) missing.push(`listener 172.20.0.1:${p}`);
  }
  const detail = `ufw=${ufwActive ? 'active' : 'inactive'} rules=${rulesCount}/3 docker-user=${added.length ? 'rules=' + added.length : 'empty'} listeners=${presentListen.length}/4`;
  return {
    ok: missing.length === 0,
    detail,
    missing,
    listeners: presentListen.length,
  };
}

/** Оценка синтетических HTTP-проб: 502/504 или неожиданный код — FAIL. */
export function evaluateSynthetic(items) {
  const failures = (items || []).filter((it) =>
    it.status === 502 || it.status === 504 || !Array.isArray(it.expected) || !it.expected.includes(it.status));
  return { ok: failures.length === 0, failures };
}

function sshRun(args, { input, timeout = 60000 } = {}) {
  return execFileSync('ssh', [...SSH_OPTS, HOST, args], {
    input, encoding: 'utf8', timeout, stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function hostScript(scriptName, scriptsDir, mode = '--check') {
  const file = path.join(scriptsDir, scriptName);
  if (!fs.existsSync(file)) return { ok: false, detail: `скрипт не найден: ${file}` };
  try {
    const out = sshRun(`sudo -n bash -s -- ${mode}`, { input: fs.readFileSync(file), timeout: 90000 }).trim();
    const last = out.split(/\r?\n/).filter(Boolean).slice(-1)[0] || '';
    const ok = scriptName === 'npm-upstream-keepalive.sh'
      ? /^ok: /.test(last)
      : /^proxy_net: ok\b/.test(last);
    return { ok, detail: last.slice(0, 300) };
  } catch (e) {
    const detail = String((e.stderr || e.stdout || e.message || e).toString()).trim().split(/\r?\n/).slice(-3).join(' | ').slice(0, 300);
    return { ok: false, detail };
  }
}

function gatewayCheck() {
  try {
    const cmd = "sudo -n bash -c 'echo ==UFW==; ufw status; echo ==DOCKER-USER==; iptables -S DOCKER-USER 2>/dev/null || true; echo ==LISTEN==; ss -ltn 2>/dev/null | grep 172.20.0.1: || true'";
    const parsed = parseGatewayUfw(sshRun(cmd, { timeout: 30000 }));
    return { ok: parsed.ok, detail: parsed.missing.length ? `${parsed.detail}; нет: ${parsed.missing.join(', ')}` : parsed.detail };
  } catch (e) {
    return { ok: false, detail: String(e.message || e).slice(0, 200) };
  }
}

async function syntheticCheck(fetchImpl = fetch) {
  const items = await Promise.all(SYNTHETIC.map(async (s) => {
    try {
      const res = await fetchImpl(s.url, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      return { ...s, status: res.status };
    } catch (e) {
      return { ...s, status: 0, error: String(e.message || e).slice(0, 120) };
    }
  }));
  const ev = evaluateSynthetic(items);
  const bad = ev.failures.map((f) => `${f.name}=${f.status || f.error || 'ERR'}`);
  return { ok: ev.ok, detail: ev.ok ? `4/4 ok` : `fail: ${bad.join(', ')}` };
}

function tgSend(text) {
  const env = fs.readFileSync('/run/secrets/tgbridge.env', 'utf8');
  const line = env.split('\n').map((l) => l.trim()).find((l) => l.startsWith('BOT_TOKEN='));
  if (!line) throw new Error('нет BOT_TOKEN');
  const token = line.slice('BOT_TOKEN='.length);
  const conf = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'host', 'notify.json'), 'utf8'));
  const body = { chat_id: conf.chat, text: text.slice(0, 4000), disable_web_page_preview: true };
  if (conf.thread) body.message_thread_id = conf.thread;
  return fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  }).then(async (r) => { if (!r.ok) throw new Error('telegram HTTP ' + r.status); });
}

async function maybeAlert(results) {
  const stateFile = path.join(ROOT, '.cache', 'dns-resilience', 'alert-state.json');
  let state = { active: false, last: 0 };
  try { state = { ...state, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch { /* первый запуск */ }
  const failed = results.filter((r) => !r.ok);
  const now = Math.floor(Date.now() / 1000);
  let changed = false;
  if (failed.length && !state.active) {
    await tgSend(`⚠️ Stratum · DNS/IP-устойчивость: FAIL\n${failed.map((r) => `${r.name}: ${r.detail}`).join('\n')}`);
    state = { active: true, last: now };
    changed = true;
  } else if (failed.length && state.active && now - Number(state.last || 0) >= 1800) {
    await tgSend(`⚠️ Stratum · DNS/IP-устойчивость всё ещё FAIL\n${failed.map((r) => `${r.name}: ${r.detail}`).join('\n')}`);
    state.last = now;
    changed = true;
  } else if (!failed.length && state.active) {
    await tgSend('✅ Stratum · DNS/IP-устойчивость: снова OK');
    state = { active: false, last: now };
    changed = true;
  }
  if (changed) {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  }
}

function printResults(results, okAll, mode, json) {
  if (json) {
    console.log(JSON.stringify({ mode, ok: okAll, results }, null, 2));
    return;
  }
  for (const r of results) console.log(`${r.ok ? 'OK' : 'FAIL'} ${r.name} — ${r.detail}`);
  console.log(okAll ? `AUDIT OK (${mode})` : `AUDIT FAIL (${mode})`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.error) {
    console.error('ошибка: ' + opts.error);
    process.exitCode = 2;
    return;
  }
  const scriptsDir = opts.scriptsDir ? path.resolve(opts.scriptsDir) : path.join(ROOT, 'scripts');

  if (opts.mode === 'offline') {
    const oc = offlineCheck({ scriptsDir });
    printResults(oc.results, oc.ok, 'offline', opts.json);
    process.exitCode = oc.ok ? 0 : 1;
    return;
  }

  const results = [];
  results.push({ name: 'npm_keepalive', ...hostScript('npm-upstream-keepalive.sh', scriptsDir) });
  results.push({ name: 'proxy_net', ...hostScript('proxy-net-ensure.sh', scriptsDir) });
  results.push({ name: 'gateway_ufw', ...gatewayCheck() });
  results.push({ name: 'synthetic_http', ...(await syntheticCheck()) });

  if (opts.alert) {
    try { await maybeAlert(results); } catch (e) { console.error('alert:', String(e.message || e).slice(0, 200)); }
  }
  const okAll = results.every((r) => r.ok);
  printResults(results, okAll, 'live', opts.json);
  process.exitCode = okAll ? 0 : 1;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  await main();
}
