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

const PORT = Number(process.env.INGRESS_PORT || 8099);
const KEYS_FILE = process.env.INGRESS_KEYS_FILE || '/run/secrets/ingress-keys';
const INBOX = process.env.INGRESS_INBOX || '/workspace/inbox';

const { keys, errors } = loadKeys(KEYS_FILE);
if (errors.length) console.error('ключи:', errors.join('; '));
if (keys.size === 0) {
  console.error(`стоп: в ${KEYS_FILE} нет ни одного ключа — дверь не поднимается`);
  process.exit(1);
}

const receive = makeReceiver({ keys, inbox: INBOX });

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, transport: 'ingress', keys: keys.size }));
    return;
  }
  if (req.method !== 'POST' || req.url !== '/event') {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'только POST /event' }));
    return;
  }
  receive(req, res).catch(() => {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'внутренняя ошибка' }));
  });
});

server.listen(PORT, () => console.log(`ingress: :${PORT}, ключей ${keys.size}`));
