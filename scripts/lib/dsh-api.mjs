// Клиент внутреннего API процесса `dsh web` для скриптов: сессии, рабочие
// пространства, архив.
//
// Зачем отдельный модуль: сверка «Plane ↔ DSH» (scripts/plane-reconcile.mjs)
// должна видеть то же состояние, что бот и веб, а не догадываться по файлам.
// Протокол не дублируем — берём клиент бота (`projects/tgbridge/src/dsh/api.js`).
//
// Токен входа: DSH_WEB_TOKEN → файл DSH_WEB_TOKEN_FILE → логи контейнера dsh
// через Portainer (как в `scripts/api-smoke.mjs`). Значение никогда не печатается.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';

const require = createRequire(import.meta.url);
const { createDshApi, authenticate } = require('../../projects/tgbridge/src/dsh/api.js');

// После рестарта контейнера статический IP меняется, а имя `dsh` API режет как
// чужой Host (403) — берём адрес текущего интерфейса динамически; снаружи
// задаётся DSH_API_BASE.
export function defaultDshBase() {
  if (process.env.DSH_API_BASE) return process.env.DSH_API_BASE;
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) return `http://${ni.address}:3080`;
    }
  }
  return 'http://127.0.0.1:3080';
}
const DEFAULT_BASE = defaultDshBase();

/**
 * Токен входа в `dsh web`: env → файл → логи контейнера через Portainer.
 * @returns {Promise<{token: string, source: string}>}
 */
export async function resolveDshToken() {
  if (process.env.DSH_WEB_TOKEN) return { token: process.env.DSH_WEB_TOKEN, source: 'env' };
  const file = process.env.DSH_WEB_TOKEN_FILE || '/root/.dsh/web-token';
  if (fs.existsSync(file)) {
    const text = fs.readFileSync(file, 'utf8');
    const m = text.match(/token=([A-Za-z0-9_-]+)/) || text.match(/^([A-Za-z0-9_-]{20,})$/m);
    if (m) return { token: m[1], source: `file:${file}` };
  }
  const log = '/root/.dsh/web.log';
  if (fs.existsSync(log)) {
    const m = fs.readFileSync(log, 'utf8').match(/token=([A-Za-z0-9_-]{8,})/);
    if (m) return { token: m[1], source: 'web.log' };
  }
  const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token';
  if (!fs.existsSync(tokenFile)) throw new Error('нет DSH_WEB_TOKEN, файла web-token и токена Portainer');
  const pt = fs.readFileSync(tokenFile, 'utf8').trim();
  const url = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/logs?stdout=1&stderr=1&tail=2000';
  const res = await fetch(url, { headers: { 'X-API-Key': pt }, signal: AbortSignal.timeout(20000) });
  const text = (await res.text()).replace(/\u0000/g, '');
  const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
  if (!matches.length) throw new Error('в логах контейнера dsh не найден launch-токен');
  return { token: matches[matches.length - 1][1], source: 'container logs' };
}

/** Клиент API: обмен токена на cookie и вызов методов. */
export async function dshClient({ base = DEFAULT_BASE } = {}) {
  const { token, source } = await resolveDshToken();
  const cookie = await authenticate({ baseUrl: base, token });
  return { api: createDshApi({ baseUrl: base, cookie }), base, source };
}

/** Аргументы unary-вызова: у метода может быть `_request` или `request`. */
async function callRequest(api, endpoint, request) {
  try {
    return await api.call(endpoint, { _request: request });
  } catch (e) {
    if (!/arguments-invalid/.test(String(e.message))) throw e;
    return api.call(endpoint, { request });
  }
}

/**
 * Снимок состояния DSH: рабочие пространства, сессии с названиями и архив.
 * @param {object} api клиент из `dshClient()`
 * @returns {Promise<{workspaces: Array<{workspaceId: string, path: string, title: string, sessionIds: string[]}>,
 *   sessions: Array<{id: string, cwd: string, updatedAt: number, running: boolean, title: string, goal: string, goalPhase: string, subagent: boolean}>,
 *   archived: Set<string>, pinned: Set<string>}>}
 */
export async function dshSnapshot(api) {
  const list = await callRequest(api, 'session/list', {});
  const sessions = (list.items || []).map((s) => {
    const v = (s.projections && s.projections.values) || {};
    return {
      id: s.sessionId,
      cwd: s.cwd || '',
      updatedAt: Number(s.updatedAt) || 0,
      running: Boolean(s.running),
      title: v.title || '',
      goal: (v.goal && v.goal.goal && v.goal.goal.objective) || '',
      goalPhase: (v.goal && v.goal.goal && v.goal.goal.phase) || '',
      subagent: Boolean(v.subagent),
    };
  });

  // Рабочие пространства и архив — кадром `baseline` из `workspace/follow`.
  const ac = new AbortController();
  let baseline = null;
  try {
    await api.stream('workspace/follow', {}, {
      timeoutMs: 10000,
      signal: ac.signal,
      onFrame: (f) => {
        if (f && f.type === 'baseline') {
          baseline = f.value;
          try { ac.abort(); } catch { /* штатное завершение потока */ }
        }
      },
    });
  } catch (e) {
    if (e.message !== 'aborted') throw e;
  }
  if (!baseline) throw new Error('workspace/follow не отдал baseline: рабочие пространства неизвестны');

  return {
    workspaces: (baseline.items || []).map((w) => ({
      workspaceId: w.workspaceId,
      path: w.path,
      title: w.title,
      sessionIds: [...(w.sessionIds || [])],
    })),
    sessions,
    archived: new Set(baseline.archivedSessionIds || []),
    pinned: new Set(baseline.pinnedSessionIds || []),
  };
}

/**
 * Проекции одной сессии: план (`todos`), режим плана, цель, модель.
 * Точный метод `session/projections`; если хост его не знает — значения из
 * `session/list`, и тогда `todos: null` (неизвестен), а не пустой список.
 * @param {object} api клиент из `dshClient()`
 * @param {string} sessionId
 * @returns {Promise<{todos: Array<object>|null, plan: object|null, goal: object|null, model: object|null, todosKnown: boolean}>}
 */
export async function dshProjections(api, sessionId) {
  try {
    const exact = await callRequest(api, 'session/projections', { sessionId });
    const values = (exact && exact.values) || {};
    return {
      todos: values.todos || null,
      plan: values.plan || null,
      goal: values.goal || null,
      model: values.modelSelection || null,
      todosKnown: true,
    };
  } catch (e) {
    if (!/unknown|not found|arguments-invalid|method/i.test(String(e.message))) throw e;
    const list = await callRequest(api, 'session/list', {});
    const s = (list.items || []).find((x) => x.sessionId === sessionId);
    const v = (s && s.projections && s.projections.values) || {};
    return { todos: null, plan: v.plan || null, goal: v.goal || null, model: v.modelSelection || null, todosKnown: false };
  }
}
