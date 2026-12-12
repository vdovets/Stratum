/**
 * @file scripts/plane-engine.test.mjs
 * @role Тесты ядра движка «сессия ↔ задача»: переходы статусов, окно 5 минут,
 *       одна задача на сессию, зеркало плана и цели.
 * @uses node:test, node:assert, scripts/lib/plane-engine-core.mjs
 * @invariants Без сети и без файлов: время и состояние — аргументами.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARCHIVE_GRACE_MS, WORK_STATE, DONE_STATE, MIRROR_START, MIRROR_TAIL,
  resolveTaskId, planActions, mirrorHtml, applyMirrorSection, sectionOf, pruneState, narrowState,
} from './lib/plane-engine-core.mjs';

const now = Date.parse('2026-12-12T17:00:00Z');
const MIN = 60 * 1000;

const tasks = (list) => new Map(list.map((t) => [t.id, t]));
const backlog = { id: 'SES-15', state: 'Бэклог', stateGroup: 'backlog' };
const inWork = { id: 'SES-15', state: WORK_STATE, stateGroup: 'started' };
const done = { id: 'SES-15', state: DONE_STATE, stateGroup: 'completed' };
const session = (over = {}) => ({ id: 'session-1', title: 'Планер · SES-15 Движок', goal: '', ...over });

test('номер задачи — сначала из названия, потом из цели', () => {
  assert.deepEqual(resolveTaskId({ title: 'Планер · SES-15 Движок', goal: '' }), { id: 'SES-15', extra: [] });
  assert.deepEqual(resolveTaskId({ title: 'Планер', goal: 'сделать SES-12' }), { id: 'SES-12', extra: [] });
  assert.deepEqual(resolveTaskId({ title: '', goal: '' }), { id: null, extra: [] });
});

test('старый номер переносится по карте переходов', () => {
  const aliases = new Map([['SO-4', 'SES-15']]);
  assert.deepEqual(resolveTaskId({ title: 'workspace · SO-4 + SO-5 движок' }, aliases), { id: 'SES-15', extra: ['SO-5'] });
});

test('живая сессия и задача в бэклоге → «В работе»', () => {
  const { actions } = planActions({ sessions: [session()], tasks: tasks([backlog]), now });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, 'start');
  assert.equal(actions[0].to, WORK_STATE);
});

test('живая сессия и задача уже в работе → действий нет', () => {
  const { actions } = planActions({ sessions: [session()], tasks: tasks([inWork]), now });
  assert.equal(actions.length, 0);
});

test('архив: первый прогон только запоминает время, задачу не закрывает', () => {
  const { actions, nextState } = planActions({
    sessions: [session()], archived: new Set(['session-1']), tasks: tasks([inWork]), now,
  });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, 'pending');
  assert.equal(nextState.sessions['session-1'].archivedAt, now);
});

test('окно 5 минут: 3 минуты — ждём, 6 минут — «Готово»', () => {
  const state = { sessions: { 'session-1': { taskId: 'SES-15', archivedAt: now - 3 * MIN } } };
  const early = planActions({ sessions: [session()], archived: new Set(['session-1']), tasks: tasks([inWork]), now, state });
  assert.equal(early.actions[0].kind, 'pending');
  assert.equal(early.actions[0].remainsMs, ARCHIVE_GRACE_MS - 3 * MIN);

  const late = planActions({ sessions: [session()], archived: new Set(['session-1']), tasks: tasks([inWork]), now, state: { sessions: { 'session-1': { taskId: 'SES-15', archivedAt: now - 6 * MIN } } } });
  assert.equal(late.actions[0].kind, 'done');
  assert.equal(late.actions[0].to, DONE_STATE);
  assert.equal(late.nextState.sessions['session-1'].closedAt, now);
});

test('вернулась до окна — ни закрытия, ни открытия', () => {
  const state = { sessions: { 'session-1': { taskId: 'SES-15', archivedAt: now - 2 * MIN } } };
  const { actions, nextState } = planActions({ sessions: [session()], archived: new Set(), tasks: tasks([inWork]), now, state });
  assert.equal(actions.length, 0);
  assert.equal(nextState.sessions['session-1'].archivedAt, undefined);
});

test('вернулась после закрытия — задача открывается заново', () => {
  const state = { sessions: { 'session-1': { taskId: 'SES-15', closedAt: now - 10 * MIN } } };
  const { actions } = planActions({ sessions: [session()], archived: new Set(), tasks: tasks([done]), now, state });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, 'reopen');
});

test('задача, которую не начинали, из архива не закрывается', () => {
  const state = { sessions: { 'session-1': { taskId: 'SES-15', archivedAt: now - 30 * MIN } } };
  const { actions, notes } = planActions({ sessions: [session()], archived: new Set(['session-1']), tasks: tasks([backlog]), now, state });
  assert.equal(actions.length, 0);
  assert.match(notes.join(' '), /Бэклог/);
});

test('«Ждёт меня» из архива не закрывается — это человек, а не работа', () => {
  const waiting = { id: 'SES-15', state: 'Ждёт меня', stateGroup: 'started' };
  const state = { sessions: { 'session-1': { taskId: 'SES-15', archivedAt: now - 30 * MIN } } };
  const { actions, notes } = planActions({ sessions: [session()], archived: new Set(['session-1']), tasks: tasks([waiting]), now, state });
  assert.equal(actions.length, 0);
  assert.match(notes.join(' '), /Ждёт меня/);
});

test('переход в новую сессию: архив старой не закрывает задачу живой', () => {
  const state = { sessions: { old: { taskId: 'SES-15', archivedAt: now - 30 * MIN } } };
  const old = session({ id: 'old' });
  const fresh = session({ id: 'new' });
  const { actions, notes } = planActions({ sessions: [old, fresh], archived: new Set(['old']), tasks: tasks([inWork]), now, state });
  assert.equal(actions.length, 0);
  assert.match(notes.join(' '), /продолжается в живой сессии/);
});

test('отменённую задачу не открываем и не закрываем', () => {
  const cancelled = { id: 'SES-15', state: 'Отменено', stateGroup: 'cancelled' };
  const { actions } = planActions({ sessions: [session()], tasks: tasks([cancelled]), now });
  assert.equal(actions.length, 0);
});

test('служебная сессия и субагент не трогаются', () => {
  const service = planActions({ sessions: [session({ id: 's2', title: 'Сверка Plane ↔ DSH в тему' })], tasks: tasks([backlog]), now });
  assert.equal(service.actions.length, 0);
  const sub = planActions({ sessions: [session({ id: 's3', subagent: true })], tasks: tasks([backlog]), now });
  assert.equal(sub.actions.length, 0);
});

test('сессия без номера задачи не получает статус', () => {
  const { actions } = planActions({ sessions: [session({ title: 'Просто разговор' })], tasks: tasks([backlog]), now });
  assert.equal(actions.length, 0);
});

test('два номера в имени — берём первый и говорим об этом', () => {
  const second = { id: 'SES-14', state: 'Бэклог', stateGroup: 'backlog' };
  const { actions, notes } = planActions({
    sessions: [session({ title: 'Планер · SES-15 Движок + SES-14 Сверка' })],
    tasks: tasks([backlog, second]), now,
  });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].taskId, 'SES-15');
  assert.match(notes.join(' '), /один/);
});

test('архив старше окна догона не закрывает задачу', () => {
  const state = { sessions: { 'session-1': { taskId: 'SES-15', archivedAt: now - 5 * 24 * 60 * MIN } } };
  const { actions, notes } = planActions({ sessions: [session()], archived: new Set(['session-1']), tasks: tasks([inWork]), now, state });
  assert.equal(actions.length, 0);
  assert.match(notes.join(' '), /архив старше/);
});

test('архивная сессия из состояния дожимается, даже если её нет в живом списке', () => {
  const state = { sessions: { 'session-9': { taskId: 'SES-15', archivedAt: now - 10 * MIN } } };
  const { actions } = planActions({ sessions: [], archived: new Set(['session-9']), tasks: tasks([inWork]), now, state });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, 'done');
});

test('зеркало: секция между маркерами, текст человека не стирается', () => {
  const section = mirrorHtml({ goal: 'Движок', todos: [{ content: 'a', status: 'completed' }, { content: 'b', status: 'in_progress' }], day: '2026-12-12', sessionId: 'session-abcdefgh' });
  assert.ok(section.startsWith(MIRROR_START));
  assert.ok(section.includes(MIRROR_TAIL));
  assert.ok(section.endsWith('</p>'));
  assert.match(section, /Цель:<\/b> Движок/);
  assert.match(section, /План \(1\/2\)/);
  assert.match(section, /✅ a/);
  assert.match(section, /✅|▶️ b/);

  const withHuman = '<p>Ручной текст</p>';
  const added = applyMirrorSection(withHuman, section);
  assert.ok(added.startsWith(withHuman));
  assert.equal(sectionOf(added), section);

  const changed = mirrorHtml({ goal: 'Другая', todos: [], day: '2026-12-13' });
  const replaced = applyMirrorSection(added, changed);
  assert.ok(replaced.startsWith(withHuman));
  assert.equal(sectionOf(replaced), changed);
  assert.ok(!replaced.includes('Движок'));
});

test('зеркало идемпотентно: тот же текст — та же секция', () => {
  const section = mirrorHtml({ goal: 'X', todos: [{ content: 'a', status: 'pending' }], day: '2026-12-12' });
  const once = applyMirrorSection('', section);
  const twice = applyMirrorSection(once, section);
  assert.equal(once, twice);
});

test('план неизвестен — честная строка, а не «пусто»', () => {
  assert.match(mirrorHtml({ goal: 'X', todos: null }), /План: неизвестен/);
  assert.match(mirrorHtml({ goal: 'X', todos: [] }), /План: не задан/);
});

test('состояние не растёт: старые записи вычищаются', () => {
  const state = { sessions: { old: { taskId: 'SES-1', closedAt: now - 10 * 24 * 60 * MIN }, live: { taskId: 'SES-2', archivedAt: now - MIN } } };
  const pruned = pruneState(state, { sessions: [{ id: 'live' }], now });
  assert.equal(pruned.sessions.old, undefined);
  assert.ok(pruned.sessions.live);
});

test('второй номер в цели тоже защищает задачу от закрытия (находка Логика)', () => {
  const state = { sessions: { old: { taskId: 'SES-15', archivedAt: now - 30 * MIN } } };
  const old = session({ id: 'old' });
  const other = { id: 'new', title: 'Планер · SES-16 Другое', goal: 'попутно SES-15', goalPhase: 'active' };
  const tasksMap = tasks([inWork, { id: 'SES-16', state: 'Бэклог', stateGroup: 'backlog' }]);
  const { actions, notes } = planActions({ sessions: [old, other], archived: new Set(['old']), tasks: tasksMap, now, state });
  assert.equal(actions.find((a) => a.kind === 'done'), undefined);
  assert.match(notes.join(' '), /продолжается в живой сессии/);
});

test('служебная сессия с номером в заголовке не двигает статус (находка Логика)', () => {
  const service = { id: 'srv', title: 'Сверка Plane ↔ DSH · SES-15', goal: '' };
  const live = planActions({ sessions: [service], tasks: tasks([backlog]), now });
  assert.equal(live.actions.length, 0);
  const state = { sessions: { srv: { taskId: 'SES-15', archivedAt: now - 30 * MIN } } };
  const arch = planActions({ sessions: [service], archived: new Set(['srv']), tasks: tasks([inWork]), now, state });
  assert.equal(arch.actions.length, 0);
});

test('старый архив не закрывает задачу: lookback считается по последней активности (находка Логика)', () => {
  const stale = session({ id: 'old', updatedAt: now - 10 * 24 * 60 * MIN });
  const { actions, notes } = planActions({ sessions: [stale], archived: new Set(['old']), tasks: tasks([inWork]), now, state: { sessions: {} } });
  assert.equal(actions.length, 0);
  assert.match(notes.join(' '), /архив старше/);
});

test('свежий архив всё-таки начинает отсчёт', () => {
  const fresh = session({ id: 'old', updatedAt: now - 10 * MIN });
  const { actions } = planActions({ sessions: [fresh], archived: new Set(['old']), tasks: tasks([inWork]), now, state: { sessions: {} } });
  assert.equal(actions[0].kind, 'pending');
});

test('повреждённая секция зеркала не дописывается заново (находка Логика)', () => {
  const section = mirrorHtml({ goal: 'X', todos: [{ content: 'a', status: 'pending' }], day: '2026-12-12' });
  const broken = `${MIRROR_START}<p>человек всё сломал</p>`;
  assert.equal(applyMirrorSection(broken, section), broken);
});

test('--task сужает состояние: чужие записи не перезаписываются (находка Методиста)', () => {
  const prev = { sessions: { a: { taskId: 'SES-1', archivedAt: 1 }, b: { taskId: 'SES-15' } } };
  const next = { sessions: { a: { taskId: 'SES-1', archivedAt: now }, b: { taskId: 'SES-15' } } };
  const narrowed = narrowState(prev, next, 'SES-15');
  assert.equal(narrowed.sessions.a.archivedAt, 1, 'чужая запись (SES-1) осталась как была');
  assert.equal(narrowed.sessions.b.taskId, 'SES-15');
});
