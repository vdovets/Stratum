import crypto from 'node:crypto';
import fs from 'node:fs';

const HASH_RE = /^[a-f0-9]{64}$/;
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
// allow: '*' | имя инструмента | id модуля | '<модуль>.*'
const ALLOW_RE = /^(\*|[a-z0-9_-]{1,40}|\.[a-z0-9_-]{1,40}|[a-z0-9_-]{1,40}\.\*)$/;

/** sha256 токена в виде Buffer — по нему сравниваем. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest();
}

/** sha256 токена в hex — этим значением заполняется tokens.json. */
export function tokenHashHex(token) {
  return hashToken(token).toString('hex');
}

function parseAllow(raw, name) {
  if (raw === undefined) return ['*'];
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(`tokens: клиент "${name}" — allow должен быть непустым массивом`);
  }
  for (const entry of raw) {
    if (typeof entry !== 'string' || !ALLOW_RE.test(entry)) {
      throw new Error(`tokens: клиент "${name}" — недопустимый allow: ${String(entry)}`);
    }
  }
  return raw;
}

/**
 * Разбирает {"clients":{"dsh":"<sha256>", "perplexity":{"hash":"<sha256>","allow":["recent_signals"]}}}
 * или плоский объект. Строка — токен с полным доступом, объект — с allow-списком.
 * Возвращает Map<client, {hash: Buffer, allow: string[]}>; мусор роняет старт.
 */
export function parseTokens(raw) {
  const source = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const clients =
    source && source.clients && typeof source.clients === 'object' ? source.clients : source;
  if (!clients || typeof clients !== 'object') throw new Error('tokens: ожидается объект клиентов');
  if (Array.isArray(clients)) throw new Error('tokens: ожидается объект клиентов');
  const map = new Map();
  for (const [name, value] of Object.entries(clients)) {
    if (!NAME_RE.test(name)) throw new Error(`tokens: недопустимое имя клиента "${name}"`);
    const record = typeof value === 'string' ? { hash: value } : value;
    if (!record || typeof record !== 'object') throw new Error(`tokens: клиент "${name}" — ожидается строка или объект`);
    const hash = String(record.hash ?? '').trim().toLowerCase().replace(/^sha256:/, '');
    if (!HASH_RE.test(hash)) throw new Error(`tokens: клиент "${name}" — нужен sha256-хеш (64 hex)`);
    map.set(name, { hash: Buffer.from(hash, 'hex'), allow: parseAllow(record.allow, name) });
  }
  if (map.size === 0) throw new Error('tokens: список клиентов пуст');
  return map;
}

export function loadTokens(file, fsImpl = fs) {
  const text = fsImpl.readFileSync(file, 'utf8');
  return parseTokens(text);
}

/** Достаёт токен из заголовка Authorization: Bearer <token>. */
export function bearer(header) {
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Проверка токена. Сравнение постоянное по времени: перебираем всех клиентов,
 * без раннего выхода, сравниваем timingSafeEqual.
 * Возвращает {ok:true, client, allow} либо {ok:false, status} (401/403).
 */
export function authenticate(header, tokens) {
  const token = bearer(header);
  if (!token) return { ok: false, status: 401 };
  const digest = hashToken(token);
  let match = null;
  for (const [name, record] of tokens) {
    const equal = record.hash.length === digest.length && crypto.timingSafeEqual(record.hash, digest);
    if (equal) match = { name, allow: record.allow };
  }
  return match ? { ok: true, client: match.name, allow: match.allow } : { ok: false, status: 403 };
}
