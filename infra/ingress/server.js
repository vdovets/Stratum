#!/usr/bin/env node
/**
 * @file server.js
 * @role HTTP-процесс двери событий: только приём, никакой работы по событию.
 * @uses src/receiver, src/keys
 * @invariants Слушает локальную сеть; в интернет выставляется прокси. Без файла
 *             ключей процесс не стартует (fail-closed), а не принимает всё подряд.
 */
'use strict';

const http = require('http');
const { loadKeys } = require('./src/keys');
const { makeReceiver } = require('./src/receiver');
const { createRateLimiter, sweepQuarantine } = require('./src/guard');

const PORT = Number(process.env.INGRESS_PORT || 8099);
const KEYS_FILE = process.env.INGRESS_KEYS_FILE || '/run/secrets/ingress-keys';
const INBOX = process.env.INGRESS_INBOX || '/workspace/inbox';

const { keys, errors } = loadKeys(KEYS_FILE);
if (errors.length) console.error('ключи:', errors.join('; '));
if (keys.size === 0) {
  console.error(`стоп: в ${KEYS_FILE} нет ни одного ключа — дверь не поднимается`);
  process.exit(1);
}

const INTERNAL_SOURCES = String(process.env.INGRESS_INTERNAL_SOURCES || 'kuma,plane,crypto')
  .split(',').map((x) => x.trim()).filter(Boolean);
const INTERNAL_CIDRS = String(process.env.INGRESS_INTERNAL_CIDRS || '172.16.0.0/12,10.0.0.0/8,127.0.0.1/32')
  .split(',').map((x) => x.trim()).filter(Boolean);
const RATE_LIMIT = Number(process.env.INGRESS_RATE_LIMIT || 60);           // событий в минуту на источник
const RETAIN_DAYS = Number(process.env.INGRESS_RETAIN_DAYS || 30);
const QUOTA_MB = Number(process.env.INGRESS_QUOTA_MB || 200);

const limiter = createRateLimiter({ limit: RATE_LIMIT, windowMs: 60000 });

const receive = makeReceiver({
  keys, inbox: INBOX, limiter,
  internalSources: INTERNAL_SOURCES, internalCidrs: INTERNAL_CIDRS,
});

// Уборка карантина: раз в час, тихо; цифры — в лог, не в ответ.
setInterval(() => {
  const out = sweepQuarantine(require('path').join(INBOX, 'events'), {
    maxAgeDays: RETAIN_DAYS, maxBytes: QUOTA_MB * 1024 * 1024,
  });
  if (out.removed) console.log('уборка карантина: удалено', out.removed, 'осталось байт', out.bytes);
}, 3600000).unref();

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, transport: 'ingress', keys: keys.size, internal: INTERNAL_SOURCES.length, rateLimit: RATE_LIMIT }));
    return;
  }
  if (req.method !== 'POST' || req.url !== '/event') {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'только POST /event' }));
    return;
  }
  req.ip = (req.socket && req.socket.remoteAddress) || '';
  receive(req, res).catch(() => {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'внутренняя ошибка' }));
  });
});

server.listen(PORT, () => console.log(`ingress: :${PORT}, ключей ${keys.size}`));
