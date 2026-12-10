/**
 * @file src/lib/http-json.js
 * @role Чтение JSON-тела входящего запроса в приёмниках `:8098`: один лимит, один отказ.
 * @exports readJson
 * @uses —
 * @invariants Тело больше лимита не копится: соединение рвётся, промис отклоняется
 *   с понятным текстом; пустое тело — `{}`, а не ошибка.
 */
'use strict';

/**
 * Прочитать JSON из запроса.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} [limit] предел тела в байтах
 * @returns {Promise<object>}
 */
function readJson(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    let tooBig = false;
    req.on('data', (chunk) => {
      if (tooBig) return;
      size += chunk.length;
      if (size > limit) {
        tooBig = true;
        body = '';
        if (typeof req.destroy === 'function') req.destroy();
        reject(new Error(`тело запроса больше ${limit} байт`));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (tooBig) return;
      try { resolve(body ? JSON.parse(body) : {}); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

module.exports = { readJson };
