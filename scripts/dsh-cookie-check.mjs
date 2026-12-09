#!/usr/bin/env node
/**
 * @file scripts/dsh-cookie-check.mjs
 * @role Проверка «переживает ли cookie браузера рестарт `dsh`» без браузера:
 *       сохранение cookie (обмен launch-токена) до рестарта и проверка того же
 *       cookie после рестарта тем же адресом, которым ходит браузер.
 * @exports main, parseArgs, cookieFile, verifyCookie
 *
 * Зачем: после рестарта контейнера вкладка и PWA иногда не подписываются заново.
 * Первая гипотеза — cookie стал невалиден (секрет подписи генерируется при
 * старте). Проверяется так: `--save` до рестарта, `--verify` после; `--verify`
 * НЕ обменивает токен заново, иначе проверка ничего не доказывает.
 *
 * Значения не печатаются: ни токен, ни cookie целиком — только длина, статус
 * и результат. Cookie лежит в `/workspace/.tmp/dsh-cookie` (600, вне git).
 *
 * Использование:
 *   node scripts/dsh-cookie-check.mjs --save    [--base https://agents.offlinenet.io]
 *   node scripts/dsh-cookie-check.mjs --verify  [--base https://agents.offlinenet.io]
 *
 * Выход: 0 — проверка пройдена, 1 — cookie не принят (H1 подтверждена).
 */

import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_BASE = process.env.DSH_WEB_URL || 'https://agents.offlinenet.io';
const COOKIE_FILE = '/workspace/.tmp/dsh-cookie';
const TOKEN_FILE = process.env.DSH_WEB_TOKEN_FILE || '';
const PORTAINER_TOKEN_FILE = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token';
const PORTAINER_LOGS = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/logs?stdout=1&stderr=1&tail=4000';

/** Разбор аргументов: ровно один режим. */
export function parseArgs(argv) {
  const opts = { mode: '', base: DEFAULT_BASE, timeoutMs: 20000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--save' || arg === '--verify') opts.mode = arg.slice(2);
    else if (arg === '--base') opts.base = argv[++i];
    else if (arg === '--timeout') opts.timeoutMs = Number(argv[++i]) * 1000;
    else throw new Error(`неизвестный аргумент: ${arg}`);
  }
  if (!opts.mode) throw new Error('нужен режим --save или --verify');
  return opts;
}

/** Путь файла cookie (один на проверку, чтобы «до» и «после» были одним значением). */
export function cookieFile() {
  return COOKIE_FILE;
}

/** launch-токен: env → файл → логи контейнера через Portainer. Значение не печатается. */
async function resolveToken() {
  if (process.env.DSH_WEB_TOKEN) return { token: process.env.DSH_WEB_TOKEN, source: 'env' };
  if (TOKEN_FILE && fs.existsSync(TOKEN_FILE)) {
    const text = fs.readFileSync(TOKEN_FILE, 'utf8');
    const match = text.match(/token=([A-Za-z0-9_-]+)/) || text.match(/^([A-Za-z0-9_-]{20,})$/m);
    if (match) return { token: match[1], source: `file:${path.basename(TOKEN_FILE)}` };
    throw new Error('в файле токена не найдено значение');
  }
  if (!fs.existsSync(PORTAINER_TOKEN_FILE)) {
    throw new Error('нет DSH_WEB_TOKEN и нет токена Portainer: сохранить cookie нельзя');
  }
  const key = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
  const res = await fetch(PORTAINER_LOGS, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(20000) });
  const text = (await res.text()).replace(/\u0000/g, '');
  const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
  if (!matches.length) throw new Error('в логах контейнера dsh не найден launch-токен');
  return { token: matches[matches.length - 1][1], source: 'container logs' };
}

/** Обменять launch-токен на cookie и сохранить в файл 600. */
async function save(opts) {
  const { token, source } = await resolveToken();
  const url = new URL(opts.base);
  url.searchParams.set('token', token);
  const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(opts.timeoutMs) });
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie().join('; ') : res.headers.get('set-cookie');
  const cookie = raw ? String(raw).split(';')[0].trim() : '';
  if (!cookie) throw new Error(`токен не принят: HTTP ${res.status}, Set-Cookie отсутствует`);
  fs.mkdirSync(path.dirname(COOKIE_FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(COOKIE_FILE, `${cookie}\n`, { mode: 0o600 });
  const name = cookie.slice(0, cookie.indexOf('='));
  console.log(JSON.stringify({ step: 'save', tokenSource: source, indexStatus: res.status, cookieName: name, cookieLength: cookie.length, saved: COOKIE_FILE }));
}

/**
 * Проверить сохранённое cookie одним unary-вызовом API.
 * @param {{base:string, cookie:string, timeoutMs:number}} input
 * @returns {Promise<{status:number, ok:boolean, sessions?:number, body?:string}>}
 */
export async function verifyCookie({ base, cookie, timeoutMs }) {
  const url = `${base.replace(/\/+$/, '')}/api/session/list`;
  const body = JSON.stringify({ type: 'client-request', rpcId: 'cookie-check-1', method: 'session/list', payload: { args: { _request: {} } } });
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (res.status !== 200) return { status: res.status, ok: false, body: text.slice(0, 120) };
  let sessions;
  try {
    const parsed = JSON.parse(text);
    const items = parsed?.result?.value?.items || parsed?.result?.items || [];
    sessions = Array.isArray(items) ? items.length : undefined;
  } catch { sessions = undefined; }
  return { status: 200, ok: true, sessions };
}

async function verify(opts) {
  if (!fs.existsSync(COOKIE_FILE)) throw new Error(`нет сохранённого cookie (${COOKIE_FILE}): сначала --save`);
  const cookie = fs.readFileSync(COOKIE_FILE, 'utf8').trim();
  const result = await verifyCookie({ base: opts.base, cookie, timeoutMs: opts.timeoutMs });
  console.log(JSON.stringify({
    step: 'verify',
    base: opts.base,
    httpStatus: result.status,
    ok: result.ok,
    sessions: result.sessions,
    ...(result.ok ? {} : { body: result.body, hint: 'cookie не принят — секрет подписи сменился или истёк' }),
  }));
  process.exit(result.ok ? 0 : 1);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === 'save') await save(opts);
  else await verify(opts);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(JSON.stringify({ step: 'error', message: error.message }));
    process.exit(1);
  });
}
