/**
 * @file test/helpers.js
 * @role Общие помощники тестов моста: ожидание условия и «тихий» логгер.
 * @exports waitFor, silentLog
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

module.exports = { waitFor, silentLog };
