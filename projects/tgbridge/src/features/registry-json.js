/**
 * @file src/features/registry-json.js
 * @role Живой JSON реестра тем для витрин вне Telegram: `GET /registry.json`.
 *       Отдаёт тот же снимок таймера, что и `/registry` в боте, но без разметки:
 *       строки, флаги, счётчики «действия / неполные» и время снимка.
 * @exports ROUTE, payload, handle
 * @uses node:url, config, features/registry-index
 * @invariants Только чтение: снимок не пишется, state.json не трогается, сети нет.
 *             Нет снимка — `ok:false` с кодом 503, а не пустая таблица.
 */
'use strict';
const { WORKDIR } = require('../config');
const registryIndex = require('./registry-index');

const ROUTE = '/registry.json';
const ACTION_FLAGS = ['задача без сессии', 'архив, задача «В работе»', 'нет задачи в Plane'];

function hasAction(flags) {
  return Array.isArray(flags) && flags.some((flag) => ACTION_FLAGS.includes(flag));
}

/**
 * Собрать ответ эндпоинта из снимка.
 * @param {{workdir?:string, now?:number}} [options]
 * @returns {{ok:boolean, day:string, updatedAt:string|null, ageSeconds:number|null,
 *            stale:boolean, areas:object, counts:object, rows:Array<object>, error:string}}
 */
function payload({ workdir = WORKDIR, now = Date.now() } = {}) {
  const snap = registryIndex.readSnapshot(registryIndex.snapshotPath(workdir), { now });
  const rows = snap.ok ? snap.rows : [];
  const counts = {
    total: rows.length,
    withTopic: rows.filter((row) => row.thread !== null && row.thread !== undefined).length,
    actionable: rows.filter((row) => hasAction(row.flags)).length,
    incomplete: rows.filter((row) => Array.isArray(row.flags) && row.flags.some((flag) => !ACTION_FLAGS.includes(flag))).length,
  };
  return {
    ok: snap.ok,
    day: snap.day,
    updatedAt: snap.mtimeMs ? new Date(snap.mtimeMs).toISOString() : null,
    ageSeconds: snap.mtimeMs ? Math.round(snap.ageMs / 1000) : null,
    stale: snap.ok ? snap.ageMs > registryIndex.MAX_AGE_MS : false,
    areas: snap.areas,
    counts,
    rows,
    error: snap.ok ? '' : snap.error,
  };
}

/**
 * HTTP-ответ: 200 с данными или 503, если снимка нет/он битый.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{workdir?:string, now?:number}} [options]
 */
function handle(req, res, options = {}) {
  let body;
  try {
    body = payload(options);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: false, error: e.message }));
    return;
  }
  res.writeHead(body.ok ? 200 : 503, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

module.exports = { ROUTE, payload, handle };
