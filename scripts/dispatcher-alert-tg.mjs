#!/usr/bin/env node
// Telegram-алерты диспетчерской (0 ИИ). Запускается из host-таймера:
//   docker exec dsh node /workspace/scripts/dispatcher-alert-tg.mjs
// Читает /workspace/.cache/dispatcher/status.json (пишет host-сборщик), шлёт только
// новые/эскалированные алерты в тему «Хост» (docs/host/notify.json), с кулдауном
// и уведомлением о снятии. Токен — из /run/secrets/tgbridge.env, не печатается.
// Режимы: (по умолчанию) отправить; --dry — показать план без отправки; --test — тестовое сообщение.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATUS = path.join(ROOT, '.cache', 'dispatcher', 'status.json');
const STATE = path.join(ROOT, '.cache', 'dispatcher', 'alert-state.json');
const NOTIFY = path.join(ROOT, 'docs', 'host', 'notify.json');
const TOKEN_FILE = '/run/secrets/tgbridge.env';
const COOLDOWN = { critical: 3600, warning: 14400 };
const DRY = process.argv.includes('--dry');
const TEST = process.argv.includes('--test');

function readJson(file, def) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; }
}
function readToken() {
  const env = fs.readFileSync(TOKEN_FILE, 'utf8');
  const line = env.split('\n').map((l) => l.trim()).find((l) => l.startsWith('BOT_TOKEN='));
  if (!line) throw new Error('нет BOT_TOKEN в ' + TOKEN_FILE);
  return line.slice(10);
}
function saveState(st) {
  try {
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    const tmp = STATE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(st, null, 2));
    fs.renameSync(tmp, STATE);
  } catch (e) { console.error('state write:', String(e.message || e).slice(0, 120)); }
}
function fmtGiB(bytes) { return bytes === null || bytes === undefined ? '—' : (Number(bytes) / 1073741824).toFixed(2) + ' GiB'; }
function psi60(d) {
  try { return d.psi.memory.some.avg60; } catch { return null; }
}
function alertText(d, a) {
  return `⚠️ Stratum · ${a.code || 'alert'} (${a.severity || 'warning'})\n${a.message || ''}\n${d.ts_msk || d.ts || ''} · running ${d.containers?.running ?? '—'}, swap ${fmtGiB(d.swap?.used)}, PSI MEM avg60 ${psi60(d) ?? '—'}%`;
}
async function send(text) {
  const token = readToken();
  const conf = readJson(NOTIFY, {});
  if (!conf.chat) throw new Error('нет chat в docs/host/notify.json');
  const body = { chat_id: conf.chat, text: text.slice(0, 4000), disable_web_page_preview: true };
  if (conf.thread) body.message_thread_id = conf.thread;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error('telegram HTTP ' + res.status + ': ' + txt.slice(0, 120).replace(/bot[0-9]+:[A-Za-z0-9_-]+/g, 'bot<token>'));
}

async function main() {
  const d = readJson(STATUS, null);
  if (TEST) {
    const n = d && Array.isArray(d.alerts) ? d.alerts.length : 0;
    const text = `✅ Диспетчерская Stratum: Telegram-алерты подключены. Активных алертов сейчас: ${n}${n ? ' — ' + d.alerts.map((a) => a.code).join(', ') : ''}.`;
    if (DRY) { console.log('test(dry):', text); return; }
    await send(text);
    console.log('telegram test sent');
    return;
  }
  if (!d) { console.log('status.json ещё нет — пропуск'); return; }
  const alerts = Array.isArray(d.alerts) ? d.alerts : [];
  const now = Math.floor(Date.now() / 1000);
  const st = readJson(STATE, { active: {} });
  if (!st.active || typeof st.active !== 'object') st.active = {};
  const prev = st.active;
  const next = {};
  const currentCodes = new Set();
  let sent = 0;
  for (const a of alerts) {
    const code = a.code || 'alert';
    currentCodes.add(code);
    const sev = a.severity === 'critical' ? 'critical' : 'warning';
    const p = prev[code] || null;
    const cooldown = COOLDOWN[sev] || 14400;
    const escalate = p && p.severity === 'warning' && sev === 'critical';
    const due = !p || !p.notified || escalate || (now - (p.lastSent || 0) >= cooldown);
    if (due) {
      const text = alertText(d, a);
      if (DRY) console.log('[dry] отправить:', text.replace(/\n/g, ' | '));
      else { await send(text); sent++; }
      next[code] = { severity: sev, lastSent: now, notified: true, message: a.message || '' };
    } else {
      next[code] = { ...p, severity: sev, message: a.message || '' };
    }
  }
  const recovered = Object.keys(prev).filter((c) => !currentCodes.has(c) && prev[c].notified);
  for (const code of recovered) {
    const text = `✅ Stratum · алерт снят: ${code} (${prev[code].message || ''})`;
    if (DRY) console.log('[dry] отправить:', text);
    else { await send(text); sent++; }
  }
  if (!DRY) {
    saveState({ active: next, updated: new Date().toISOString() });
    console.log(`alerts=${alerts.length} new_sent=${sent} recovered=${recovered.length}`);
  }
}

try { await main(); } catch (e) { console.error('dispatcher-alert:', String(e.message || e).slice(0, 300)); process.exit(1); }
