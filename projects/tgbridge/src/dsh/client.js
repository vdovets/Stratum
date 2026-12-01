/**
 * @file src/dsh/client.js
 * @role Подключение к живому процессу dsh web: адрес, launch-токен, cookie, клиент API.
 * @exports getApi, apiBase
 * @uses config, dsh/api
 * @invariants Токен не логируется и не попадает в git; при 401 клиент пересоздаётся.
 */
const fs = require('fs');
const dns = require('dns').promises;
const { createDshApi, authenticate } = require('./api');
const { DSH_API_BASE, DSH_WEB_TOKEN_FILE, PORTAINER_TOKEN_FILE } = require('../config');


let apiClient = null;
let apiBaseCache = { base: '', at: 0 };

// Контейнер dsh виден по имени в proxy_net, но Host-фенс принимает только свой
// bind-IP, поэтому имя резолвим в IP и ходим по IP.
async function resolveApiBase() {
  if (DSH_API_BASE) return DSH_API_BASE.replace(/\/+$/, '');
  if (apiBaseCache.base && Date.now() - apiBaseCache.at < 60000) return apiBaseCache.base;
  const { address } = await dns.lookup('dsh');
  apiBaseCache = { base: `http://${address}:3080`, at: Date.now() };
  return apiBaseCache.base;
}

function readTokenFromFile(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const m = text.match(/token=([A-Za-z0-9_-]+)/) || text.match(/^\s*([A-Za-z0-9_-]{20,})\s*$/m);
    return m ? m[1] : '';
  } catch { return ''; }
}

// Токен берём из логов контейнера dsh, но не из «хвоста», а с момента его
// старта: строка запуска всегда в начале, а хвост может уехать при ротации.
async function readTokenFromContainerLogs() {
  const base = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh';
  try {
    const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
    const headers = { 'X-API-Key': pt };
    let since = 0;
    try {
      const inspect = await (await fetch(`${base}/json`, { headers, signal: AbortSignal.timeout(15000) })).json();
      const startedAt = inspect && inspect.State && inspect.State.StartedAt;
      if (startedAt) since = Math.floor(Date.parse(startedAt) / 1000);
    } catch (e) { console.error('api: inspect недоступен:', e.message); }
    const query = since ? `stdout=1&stderr=1&since=${since}&tail=all` : 'stdout=1&stderr=1&tail=5000';
    const res = await fetch(`${base}/logs?${query}`, { headers, signal: AbortSignal.timeout(20000) });
    const text = (await res.text()).replace(/\u0000/g, '');
    console.log('api: логи dsh прочитаны ' + (since ? '(since старта)' : '(хвост 5000)') + ', байт: ' + text.length);
    const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
    return matches.length ? matches[matches.length - 1][1] : '';
  } catch (e) {
    console.error('api: лог-токен недоступен:', e.message);
    return '';
  }
}

async function resolveToken() {
  const fromFile = readTokenFromFile(DSH_WEB_TOKEN_FILE);
  if (fromFile) return { token: fromFile, source: 'file' };
  if (process.env.DSH_WEB_TOKEN) return { token: process.env.DSH_WEB_TOKEN, source: 'env' };
  const fromLogs = await readTokenFromContainerLogs();
  if (fromLogs) return { token: fromLogs, source: 'logs' };
  throw new Error('launch-токен dsh web не найден');
}

async function getApi(force = false) {
  if (apiClient && !force) return apiClient;
  apiClient = null;
  const base = await resolveApiBase();
  const { token, source } = await resolveToken();
  const cookie = await authenticate({ baseUrl: base, token });
  console.log(`api: подключён к ${base} (токен из ${source})`);
  apiClient = createDshApi({ baseUrl: base, cookie });
  return apiClient;
}

function apiBase() { return apiBaseCache.base || null; }

module.exports = { getApi, apiBase };
