/**
 * @file test/helpers.js
 * @role Общие помощники тестов моста: ожидание условия, «тихий» логгер и поддельный API сессии.
 * @exports waitFor, silentLog, makeSessionApi
 * @uses —
 * @invariants waitFor резолвит значение предиката (не undefined), поэтому годится и
 *   для `await waitFor(() => cond)`, и для `const v = await waitFor(() => cand)`.
 *   Единый таймаут 2000 мс: раньше каждый файл держал свой (800…2000), из-за чего
 *   падение по времени в одном файле ждало иначе, чем в другом.
 */
'use strict';

/**
 * Дождаться, пока предикат станет истинным.
 * @param {() => unknown} check предикат; брошенная им ошибка отклоняет ожидание
 * @param {number} [timeoutMs] предел ожидания в миллисекундах
 * @returns {Promise<unknown>} значение предиката
 */
function waitFor(check, timeoutMs = 2000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const step = () => {
      let value;
      try { value = check(); } catch (error) { return reject(error); }
      if (value) return resolve(value);
      if (Date.now() - started > timeoutMs) return reject(new Error('waitFor: таймаут'));
      setTimeout(step, 5);
    };
    step();
  });
}

/** Логгер для модулей, которые что-то пишут: тесты не должны засорять вывод. */
const silentLog = { error() {}, warn() {}, log() {} };

/**
 * Поддельный API сессии для watchers: follow отдаёт снимок и висит до abort,
 * call отвечает тем, что передали. Разные тесты считают вызовы по-разному,
 * поэтому счётчик выбирается параметром, а не копией объекта:
 *   calls: 'none'  — счётчика нет (по умолчанию);
 *   calls: 'list'  — массив {endpoint, args} на каждый call;
 *   calls: 'count' — число в api.calls, растёт на каждый follow.
 * @param {{calls?: 'none'|'list'|'count', call?: Function, cursor?: number}} [options]
 * @returns {object}
 */
function makeSessionApi(options = {}) {
  const { calls = 'none', call = async () => ({ records: [] }), cursor = 10, ...rest } = options;
  const api = {
    handler: null,
    address: (sessionId) => ({ kind: 'session', sessionId }),
    follow: (address, onFrame, opts) => {
      if (calls === 'count') api.calls += 1;
      api.handler = onFrame;
      onFrame({ type: 'snapshot', cursor });
      return new Promise((resolve, reject) => {
        if (opts.signal.aborted) return reject(new Error('aborted'));
        opts.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    call: async (endpoint, args) => {
      if (calls === 'list') api.calls.push({ endpoint, args });
      return call(endpoint, args);
    },
    ...rest,
  };
  if (calls === 'list') api.calls = [];
  if (calls === 'count') api.calls = 0;
  return api;
}

module.exports = { waitFor, silentLog, makeSessionApi };
