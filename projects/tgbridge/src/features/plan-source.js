/**
 * @file src/features/plan-source.js
 * @role Источник снимка проекций для /plan: точный `session/projections`, иначе `session/list`.
 * @exports planSnapshot, planText
 * @uses dsh/client, features/plan
 * @invariants Только чтение; отсутствие `todos` — «неизвестен», а не «пуст».
 *
 * Почему отдельный модуль: это сетевой слой над чистым `plan.js`. В `ops.js`
 * (сервер, логи, Portainer) он жил по историческим причинам — ревью этапа 3.
 */
'use strict';

const { getApi } = require('../dsh/client');
const plan = require('./plan');

/**
 * Снимок проекций сессии для /plan: точный `session/projections`, а если хост
 * такой метод не знает — значения из `session/list` (там есть plan, goal, modelSelection).
 * @param {string} sessionId
 * @returns {Promise<{todos?:Array|null, plan?:object|null, goal?:object|null, model?:object|null}>}
 */
async function planSnapshot(sessionId) {
  const api = await getApi();
  try {
    const exact = await api.call('session/projections', { request: { sessionId } });
    const values = (exact && exact.values) || {};
    return { todos: values.todos || null, plan: values.plan || null, goal: values.goal || null,
      model: values.modelSelection || null, todosKnown: true };
  } catch (e) {
    // Старый хост: `session/projections` нет. В `session/list` нет `todos` (у проекции
    // `summary: false`), поэтому план здесь — «неизвестен», а не «пуст».
    console.error('plan: session/projections недоступен, читаю список:', e.message);
    const list = await api.listSessions();
    const s = (list.items || []).find((x) => x.sessionId === sessionId);
    const v = (s && s.projections && s.projections.values) || {};
    return { todos: null, plan: v.plan || null, goal: v.goal || null,
      model: v.modelSelection || null, todosKnown: false };
  }
}

/**
 * Текст /plan для темы.
 * @param {string} sessionId
 * @returns {Promise<string>}
 */
async function planText(sessionId) {
  if (!sessionId) return 'В этой теме ещё нет сессии. /plan показывает план привязанной сессии.';
  const snapshot = await planSnapshot(sessionId);
  return plan.planCommandText(snapshot);
}

module.exports = { planSnapshot, planText };
