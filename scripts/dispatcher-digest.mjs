#!/usr/bin/env node
// Утренний дайджест диспетчерской (0 ИИ): Telegram + почта SMTP + история.
// Запускается host-таймером: docker exec dsh node /workspace/scripts/dispatcher-digest.mjs
// Читает /workspace/.cache/dispatcher/status.json и admin-status.json (пишет host-сборщик).
// Токен бота/пароль SMTP не печатаются. Режимы: --dry, --no-mail, --no-tg, --to <адрес>.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
function findRoot(start) {
  let d = start;
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(d, '.cache', 'dispatcher', 'status.json')) || fs.existsSync(path.join(d, 'docs', 'host', 'notify.json'))) return d;
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return path.join(start, '..');
}
const ROOT = process.env.DISPATCHER_WORKSPACE || findRoot(SCRIPT_DIR);
const STATUS = path.join(ROOT, '.cache', 'dispatcher', 'status.json');
const ADMIN = path.join(ROOT, '.cache', 'dispatcher', 'admin-status.json');
const HISTORY = path.join(ROOT, '.cache', 'dispatcher', 'digest-history.jsonl');
const NOTIFY = path.join(ROOT, 'docs', 'host', 'notify.json');
const TOKEN_FILE = '/run/secrets/tgbridge.env';
const TO = 'stratum@stratum.is';

function readJson(file, def) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; }
}
function gib(v) {
  if (v === null || v === undefined) return '—';
  return (Number(v) / 1073741824).toFixed(2) + ' GiB';
}
function pct(v) { return v === null || v === undefined ? '—' : Number(v).toFixed(1) + '%'; }
function avg60(d, key) {
  try { return d.psi[key].some.avg60; } catch { return null; }
}
function fmtTime(iso) {
  try {
    return new Date(iso).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', hour12: false });
  } catch { return String(iso || '—'); }
}
function topAlerts(list) {
  return (list || []).map((a) => `${a.code}: ${a.message || ''}`).join('; ') || 'нет';
}
export function buildDigest(s, a) {
  const st = s || {};
  const ad = a || {};
  const c = st.containers || {};
  const host = st.host || {};
  const ah = ad.host || {};
  const p = ad.patches || {};
  const slo = (ad.trends_slo || {}).slo || {};
  const tr = (ad.trends_slo || {}).trends || {};
  const certs = ((ad.certificates || {}).certs || []);
  const certMin = certs.filter((x) => x.days_left !== null && x.days_left !== undefined).sort((x, y) => x.days_left - y.days_left)[0];
  const fw = ((ad.firewall || {}).learning) || {};
  const access = ad.access || {};
  const svc = st.services || {};
  const lines = [
    '📊 Stratum · утренний дайджест (05:00 МСК)',
    `Сбор: ${st.ts_msk || fmtTime(st.ts)} · ОС: ${ah.os || '—'}, ядро ${ah.kernel || host.kernel || '—'}`,
    `Хост: uptime ${ah.uptime_s ? Math.floor(ah.uptime_s / 3600) + ' ч' : '—'}, NTP ${ah.ntp_synchronized === true ? 'ok' : ah.ntp_synchronized === false ? 'FAIL' : '—'}, failed units: ${(ah.failed_units || []).join(', ') || 'нет'}, needrestart: ${(ah.needrestart_services || []).join(', ') || 'нет'}`,
    `Обновления: apt ${p.upgradable ?? '—'} (security ${p.security ?? '—'}), restart required: ${p.reboot_required ? 'ДА' : 'нет'}, unattended: ${((p.unattended_upgrades || {}).active) || '—'}`,
    `Контейнеры: running ${c.running ?? '—'} / ${c.total_defined ?? '—'}, restarting ${c.restarting ?? '—'}, unhealthy ${c.unhealthy ?? '—'}, oom ${c.oom_killed ?? '—'}; HTTP agents=${svc.agents_http || '—'} plane=${svc.plane_http || '—'}`,
    `Ресурсы: mem свободно ${gib(host.mem_available)} (занято ${pct(host.mem_used_pct)}), swap ${pct((st.swap || {}).used_pct)} (${gib((st.swap || {}).used)}), PSI CPU/MEM/IO avg60: ${avg60(st, 'cpu') ?? '—'}/${avg60(st, 'memory') ?? '—'}/${avg60(st, 'io') ?? '—'}, steal ${st.steal_pct ?? '—'}%`,
    `SLO 99.5%: health ${slo.health_success_pct ?? '—'}% (burn ${slo.health_burn_rate ?? '—'}), HTTP ${slo.http_success_pct ?? '—'}% (burn ${slo.http_burn_rate ?? '—'}, сэмплов ${slo.http_samples ?? 0})`,
    `Тренды 24ч: mem ${tr.mem_available_gib_from ?? '—'}→${tr.mem_available_gib_to ?? '—'} GiB, swap ${tr.swap_used_gib_from ?? '—'}→${tr.swap_used_gib_to ?? '—'} GiB, running ${tr.running_from ?? '—'}→${tr.running_to ?? '—'}, рестартов ${tr.restarting_sum ?? 0}, unhealthy ${tr.unhealthy_sum ?? 0}`,
    `Сертификаты: ${certMin ? `минимум ${certMin.days_left} дн. у ${certMin.domain}` : 'нет данных'}; доступ: ${access.all_ok === true ? 'ok' : access.all_ok === false ? 'FAIL' : '—'}`,
    `Firewall: без ALLOW ${(fw.missing_rule_ports || []).join(', ') || 'нет'}, новые ${(fw.new_public_ports || []).join(', ') || 'нет'}, рекомендаций ${(fw.recommendations || []).length}; авто-применение выключено`,
    `Бэкап: last_rc ${(st.backup || {}).last_rc ?? '—'}, offsite_age ${(st.backup || {}).offsite_age_h ?? '—'} ч`,
    `Алерты: ${topAlerts(st.alerts)}`,
  ];
  return lines.join('\n').slice(0, 4000);
}

function readToken() {
  const env = fs.readFileSync(TOKEN_FILE, 'utf8');
  const line = env.split('\n').map((l) => l.trim()).find((l) => l.startsWith('BOT_TOKEN='));
  if (!line) throw new Error('нет BOT_TOKEN');
  return line.slice(10);
}
async function sendTelegram(text) {
  const conf = readJson(NOTIFY, {});
  if (!conf.chat) throw new Error('нет chat в docs/host/notify.json');
  const body = { chat_id: conf.chat, text: text.slice(0, 4000), disable_web_page_preview: true };
  if (conf.thread) body.message_thread_id = conf.thread;
  const res = await fetch(`https://api.telegram.org/bot${readToken()}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error('telegram HTTP ' + res.status + ': ' + txt.slice(0, 120).replace(/bot[0-9]+:[A-Za-z0-9_-]+/g, 'bot<token>'));
}
async function sendEmail(text, to) {
  const { sendMail } = await import('./lib/smtp.mjs');
  await sendMail({ to, subject: '📊 Stratum · утренний дайджест (05:00 МСК)', text });
}
function appendHistory(row) {
  try {
    fs.mkdirSync(path.dirname(HISTORY), { recursive: true });
    fs.appendFileSync(HISTORY, JSON.stringify(row) + '\n');
    const lines = fs.readFileSync(HISTORY, 'utf8').split('\n').filter(Boolean);
    if (lines.length > 400) fs.writeFileSync(HISTORY, lines.slice(-400).join('\n') + '\n');
  } catch (e) { console.error('история: ' + String(e.message || e).slice(0, 120)); }
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const noMail = args.includes('--no-mail');
  const noTg = args.includes('--no-tg');
  const ti = args.indexOf('--to');
  const to = ti >= 0 && args[ti + 1] ? args[ti + 1] : TO;
  const st = readJson(STATUS, null);
  const ad = readJson(ADMIN, null);
  if (!st) throw new Error('нет .cache/dispatcher/status.json — сборщик не писал');
  const text = buildDigest(st, ad);
  console.log(text);
  if (dry) return 0;
  const row = { at: new Date().toISOString(), ts_msk: st.ts_msk || null, sent: { tg: false, mail: false }, text };
  let failed = 0;
  if (!noTg) {
    try { await sendTelegram(text); row.sent.tg = true; console.log('Telegram: отправлено'); }
    catch (e) { console.error('Telegram: ' + e.message); failed = 1; }
  }
  if (!noMail) {
    try { await sendEmail(text, to); row.sent.mail = true; console.log('Почта: отправлено на ' + to); }
    catch (e) { console.error('Почта: ' + e.message); failed = 1; }
  }
  appendHistory(row);
  return failed;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((c) => { process.exitCode = c; }).catch((e) => { console.error('ошибка: ' + (e && e.message ? e.message : e)); process.exitCode = 1; });
}
