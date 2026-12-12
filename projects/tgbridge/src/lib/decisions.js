/**
 * @file src/lib/decisions.js
 * @role Решение человека по событию («Разобрать» / «Отклонить») — файл рядом с
 *       карантином, чтобы агент и приёмник видели его без базы.
 * @exports decisionPath, recordDecision, readDecision
 * @uses fs, path
 * @invariants Запись атомарная (временный файл + rename); повторное нажатие
 *             перезаписывает решение, а не плодит файлы. Ничего не бросает наружу.
 */

'use strict';

const fs = require('fs');
const path = require('path');

/** Каталог решений: `<workdir>/inbox/decisions` (виден агенту и приёмнику). */
function decisionsDir(workdir) {
  return path.join(String(workdir || '/workspace'), 'inbox', 'decisions');
}

/**
 * Имя файла решения. Обычный id (буквы, цифры, ._-) остаётся как есть; всё,
 * что схлопнулось бы в один файл (пробелы, слэши, только спецсимволы), получает
 * короткий хеш — разные события не должны делить один файл.
 */
function safeId(id) {
  const raw = String(id || '').trim();
  const simple = raw.replace(/[^A-Za-z0-9._-]/g, '');
  if (simple && simple === raw && simple !== '') return simple;
  const hash = require('node:crypto').createHash('sha1').update(raw).digest('hex').slice(0, 10);
  return (simple.replace(/^\.+/, '') || 'ev') + '-' + hash;
}

/** Путь решения по идентификатору события. */
function decisionPath(workdir, id) {
  return path.join(decisionsDir(workdir), safeId(id) + '.json');
}

/**
 * Решение по нажатию кнопки: одно событие — одно решение.
 * @returns {{ok:boolean, reason?:string, decided?:object, path?:string, error?:string}}
 */
function applyEventDecision(input = {}) {
  const action = String(input.action || '');
  if (action !== 'take' && action !== 'drop') return { ok: false, reason: 'bad-action' };
  const existing = readDecision(input.workdir, input.id);
  if (existing) return { ok: false, reason: 'already', decided: existing };
  const saved = recordDecision(input);
  if (!saved.ok) return { ok: false, reason: 'write', error: saved.error };
  return { ok: true, path: saved.path };
}

/**
 * Записать решение.
 * @param {{workdir?:string, id:string, action:string, by?:string, text?:string}} input
 * @returns {{ok:boolean, path?:string, error?:string}}
 */
function recordDecision(input = {}) {
  const id = String(input.id || '');
  if (!id) return { ok: false, error: 'нет id события' };
  try {
    const dir = decisionsDir(input.workdir);
    fs.mkdirSync(dir, { recursive: true });
    const target = decisionPath(input.workdir, id);
    const tmp = target + '.tmp';
    const body = JSON.stringify({
      id,
      action: String(input.action || ''),
      by: input.by ? String(input.by) : null,
      text: input.text ? String(input.text).slice(0, 500) : null,
      decidedAt: new Date().toISOString(),
    });
    fs.writeFileSync(tmp, body + '\n');
    fs.renameSync(tmp, target);
    return { ok: true, path: target };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** Прочитать решение (для тестов и приёмника). */
function readDecision(workdir, id) {
  try {
    return JSON.parse(fs.readFileSync(decisionPath(workdir, id), 'utf8'));
  } catch {
    return null;
  }
}

module.exports = { decisionsDir, decisionPath, safeId, recordDecision, readDecision, applyEventDecision };
