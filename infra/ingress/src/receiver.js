/**
 * @file src/receiver.js
 * @role Приём событий: проверить ключ и подпись, отсечь повтор, положить в карантин.
 * @exports TYPES, handleEvent, makeReceiver
 * @uses src/keys
 * @invariants Дверь ничего не исполняет: событие становится файлом. Ответ — только
 *             код и id; текст события наружу не отдаётся. Файл пишется атомарно.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { findKey, verifySignature } = require('./keys');
const { isInternalAddress } = require('./guard');

const MAX_BODY = 256 * 1024;

/**
 * Реестр типов: passive — можно будить агента без человека.
 * Тип вне реестра — 400, а не «приняли и разберёмся».
 */
const TYPES = {
  'crypto.signal': { passive: false },
  'kuma.down': { passive: true },
  'kuma.up': { passive: true },
  'plane.issue': { passive: true },
  'forms.lead': { passive: false },
  'tradingview.alert': { passive: false },
  'n8n.event': { passive: false },
  'perplexity.answer': { passive: false },
  'server.alert': { passive: false },
  'test.ping': { passive: true },
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Приём одного события.
 * @param {{headers:object, body:string, raw?:Buffer}} req
 * @param {{keys:Map, inbox:string, now?:Function}} opts
 * @returns {{status:number, body:object}}
 */
function handleEvent(req, opts = {}) {
  const keys = opts.keys || new Map();
  const inbox = opts.inbox || path.join(process.cwd(), 'inbox');
  const now = opts.now || (() => new Date());
  const headers = req.headers || {};
  const raw = Buffer.isBuffer(req.raw) ? req.raw : Buffer.from(String(req.body == null ? '' : req.body), 'utf8');
  const body = raw.toString('utf8');

  if (raw.length > MAX_BODY) return { status: 413, body: { error: 'тело больше 256 КБ' } };

  const source = String(headers['x-source'] || '').trim();
  const keyId = String(headers['x-key-id'] || '').trim();
  const signature = String(headers['x-signature'] || '').trim();
  const idem = String(headers['idempotency-key'] || '').trim();

  if (!source || !idem) {
    return { status: 400, body: { error: 'нужны X-Source и Idempotency-Key' } };
  }
  // Дверь внутри сети принимает внутренние источники без подписи: Kuma и Plane
  // подписывать не умеют, а наружу они не выходят вовсе. Решает адрес, не имя.
  const ip = String(opts.ip || req.ip || '').replace(/^::ffff:/, '');
  const internalSource = (opts.internalSources || []).includes(source);
  const fromInside = internalSource && isInternalAddress(ip, opts.internalCidrs);
  if (!fromInside) {
    const key = findKey(keys, keyId, source);
    if (!key) return { status: 401, body: { error: 'неизвестный ключ или источник' } };
    if (!verifySignature(key.secret, raw, signature)) return { status: 401, body: { error: 'подпись не сходится' } };
  } else if (!keyId) {
    return { status: 400, body: { error: 'нужен X-Key-Id' } };
  }

  if (opts.limiter && !opts.limiter.allow(source)) {
    return { status: 429, body: { error: 'слишком часто: превышен предел источника' } };
  }

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return { status: 400, body: { error: 'тело не JSON' } };
  }
  const type = String(payload && payload.type || '');
  if (!type || !TYPES[type]) return { status: 400, body: { error: 'неизвестный type: ' + type } };
  if (Number(payload.version || 0) !== 1) return { status: 400, body: { error: 'ожидается version: 1' } };
  const ts = Date.parse(String(payload.ts || ''));
  if (!Number.isFinite(ts)) return { status: 400, body: { error: 'нужен ts в ISO 8601' } };

  const at = now();
  const day = at.toISOString().slice(0, 10);
  const id = 'ev-' + at.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + crypto.randomBytes(3).toString('hex');
  const dir = path.join(inbox, 'events', day);
  const file = path.join(dir, id + '.json');

  try {
    fs.mkdirSync(dir, { recursive: true });
    // Дедуп — атомарное создание файла: второй такой же Idempotency-Key получит 409.
    const lock = path.join(dir, '.idem-' + crypto.createHash('sha256').update(idem).digest('hex').slice(0, 24));
    try {
      fs.writeFileSync(lock, id, { flag: 'wx' });
    } catch (e) {
      if (e.code === 'EEXIST') return { status: 409, body: { error: 'повтор по Idempotency-Key' } };
      throw e;
    }
    const record = {
      id, type, source, keyId, version: 1, ts: payload.ts,
      receivedAt: at.toISOString(), passive: !!TYPES[type].passive,
      deviceHint: String(headers['user-agent'] || '').slice(0, 120),
      payload: payload.payload === undefined ? null : payload.payload,
    };
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n');
    fs.renameSync(tmp, file);
    return { status: 202, body: { id } };
  } catch (e) {
    return { status: 500, body: { error: 'не удалось записать событие' } };
  }
}

/** HTTP-обёртка для узла-приёмника. */
function makeReceiver(opts = {}) {
  return async function receive(req, res) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) {
        res.writeHead(413, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'тело больше 256 КБ' }));
        return;
      }
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks);
    const out = handleEvent({ headers: req.headers, raw, ip: req.ip || (req.socket && req.socket.remoteAddress) || "" }, opts);
    res.writeHead(out.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out.body));
  };
}

module.exports = { TYPES, MAX_BODY, handleEvent, makeReceiver };
