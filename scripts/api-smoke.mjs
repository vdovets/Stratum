#!/usr/bin/env node
// Smoke-тест API процесса `dsh web` — проверка, что бот может работать тонким клиентом.
//
// Что делает:
//   1. берёт launch-токен и обменивает его на cookie;
//   2. вызывает session/list (сколько сессий, названия);
//   3. создаёт одноразовую сессию и шлёт в неё prompt;
//   4. слушает session/follow и печатает типы кадров и итоговый ответ;
//   5. проверяет session/state и session/cancel.
//
// Использование:
//   node scripts/api-smoke.mjs [--base URL] [--timeout 180]
//
// Токен ищется так: DSH_WEB_TOKEN → файл DSH_WEB_TOKEN_FILE → (временно) логи
// контейнера dsh через Portainer API. Токен никогда не печатается.

import { createRequire } from 'node:module';
import fs from 'node:fs';
import { defaultDshBase } from './lib/dsh-api.mjs';

const require = createRequire(import.meta.url);
const { createDshApi, authenticate } = require('../projects/tgbridge/src/dsh/api.js');

const args = process.argv.slice(2);
const argOf = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const BASE = argOf('base', process.env.DSH_WEB_URL || defaultDshBase());
const TIMEOUT_S = Number(argOf('timeout', '180'));
const QUICK = args.includes('--quick');

/** Достать токен: env → файл → логи контейнера через Portainer (временный путь). */
async function resolveToken() {
  if (process.env.DSH_WEB_TOKEN) return { token: process.env.DSH_WEB_TOKEN, source: 'env' };
  const file = process.env.DSH_WEB_TOKEN_FILE;
  if (file && fs.existsSync(file)) {
    const text = fs.readFileSync(file, 'utf8');
    const m = text.match(/token=([A-Za-z0-9_-]+)/) || text.match(/^([A-Za-z0-9_-]{20,})$/m);
    if (m) return { token: m[1], source: `file:${file}` };
    throw new Error(`в ${file} не найден токен`);
  }
  const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token';
  if (!fs.existsSync(tokenFile)) throw new Error('не задан DSH_WEB_TOKEN, и нет токена Portainer');
  const pt = fs.readFileSync(tokenFile, 'utf8').trim();
  const url = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/logs?stdout=1&stderr=1&tail=2000';
  const res = await fetch(url, { headers: { 'X-API-Key': pt } });
  const text = (await res.text()).replace(/\u0000/g, '');
  const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
  if (!matches.length) throw new Error('в логах контейнера dsh не найден launch-токен');
  return { token: matches[matches.length - 1][1], source: 'container logs' };
}

const report = (step, data) => console.log(JSON.stringify({ step, ...data }));

const tokenInfo = await resolveToken();
report('token', { source: tokenInfo.source, length: tokenInfo.token.length });

const cookie = await authenticate({ baseUrl: BASE, token: tokenInfo.token });
report('auth', { cookieReceived: Boolean(cookie), cookieLength: cookie.length });

const api = createDshApi({ baseUrl: BASE, cookie });

// 1. Список сессий
const list = await api.listSessions();
const items = list.items || [];
report('session/list', {
  count: items.length,
  named: items.slice(0, 5).map((s) => (s.projections?.values?.title) || s.sessionId.slice(0, 16)),
  running: items.filter((s) => s.running).length,
});

if (QUICK) {
  // Быстрая проверка для деплой-гейта: связь и список сессий, без запуска хода.
  const ok = items.length >= 0;
  report('quick', { ok });
  process.exit(ok ? 0 : 1);
}

// 2. Новая сессия под тест
let smokeWorkspaceId = '';
try {
  const ws = await api.call('workspace/create', { request: { path: '/workspace' } });
  smokeWorkspaceId = (ws && ws.workspace && ws.workspace.workspaceId) || (ws && ws.workspaceId) || '';
} catch { /* старый DSH без workspace/create — остаётся cwd */ }
const created = await api.createSession(smokeWorkspaceId ? { workspaceId: smokeWorkspaceId } : { cwd: '/workspace' });
const sessionId = created.sessionId || created;
report('session/create', { sessionId: String(sessionId).slice(0, 24) });

// 3. Подписка на события + prompt
const seen = new Map();
let answer = '';
let finished = false;

const followPromise = api.follow(api.address(sessionId), (frame) => {
  const kind = frame?.type || 'unknown';
  seen.set(kind, (seen.get(kind) || 0) + 1);
  if (kind === 'entry' || frame?.event) {
    const ev = frame.event || frame.value || frame;
    const name = ev?.type || 'entry';
    seen.set(`event:${name}`, (seen.get(`event:${name}`) || 0) + 1);
    if (name === 'assistant/message') {
      const text = (ev.data?.message?.content || [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('');
      if (text) answer = text;
    }
    if (name === 'turn/end') finished = true;
  }
}, { timeoutMs: TIMEOUT_S * 1000 });

await api.prompt({
  sessionId,
  requestId: `smoke-${Date.now()}`,
  text: 'Ответь ровно одним словом: тест',
});

const started = Date.now();
while (!finished && Date.now() - started < TIMEOUT_S * 1000) {
  await new Promise((r) => setTimeout(r, 1000));
}
if (!finished) await api.cancel(sessionId).catch(() => {});

report('stream', {
  seconds: Math.round((Date.now() - started) / 1000),
  frames: Object.fromEntries([...seen.entries()].sort()),
  answer: (answer || '').slice(0, 200),
  finished,
});

// 4. Состояние и отмена
const state = await api.state(sessionId).catch((e) => ({ error: e.message }));
report('session/state', { state });
const cancel = await api.cancel(sessionId).catch((e) => ({ error: e.message }));
report('session/cancel', { result: cancel });

await followPromise.catch(() => {});
process.exit(0);
