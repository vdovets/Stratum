#!/usr/bin/env node
// Отправка отчёта кросс-теста на почту (Яндекс 360, SMTP 465, TLS).
//
//   node scripts/recon-mail.mjs [кому]
//
// Берёт docs/recon/run-report.md, отправляет письмо. Логин и пароль — из
// /run/secrets/yandex-smtp, в чат и логи не попадают. Без зависимостей.

import tls from 'node:tls';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEnabled, disabledMessage } from './lib/script-switch.mjs';

if (!isEnabled('script:recon-mail')) {
  console.error(disabledMessage('script:recon-mail'));
  process.exit(0);
}
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = process.env.RECON_SMTP_SECRET
  || ['/run/secrets/yandex-smtp', '/run/secrets-deepseek/yandex-smtp'].find((p) => existsSync(p))
  || '/run/secrets/yandex-smtp';
const args = process.argv.slice(2);
const reportFlag = args.indexOf('--report');
const REPORT = reportFlag >= 0 ? args[reportFlag + 1] : join(ROOT, 'docs', 'recon', 'run-report.md');

function readEnv(path) {
  const out = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

const cfg = readEnv(SECRET);
const reportPath = reportFlag >= 0 ? args[reportFlag + 1] : null;
const to = args.find((arg) => !arg.startsWith('--') && arg !== reportPath) || cfg.from;

if (!cfg.host || !cfg.user || !cfg.password || !cfg.from) {
  console.error('нет учётных данных SMTP в', SECRET);
  process.exit(2);
}

const body = readFileSync(REPORT, 'utf8');
const date = new Date().toISOString().slice(0, 10);
const fails = (body.match(/✗/g) || []).length;

const message = [
  `From: Stratum <${cfg.from}>`,
  `To: ${to}`,
  `Subject: =?UTF-8?B?${Buffer.from(`${/inventory/i.test(REPORT) ? 'Инвентаризация' : 'Кросс-тест'} ${date}: ${fails ? fails + ' расхождений' : 'всё сошлось'}`).toString('base64')}?=`,
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=utf-8',
  'Content-Transfer-Encoding: base64',
  '',
  ...Buffer.from(body, 'utf8').toString('base64').match(/.{1,76}/g),
  '',
].join('\r\n');

const socket = tls.connect({ host: cfg.host, port: Number(cfg.port || 465), servername: cfg.host });
let buffer = '';
let waiter = null;

function feed(chunk) {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\r\n')) >= 0) {
    const line = buffer.slice(0, idx);
    buffer = buffer.slice(idx + 2);
    if (waiter && /^\d{3} /.test(line)) {
      const w = waiter;
      waiter = null;
      w(line);
      return;
    }
  }
}

function reply(timeout = 15000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('SMTP timeout')), timeout);
    waiter = (line) => { clearTimeout(t); resolve(line); };
  });
}

function send(line) { socket.write(line + '\r\n'); }
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

socket.on('data', feed);
socket.on('error', (e) => { console.error('SMTP:', e.message); process.exit(1); });

(async () => {
  let line = await reply();
  if (!line.startsWith('220')) throw new Error('приветствие: ' + line);
  send('EHLO stratum'); line = await reply();
  if (!line.startsWith('250')) throw new Error('EHLO: ' + line);
  send('AUTH LOGIN'); line = await reply();
  if (!line.startsWith('334')) throw new Error('AUTH: ' + line);
  send(b64(cfg.user)); line = await reply();
  if (!line.startsWith('334')) throw new Error('AUTH user: ' + line);
  send(b64(cfg.password)); line = await reply();
  if (!line.startsWith('235')) throw new Error('AUTH pass: ' + line);
  send(`MAIL FROM:<${cfg.from}>`); line = await reply();
  if (!line.startsWith('250')) throw new Error('MAIL FROM: ' + line);
  send(`RCPT TO:<${to}>`); line = await reply();
  if (!line.startsWith('25')) throw new Error('RCPT TO: ' + line);
  send('DATA'); line = await reply();
  if (!line.startsWith('354')) throw new Error('DATA: ' + line);
  socket.write(message + '\r\n.\r\n');
  line = await reply(20000);
  if (!line.startsWith('250')) throw new Error('отправка: ' + line);
  send('QUIT');
  console.log('письмо отправлено:', to);
  socket.end();
})().catch((e) => { console.error('ошибка отправки:', e.message); process.exit(1); });
