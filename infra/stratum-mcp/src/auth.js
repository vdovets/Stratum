import crypto from 'node:crypto';
import fs from 'node:fs';

const HASH_RE = /^[a-f0-9]{64}$/;
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/** sha256 токена в виде Buffer — по нему сравниваем. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest();
}

/** sha256 токена в hex — этим значением заполняется tokens.json. */
export function tokenHashHex(token) {
  return hashToken(token).toString('hex');
}

/**
 * Разбирает формат {"clients":{"perplexity":"<sha256>", ...}} или плоский объект.
 * Возвращает Map<client, Buffer>. Бросает ошибку на мусор: лучше не подняться,
 * чем подняться с пустым списком.
 */
export function parseTokens(raw) {
  const source = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const clients =
    source && source.clients && typeof source.clients === 'object' ? source.clients : source;
  if (!clients || typeof clients !== 'object') throw new Error('tokens: ожидается объект клиентов');
  if (Array.isArray(clients)) throw new Error('tokens: ожидается объект клиентов');
  const map = new Map();
  for (const [name, hash] of Object.entries(clients)) {
    if (!NAME_RE.test(name)) throw new Error(`tokens: недопустимое имя клиента "${name}"`);
    const value = String(hash ?? '').trim().toLowerCase().replace(/^sha256:/, '');
    if (!HASH_RE.test(value)) throw new Error(`tokens: клиент "${name}" — нужен sha256-хеш (64 hex)`);
    map.set(name, Buffer.from(value, 'hex'));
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
 * Возвращает {ok:true, client} либо {ok:false, status} (401/403).
 */
export function authenticate(header, tokens) {
  const token = bearer(header);
  if (!token) return { ok: false, status: 401 };
  const digest = hashToken(token);
  let client = null;
  for (const [name, stored] of tokens) {
    const equal = stored.length === digest.length && crypto.timingSafeEqual(stored, digest);
    if (equal) client = name;
  }
  return client ? { ok: true, client } : { ok: false, status: 403 };
}
