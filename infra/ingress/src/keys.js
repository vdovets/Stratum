/**
 * @file src/keys.js
 * @role Ключи источников: пара «ключ → секрет» живёт в файле, а не в коде и не в env.
 * @exports parseKeys, findKey
 * @invariants Секрет никогда не попадает в лог и в ответ; сравнение подписи —
 *             постоянное по времени (timingSafeEqual).
 */

'use strict';

const fs = require('fs');
const crypto = require('crypto');

/**
 * Разбор файла ключей: строки `source:keyId:secret` (secret в hex или текстом),
 * `#` — комментарий, пустые строки пропускаются.
 * @returns {{keys: Map<string,{source:string,secret:string}>, errors: string[]}}
 */
function parseKeys(text) {
  const keys = new Map();
  const errors = [];
  String(text || '').split('\n').forEach((line, i) => {
    const raw = line.trim();
    if (!raw || raw.startsWith('#')) return;
    const parts = raw.split(':');
    if (parts.length < 3) {
      errors.push(`строка ${i + 1}: нужен формат source:keyId:secret`);
      return;
    }
    const [source, keyId, ...rest] = parts;
    const secret = rest.join(':');
    if (!source || !keyId || !secret) {
      errors.push(`строка ${i + 1}: пустой источник, id или секрет`);
      return;
    }
    keys.set(keyId, { source: source.trim(), secret });
  });
  return { keys, errors };
}

/** Загрузить ключи из файла; отсутствие файла — пустая карта, а не падение. */
function loadKeys(file) {
  try {
    return parseKeys(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return { keys: new Map(), errors: [`файл ключей не прочитан: ${e.code || e.message}`] };
  }
}

/** Найти ключ по идентификатору; источник в заголовке должен совпасть. */
function findKey(keys, keyId, source) {
  const found = keys && keys.get(String(keyId || ''));
  if (!found) return null;
  if (source && String(found.source) !== String(source)) return null;
  return found;
}

/** Подпись тела: `sha256=<hex hmac>`; сравнение постоянное по времени. */
function verifySignature(secret, body, header) {
  const got = String(header || '').replace(/^sha256=/i, '').trim();
  if (!got) return false;
  const want = crypto.createHmac('sha256', String(secret)).update(body).digest('hex');
  const a = Buffer.from(got, 'utf8');
  const b = Buffer.from(want, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = { parseKeys, loadKeys, findKey, verifySignature };
