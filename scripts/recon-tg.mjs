#!/usr/bin/env node
// Отправка отчёта кросс-теста в Telegram: тема «Кросс-тест отчёт» + алерт в «Алерты».
//
//   node scripts/recon-tg.mjs            # отчёт; алерт только если есть ✗
//   node scripts/recon-tg.mjs --no-alert # только отчёт
//
// Куда: docs/recon/notify.json. Токен: /run/secrets/tgbridge.env (BOT_TOKEN).
// Без зависимостей, только Bot API.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEnabled, disabledMessage } from './lib/script-switch.mjs';

if (!isEnabled('script:recon-tg')) {
  console.error(disabledMessage('script:recon-tg'));
  process.exit(0);
}
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const reportFlag = args.indexOf('--report');
const REPORT = reportFlag >= 0 ? args[reportFlag + 1] : join(ROOT, 'docs', 'recon', 'run-report.md');
const CONF = join(ROOT, 'docs', 'recon', 'notify.json');
const ENV_FILE = process.env.RECON_TG_SECRET
  || ['/run/secrets/tgbridge.env', '/run/secrets/bridge.env'].find((p) => existsSync(p))
  || '/run/secrets/tgbridge.env';
const env = readFileSync(ENV_FILE, 'utf8');
const token = (env.match(/^(?:BOT_TOKEN|TELEGRAM_BOT_TOKEN)=(.+)$/m) || [])[1];
if (!token) { console.error('нет BOT_TOKEN/TELEGRAM_BOT_TOKEN'); process.exit(2); }

const conf = JSON.parse(readFileSync(CONF, 'utf8'));
const text = readFileSync(REPORT, 'utf8');

async function post(threadId, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: conf.chat, message_thread_id: threadId, text: body.slice(0, 4000), disable_web_page_preview: true }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.description);
  return json.result.message_id;
}

const id = await post(conf.reportThread, text);
console.log('отчёт в тему', conf.reportThread, '· message', id);

if (!process.argv.includes('--no-alert')) {
  const fails = (text.match(/^- ✗/gm) || []).length;
  const short = fails
    ? `Кросс-тест: ${fails} расхождени${fails === 1 ? 'е' : 'й'}. Подробности — в теме «Кросс-тест отчёт».`
    : 'Кросс-тест: прогон прошёл, расхождений нет.';
  const aid = await post(conf.alertsThread, short);
  console.log('алерт в тему', conf.alertsThread, '· message', aid);
}
