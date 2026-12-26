import crypto from 'node:crypto';
import fs from 'node:fs';

const HASH_RE = /^[a-f0-9]{64}$/;
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
// allow: '*' | имя инструмента | id модуля | '<модуль>.*'
export const ALLOW_RE = /^(\*|[a-z0-9_-]{1,40}|[a-z0-9_-]{1,40}\.\*)$/;

/** sha256 токена в виде Buffer — по нему сравниваем. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest();
}

/** sha256 токена в hex — этим значением заполняется tokens.json. */
export function tokenHashHex(token) {
  return hashToken(token).toString('hex');
}

/** Приводит значение из tokens.json к 64 hex; пустое или мусор — null. */
function normalizeHash(raw) {
  const hex = String(raw ?? '').trim().toLowerCase().replace(/^sha256:/, '');
  return HASH_RE.test(hex) ? hex : null;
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
    const hash = normalizeHash(record.hash);
    if (!hash) throw new Error(`tokens: клиент "${name}" — нужен sha256-хеш (64 hex)`);
    // prev — предыдущий токен на время ротации: клиент ещё не заменил значение,
    // поэтому оба хеша рабочие до явного confirm (см. scripts/tokens.mjs).
    const prev = record.prev === undefined || record.prev === null ? null : normalizeHash(record.prev);
    if (record.prev !== undefined && record.prev !== null && !prev) {
      throw new Error(`tokens: клиент "${name}" — prev должен быть sha256-хешем (64 hex)`);
    }
    map.set(name, { hash: Buffer.from(hash, 'hex'), prev: prev ? Buffer.from(prev, 'hex') : null, allow: parseAllow(record.allow, name) });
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
    // Сравниваем с текущим хешем и (если есть) с предыдущим: так ротация не
    // отключает клиента до того, как он получит новый токен.
    const candidates = record.prev ? [record.hash, record.prev] : [record.hash];
    for (const candidate of candidates) {
      if (candidate.length === digest.length && crypto.timingSafeEqual(candidate, digest)) {
        match = { name, allow: record.allow };
      }
    }
  }
  return match ? { ok: true, client: match.name, allow: match.allow } : { ok: false, status: 403 };
}
