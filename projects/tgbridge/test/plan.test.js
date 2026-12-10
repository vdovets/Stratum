/**
 * @file test/plan.test.js
 * @role Этап 3 триплекса: тексты плана, модели и цели; /plan читает проекции сессии.
 * @uses src/features/plan, src/features/ops
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');

const plan = require('../src/features/plan');

test('план: сводка показывает счётчики и текущий пункт', () => {
  const todos = [
    { content: 'Разобрать журнал', status: 'completed' },
    { content: 'Написать модуль', status: 'in_progress' },
    { content: 'Прогнать тесты', status: 'pending' },
  ];
  const text = plan.todoSummary(todos);
  assert.match(text, /📋 План: 3 пункта/);
  assert.match(text, /✅ 1 · ▶️ 1 · ⬜ 1/);
  assert.match(text, /▶️ Сейчас: Написать модуль/);
});

test('план: русское склонение после числа', () => {
  const one = (n) => plan.todoSummary([{ content: 'x', status: 'pending' }, ...Array.from({ length: n - 1 }, (_, i) => ({ content: 'y' + i, status: 'pending' }))]);
  assert.match(one(1), /1 пункт ·/);
  assert.match(one(2), /2 пункта ·/);
  assert.match(one(4), /4 пункта ·/);
  assert.match(one(5), /5 пунктов ·/);
  assert.match(one(11), /11 пунктов ·/);
  assert.match(one(21), /21 пункт ·/);
});
test('план: пустой план не даёт строки, отпечаток содержимого меняется', () => {
  assert.equal(plan.todoSummary(null), '');
  assert.equal(plan.todoSummary([]), '');
  const a = [{ content: 'x', status: 'pending' }];
  const b = [{ content: 'x', status: 'completed' }];
  assert.notEqual(plan.todoKey(a), plan.todoKey(b));
  assert.equal(plan.todoKey(a), plan.todoKey([{ content: 'x', status: 'pending' }]));
});

test('план: /plan без плана и цели честно говорит, что их нет', () => {
  const text = plan.planCommandText({ todos: null, plan: { active: false, pending: false }, goal: null, model: null });
  assert.match(text, /📋 План сессии/);
  assert.match(text, /Плана нет/);
  assert.match(text, /Цель не задана/);
  assert.doesNotMatch(text, /🧠 Модель/);
});

test('план: неизвестный план — не то же самое, что пустой', () => {
  const unknown = plan.planCommandText({ todos: null, todosKnown: false, plan: null, goal: null, model: null });
  assert.match(unknown, /Пункты плана недоступны/);
  assert.doesNotMatch(unknown, /Плана нет/);
  const empty = plan.planCommandText({ todos: null, todosKnown: true, plan: null, goal: null, model: null });
  assert.match(empty, /Плана нет/);
});

test('план: /plan со списком, режимом, целью и моделью', () => {
  const text = plan.planCommandText({
    todos: [
      { content: 'Первый', status: 'completed' },
      { content: 'Второй', status: 'in_progress' },
    ],
    plan: { active: true, pending: false },
    goal: { goal: { id: 'g1', revision: 1, objective: 'Довести триплекс', phase: 'active' } },
    model: { next: { provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'high' } },
  });
  assert.match(text, /Пунктов: 2, сделано 1, осталось 1/);
  assert.match(text, /✅ 1\. Первый/);
  assert.match(text, /▶️ 2\. Второй/);
  assert.match(text, /Режим плана: включён/);
  assert.match(text, /🎯 Цель: Довести триплекс \(в работе\)/);
  assert.match(text, /🧠 Модель: deepseek-official\/deepseek-flash · усилие high/);
});

test('цель: строки по операциям goal/change', () => {
  const goal = { id: 'g1', revision: 1, objective: 'Собрать мост', phase: 'active' };
  assert.match(plan.goalLine({ operation: 'create', goal }), /🎯 Цель поставлена: Собрать мост/);
  assert.match(plan.goalLine({ operation: 'edit', goal }), /🎯 Цель обновлена/);
  assert.match(plan.goalLine({ operation: 'pause', goal }), /⏸ Цель на паузе/);
  assert.match(plan.goalLine({ operation: 'resume', goal }), /▶️ Цель продолжена/);
  assert.match(plan.goalLine({ operation: 'complete', goal }), /✅ Цель достигнута: Собрать мост/);
  assert.match(plan.goalLine({ operation: 'block', goal: { ...goal, blockedReason: { message: 'нет доступа' } } }), /⛔ Цель заблокирована: нет доступа/);
  assert.match(plan.goalLine({ operation: 'clear' }), /🎯 Цель снята/);
  assert.equal(plan.goalLine(null), null);
});

test('модель: строка появляется только при известном выборе', () => {
  assert.equal(plan.modelLine(null), null);
  assert.equal(plan.modelLine({}), null);
  assert.equal(plan.modelLine({ lastUsed: null, next: null }), null);
  assert.match(plan.modelLine({ lastUsed: { provider: 'p', model: 'm' } }), /🧠 Модель: p\/m$/);
});

test('режим плана: строка смены — включён или выключен', () => {
  assert.match(plan.planModeChangeLine(true), /включён/);
  assert.match(plan.planModeChangeLine(false), /выключен/);
  assert.equal(plan.planModeLine({ active: false, pending: false }), null);
});

// --- /plan читает проекции: точный session/projections, иначе session/list ---
const clientPath = require.resolve('../src/dsh/client');
let apiImpl = null;
require.cache[clientPath] = {
  id: clientPath, filename: clientPath, loaded: true,
  exports: { getApi: async () => apiImpl, apiBase: () => null },
};
const planSource = require('../src/features/plan-source');

const TODOS = [
  { content: 'Снять контракт API', status: 'completed' },
  { content: 'Переписать транспорт', status: 'in_progress' },
];

test('/plan: точный снимок проекций (todos, plan, goal, modelSelection)', async () => {
  apiImpl = {
    call: async (endpoint, args) => {
      assert.equal(endpoint, 'session/projections');
      assert.equal(args.request.sessionId, 'session-a');
      return {
        kind: 'sequenced',
        values: {
          todos: TODOS,
          plan: { active: false, pending: true },
          goal: { goal: { id: 'g', revision: 2, objective: 'Триплекс', phase: 'paused' } },
          modelSelection: { next: { provider: 'deepseek-official', model: 'deepseek-flash' } },
        },
      };
    },
    listSessions: async () => { throw new Error('session/list не должен вызываться'); },
  };
  const text = await planSource.planText('session-a');
  assert.match(text, /✅ 1\. Снять контракт API/);
  assert.match(text, /▶️ 2\. Переписать транспорт/);
  assert.match(text, /переключение ждёт решения/);
  assert.match(text, /🎯 Цель: Триплекс \(на паузе\)/);
  assert.match(text, /🧠 Модель: deepseek-official\/deepseek-flash/);
});

test('/plan: хост без session/projections — запасной путь через session/list', async () => {
  apiImpl = {
    call: async () => { throw new Error('session/projections: not-found'); },
    listSessions: async () => ({ items: [{
      sessionId: 'session-b',
      projections: { values: { plan: { active: true, pending: false }, goal: { goal: { id: 'g', revision: 1, objective: 'Цель из списка', phase: 'active' } } } },
    }] }),
  };
  const text = await planSource.planText('session-b');
  assert.match(text, /Режим плана: включён/);
  assert.match(text, /🎯 Цель: Цель из списка/);
});

test('/plan без сессии в теме не падает', async () => {
  apiImpl = { call: async () => ({}), listSessions: async () => ({ items: [] }) };
  const text = await planSource.planText('');
  assert.match(text, /нет сессии/);
});
