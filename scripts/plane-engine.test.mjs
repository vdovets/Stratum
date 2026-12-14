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
  TOPIC_LABELS, THEME_TO_LABEL, MAX_CREATE_DEFAULT, themeOfTitle, labelForTitle,
  shortNameOfTitle, composeSessionTitle, planCreate, CREATE_WINDOW_MS,
  resolveTaskId, planActions, planFolderSync, planTaskSessions, folderIdentifier, themeForSession, mirrorHtml, applyMirrorSection, sectionOf, pruneState, narrowState,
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

/* ---------- сессия без номера: задача заводится сама (SES-5, 13.12) ---------- */

const fresh = (over = {}) => ({ id: 'session-n', title: 'Почта · разбор писем', goal: '', updatedAt: now - MIN, ...over });

test('живая сессия без номера: задача заводится, имя и метка из префикса', () => {
  const { actions } = planActions({ sessions: [fresh()], tasks: tasks([]), now });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, 'create');
  assert.equal(actions[0].name, 'разбор писем');
  assert.equal(actions[0].theme, 'Почта');
  assert.equal(actions[0].label, 'Почта');
  assert.equal(actions[0].archived, false);
});

test('архивная сессия без номера: задача тоже заводится, но помечена как архивная', () => {
  const { actions } = planActions({ sessions: [fresh({ id: 'session-a' })], archived: new Set(['session-a']), tasks: tasks([]), now });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, 'create');
  assert.equal(actions[0].archived, true);
  assert.equal(actions[0].sessionId, 'session-a');
});

test('вчерашняя работа задачу получает, позавчерашняя — нет (окно создания 24 ч)', () => {
  const yesterday = fresh({ updatedAt: now - 20 * 60 * MIN });
  const before = fresh({ id: 'session-b', updatedAt: now - 30 * 60 * MIN });
  const { actions } = planActions({ sessions: [yesterday, before], tasks: tasks([]), now });
  assert.deepEqual(actions.map((a) => a.sessionId), ['session-n']);
  assert.ok(CREATE_WINDOW_MS <= 24 * 60 * MIN);
});

test('старая сессия без номера задачу не получает: свежесть — по окну догона', () => {
  const old = fresh({ updatedAt: now - 4 * 24 * 60 * MIN });
  const { actions } = planActions({ sessions: [old], tasks: tasks([]), now });
  assert.equal(actions.length, 0);
});

test('сессия без времени активности задачу не получает (не угадываем)', () => {
  const noStamp = fresh({ updatedAt: 0 });
  assert.equal(planActions({ sessions: [noStamp], tasks: tasks([]), now }).actions.length, 0);
});

test('создание задач ограничено за прогон, лишние ждут и это видно в отчёте', () => {
  const many = [1, 2, 3, 4, 5].map((i) => fresh({ id: `s-${i}`, title: `Журнал · тема ${i}` }));
  const { actions, notes } = planActions({ sessions: many, tasks: tasks([]), now, maxCreate: 2 });
  assert.equal(actions.filter((a) => a.kind === 'create').length, 2);
  assert.ok(notes.some((n) => n.includes('лимит создания задач')));
});

test('задача с тем же именем не дублируется', () => {
  const existing = { id: 'SES-40', name: 'разбор писем', state: WORK_STATE, stateGroup: 'started', labels: [] };
  const { actions, notes } = planActions({ sessions: [fresh()], tasks: tasks([existing]), now });
  assert.equal(actions.filter((a) => a.kind === 'create').length, 0);
  assert.ok(notes.some((n) => n.includes('SES-40')));
});

test('имя сессии = имя задачи: расхождение подтягивает имя сессии к задаче', () => {
  const state = { sessions: { 'session-n': { taskId: 'SES-41', createdTaskId: 'SES-41', createdAt: now - MIN } } };
  const created = { id: 'SES-41', name: 'разбор писем', state: WORK_STATE, stateGroup: 'started', labels: [] };
  const { actions } = planActions({ sessions: [fresh()], tasks: tasks([created]), now, state });
  assert.equal(actions.filter((a) => a.kind === 'create').length, 0);
  const rename = actions.find((a) => a.kind === 'rename-session');
  assert.ok(rename, 'ожидали синхронизацию имени сессии');
  assert.equal(rename.title, 'разбор писем');
});

test('архивная задача, заведённая движком, закрывается тем же окном 5 минут', () => {
  const state = { sessions: { 'session-a': { taskId: 'SES-42', createdTaskId: 'SES-42', archivedAt: now - 6 * MIN } } };
  const made = { id: 'SES-42', name: 'разбор писем', state: WORK_STATE, stateGroup: 'started' };
  const { actions } = planActions({ sessions: [fresh({ id: 'session-a' })], archived: new Set(['session-a']), tasks: tasks([made]), now, state });
  const done = actions.find((a) => a.kind === 'done');
  assert.ok(done, 'ожидали закрытие');
  assert.equal(done.taskId, 'SES-42');
});

/* ---------- метки тем ---------- */

test('список меток фиксирован: 8–10 штук, без выдуманных', () => {
  assert.ok(TOPIC_LABELS.length >= 8 && TOPIC_LABELS.length <= 10);
  for (const label of TOPIC_LABELS) assert.equal(typeof label, 'string');
  for (const label of Object.values(THEME_TO_LABEL)) assert.ok(TOPIC_LABELS.includes(label), `${label} вне списка`);
});

test('метка берётся по префиксу имени и только из списка', () => {
  assert.equal(labelForTitle('Планер · SES-5 Пульт'), 'Планер');
  assert.equal(labelForTitle('Долги · очередь'), 'Планер');
  assert.equal(labelForTitle('Разное · что-то'), null);
  assert.equal(labelForTitle('Без разделителя'), null);
  assert.equal(themeOfTitle('Сервер · хост'), 'Сервер');
});

test('живая сессия с номером получает метку, повторно — нет', () => {
  const bare = { id: 'SES-15', name: 'Движок', state: WORK_STATE, stateGroup: 'started', labels: [] };
  const first = planActions({ sessions: [session()], tasks: tasks([bare]), now });
  const label = first.actions.find((a) => a.kind === 'label');
  assert.ok(label);
  assert.equal(label.label, 'Планер');

  const tagged = { ...bare, labels: ['Планер'] };
  const second = planActions({ sessions: [session()], tasks: tasks([tagged]), now });
  assert.equal(second.actions.filter((a) => a.kind === 'label').length, 0);
});

/* ---------- имя при переименовании ---------- */

test('имя сессии после создания задачи не выходит за границы правила', () => {
  const long = 'Журнал · ' + 'очень длинное название темы сессии '.repeat(3);
  const title = composeSessionTitle({ theme: 'Журнал', code: 'SES-77', name: shortNameOfTitle(long) });
  assert.ok(title.length <= 60, `${title.length} символов`);
  assert.ok(title.startsWith('Журнал · SES-77 '));
});

test('без префикса темы задача создаётся, но сессия не переименовывается', () => {
  const plain = fresh({ title: 'Проверить стабильность Portainer и удалить старьё' });
  const { actions } = planActions({ sessions: [plain], tasks: tasks([]), now });
  assert.equal(actions[0].kind, 'create');
  assert.equal(actions[0].rename, false);
  assert.equal(actions[0].label, null);
});

test('ключевые слова доступны помощнику, но движок старые имена не трогает', () => {
  assert.equal(themeForSession('Свод долгов регламента'), 'Долги');
  assert.equal(themeForSession('Совсем непонятная заметка'), 'Разное');
  const plain = fresh({ title: '# Витрина Spiral Stratum 2' });
  const { actions } = planActions({ sessions: [plain], tasks: tasks([]), now });
  assert.equal(actions[0].kind, 'create');
  assert.equal(actions[0].rename, false);
});

test('создание не срабатывает для служебной сессии и для имени короче трёх символов', () => {
  assert.equal(planCreate({ session: fresh({ title: 'ежедневный дайджест' }), prev: {}, isArchived: false, now, lookbackMs: 3 * 24 * 60 * MIN, tasks: tasks([]), notes: [], plannedNames: new Set(), createCount: 0, maxCreate: MAX_CREATE_DEFAULT }), null);
  assert.equal(planCreate({ session: fresh({ title: 'Ок' }), prev: {}, isArchived: false, now, lookbackMs: 3 * 24 * 60 * MIN, tasks: tasks([]), notes: [], plannedNames: new Set(), createCount: 0, maxCreate: MAX_CREATE_DEFAULT }), null);
});

test('состояние помнит созданную задачу: createdAt не даёт записи исчезнуть', () => {
  const state = { sessions: { gone: { taskId: 'SES-50', createdTaskId: 'SES-50', createdAt: now - MIN } } };
  const pruned = pruneState(state, { sessions: [], now, maxAgeMs: 3 * 24 * 60 * MIN });
  assert.ok(pruned.sessions.gone, 'запись о только что созданной задаче должна остаться');
});

/* ---------- находки стража Логика 13.12 ---------- */

test('лимит создания отдаётся живым сессиям, а не архивным', () => {
  const liveOne = fresh({ id: 'live-1', title: 'Почта · живая работа' });
  const archived = [1, 2, 3].map((i) => fresh({ id: `arc-${i}`, title: `Журнал · архив ${i}` }));
  const { actions } = planActions({
    sessions: [liveOne, ...archived],
    archived: new Set(archived.map((s) => s.id)),
    tasks: tasks([]),
    now,
    maxCreate: 1,
  });
  const created = actions.filter((a) => a.kind === 'create');
  assert.equal(created.length, 1);
  assert.equal(created[0].sessionId, 'live-1');
});

test('окно в одной сессии не даёт закрыть задачу по другой сессии той же задачи', () => {
  const state = {
    sessions: {
      'arc-a': { taskId: 'SES-60', archivedAt: now - 2 * MIN },
      'arc-b': { taskId: 'SES-60', archivedAt: now - 9 * MIN },
    },
  };
  const task = { id: 'SES-60', name: 'Общая', state: WORK_STATE, stateGroup: 'started' };
  const { actions, notes } = planActions({
    sessions: [
      fresh({ id: 'arc-a', title: 'Планер · SES-60 общая' }),
      fresh({ id: 'arc-b', title: 'Планер · SES-60 общая' }),
    ],
    archived: new Set(['arc-a', 'arc-b']),
    tasks: tasks([task]),
    state,
    now,
  });
  assert.equal(actions.filter((a) => a.kind === 'done').length, 0);
  assert.ok(actions.some((a) => a.kind === 'pending'));
  assert.ok(notes.some((n) => n.includes('ещё ждёт окна')));
});

test('две архивные сессии одной задачи закрывают её один раз за прогон', () => {
  const state = {
    sessions: {
      'arc-a': { taskId: 'SES-61', archivedAt: now - 9 * MIN },
      'arc-b': { taskId: 'SES-61', archivedAt: now - 8 * MIN },
    },
  };
  const task = { id: 'SES-61', name: 'Общая', state: WORK_STATE, stateGroup: 'started' };
  const { actions, notes } = planActions({
    sessions: [
      fresh({ id: 'arc-a', title: 'Планер · SES-61 общая' }),
      fresh({ id: 'arc-b', title: 'Планер · SES-61 общая' }),
    ],
    archived: new Set(['arc-a', 'arc-b']),
    tasks: tasks([task]),
    state,
    now,
  });
  assert.equal(actions.filter((a) => a.kind === 'done').length, 1);
  assert.ok(notes.some((n) => n.includes('уже закрываем в этом прогоне')));
});

test('ночной пульс хоста — служебная сессия: задачу не получает', () => {
  const night = fresh({ id: 'night-pulse', title: 'Ночной пульс хоста в тему «Хост» · 2026-12-14' });
  const { actions } = planActions({ sessions: [night], tasks: tasks([]), now });
  assert.equal(actions.length, 0);
});

/* ---------- виртуальные папки DSH → проекты Plane ---------- */

const folderTasks = new Map([
  ['SES-49', { id: 'SES-49', taskId: 'SES-49', issueId: 'issue-49', projectId: 'proj-ses', project: 'SES', slug: 'workspace', name: 'Свод долгов' }],
  ['SES-50', { id: 'SES-50', taskId: 'SES-50', issueId: 'issue-50', projectId: 'proj-ses', project: 'SES', slug: 'workspace', name: 'Рука' }],
]);
const folderProjects = new Map([['workspace:SES', { id: 'proj-ses', identifier: 'SES', slug: 'workspace', name: 'Сессии' }]]);
const folderWorkspaces = new Map([['ws-dsh', 'workspace']]);
const folder = (over = {}) => ({ id: 'f1', name: 'Регламентные сессии', workspaceId: 'ws-dsh', ...over });

test('папка DSH без проекта: новый проект и миграция задачи из SES', () => {
  const plan = planFolderSync({
    folders: [folder()], assignments: { s1: 'f1' }, workspaceSlugs: folderWorkspaces, projects: folderProjects,
    tasks: folderTasks, sessionTaskIds: { s1: 'SES-49' }, prevFolders: {},
  });
  assert.equal(plan.actions.length, 1);
  const action = plan.actions[0];
  assert.equal(action.projectAction, 'create');
  assert.equal(action.projectIdentifier, 'RS');
  assert.deepEqual(action.migrate.map((m) => m.taskId), ['SES-49']);
  assert.deepEqual(action.migrate[0].sessionIds, ['s1']);
  assert.equal(plan.nextFolders.f1.identifier, 'RS');
  assert.equal(plan.nextFolders.f1.projectId, null);
});

test('существующий проект папки: задача уже внутри — миграции нет', () => {
  const projects = new Map([
    ['workspace:SES', { id: 'proj-ses', identifier: 'SES', slug: 'workspace', name: 'Сессии' }],
    ['workspace:RS', { id: 'proj-rs', identifier: 'RS', slug: 'workspace', name: 'Регламентные сессии' }],
  ]);
  const tasks = new Map([['RS-7', { id: 'RS-7', taskId: 'RS-7', issueId: 'issue-7', projectId: 'proj-rs', project: 'RS', slug: 'workspace' }]]);
  const plan = planFolderSync({
    folders: [folder()], assignments: { s1: 'f1' }, workspaceSlugs: folderWorkspaces, projects,
    tasks, sessionTaskIds: { s1: 'RS-7' },
    prevFolders: { f1: { projectId: 'proj-rs', identifier: 'RS', slug: 'workspace', name: 'Регламентные сессии' } },
  });
  assert.equal(plan.actions[0].projectAction, 'exists');
  assert.equal(plan.actions[0].projectId, 'proj-rs');
  assert.equal(plan.actions[0].migrate.length, 0);
});

test('переименование папки: проект переименовывается по своему id', () => {
  const projects = new Map([
    ['workspace:SES', { id: 'proj-ses', identifier: 'SES', slug: 'workspace', name: 'Сессии' }],
    ['workspace:RS', { id: 'proj-rs', identifier: 'RS', slug: 'workspace', name: 'Старое имя' }],
  ]);
  const plan = planFolderSync({
    folders: [folder({ name: 'Новое имя' })], assignments: {}, workspaceSlugs: folderWorkspaces, projects,
    tasks: folderTasks, sessionTaskIds: {},
    prevFolders: { f1: { projectId: 'proj-rs', identifier: 'RS', slug: 'workspace', name: 'Старое имя' } },
  });
  assert.equal(plan.actions[0].projectAction, 'rename');
  assert.equal(plan.actions[0].renameFrom, 'Старое имя');
  assert.equal(plan.nextFolders.f1.name, 'Новое имя');
});

test('идентификатор проекта папки уникален и переживает коллизию', () => {
  assert.equal(folderIdentifier('Регламентные сессии', new Set()), 'RS');
  assert.equal(folderIdentifier('Регламентные сессии', new Set(['RS'])), 'RS2');
  assert.equal(folderIdentifier('Крипта', new Set()), 'KRIPT');
});

test('папка без рабочей области пропускается с заметкой', () => {
  const plan = planFolderSync({
    folders: [folder({ workspaceId: 'ws-other' })], assignments: {}, workspaceSlugs: folderWorkspaces,
    projects: folderProjects, tasks: folderTasks, sessionTaskIds: {}, prevFolders: {},
  });
  assert.equal(plan.actions.length, 0);
  assert.match(plan.notes.join(' '), /рабочая область ws-other не найдена/);
});

test('pruneState и narrowState сохраняют реестр папок', () => {
  assert.deepEqual(pruneState({ sessions: {}, folders: { f1: { projectId: 'p1' } } }, { sessions: [] }).folders, { f1: { projectId: 'p1' } });
  assert.deepEqual(narrowState({ sessions: {}, folders: { f1: { projectId: 'p1' } } }, { sessions: {} }, 'SES-1').folders, { f1: { projectId: 'p1' } });
});

test('проект Plane без папки DSH → создать папку DSH (кроме SES)', () => {
  const projects = new Map([
    ['workspace:SES', { id: 'proj-ses', identifier: 'SES', slug: 'workspace', name: 'Сессии' }],
    ['workspace:TGB', { id: 'proj-tgb', identifier: 'TGB', slug: 'workspace', name: 'ТГ Бот' }],
  ]);
  const plan = planFolderSync({
    folders: [], assignments: {}, workspaceSlugs: folderWorkspaces, projects,
    tasks: folderTasks, sessionTaskIds: {}, prevFolders: {},
  });
  assert.equal(plan.actions.length, 1);
  assert.equal(plan.actions[0].folderCreate, true);
  assert.equal(plan.actions[0].folderId, 'f-plane-proj-tgb');
  assert.equal(plan.actions[0].name, 'ТГ Бот');
  assert.equal(plan.nextFolders['f-plane-proj-tgb'].projectId, 'proj-tgb');
});

test('проект Plane переименован → переименовывается папка DSH', () => {
  const projects = new Map([
    ['workspace:TGB', { id: 'proj-tgb', identifier: 'TGB', slug: 'workspace', name: 'ТГ Бот 2' }],
  ]);
  const plan = planFolderSync({
    folders: [folder({ id: 'f1', name: 'ТГ Бот' })], assignments: {}, workspaceSlugs: folderWorkspaces, projects,
    tasks: folderTasks, sessionTaskIds: {},
    prevFolders: { f1: { projectId: 'proj-tgb', identifier: 'TGB', slug: 'workspace', name: 'ТГ Бот' } },
  });
  assert.equal(plan.actions[0].projectAction, 'exists');
  assert.deepEqual(plan.actions[0].folderRename, { folderId: 'f1', name: 'ТГ Бот 2', from: 'ТГ Бот' });
  assert.equal(plan.nextFolders.f1.name, 'ТГ Бот 2');
});

test('имя сессии изменили в DSH → меняем имя задачи', () => {
  const state = { sessions: { 'session-1': { taskId: 'SES-15', syncedTitle: 'Старое имя' } } };
  const task = { id: 'SES-15', name: 'Старое имя', state: WORK_STATE, stateGroup: 'started', labels: [] };
  const { actions } = planActions({ sessions: [session({ title: 'Новое имя' })], tasks: tasks([task]), now, state });
  const a = actions.find((x) => x.kind === 'rename-task');
  assert.ok(a);
  assert.equal(a.name, 'Новое имя');
});
test('имя задачи изменили в Plane → меняем имя сессии', () => {
  const state = { sessions: { 'session-1': { taskId: 'SES-15', syncedTitle: 'Старое имя' } } };
  const task = { id: 'SES-15', name: 'Задача из Plane', state: WORK_STATE, stateGroup: 'started', labels: [] };
  const { actions } = planActions({ sessions: [session({ title: 'Старое имя' })], tasks: tasks([task]), now, state });
  const a = actions.find((x) => x.kind === 'rename-session');
  assert.ok(a);
  assert.equal(a.title, 'Задача из Plane');
});
test('задача закрыта в Plane → сессия в архив DSH', () => {
  const task = { id: 'SES-15', name: 'Задача', state: DONE_STATE, stateGroup: 'completed', labels: [] };
  const { actions } = planActions({ sessions: [session({ title: 'Задача' })], tasks: tasks([task]), now, state: { sessions: { 'session-1': { taskId: 'SES-15', syncedTitle: 'Задача' } } } });
  assert.ok(actions.find((x) => x.kind === 'archive-session'));
});
test('задача открыта в Plane, сессия была архивирована из Plane → вернуть из архива', () => {
  const task = { id: 'SES-15', name: 'Задача', state: WORK_STATE, stateGroup: 'started', labels: [] };
  const state = { sessions: { 'session-1': { taskId: 'SES-15', archivedByPlane: true, archivedAt: now - 30 * MIN } } };
  const { actions } = planActions({ sessions: [session({ title: 'Задача' })], archived: new Set(['session-1']), tasks: tasks([task]), now, state });
  assert.ok(actions.find((x) => x.kind === 'unarchive-session'));
});

test('задача в проекте-папке без сессии → создать сессию в DSH', () => {
  const tasks = new Map([
    ['RS-9', { id: 'RS-9', taskId: 'RS-9', issueId: 'i9', projectId: 'p-rs', project: 'RS', slug: 'workspace', name: 'Новая задача', stateGroup: 'started' }],
    ['SES-9', { id: 'SES-9', taskId: 'SES-9', issueId: 'i10', projectId: 'p-ses', project: 'SES', slug: 'workspace', name: 'Без папки', stateGroup: 'started' }],
    ['RS-10', { id: 'RS-10', taskId: 'RS-10', issueId: 'i11', projectId: 'p-rs', project: 'RS', slug: 'workspace', name: 'Готова', stateGroup: 'completed' }],
  ]);
  const { actions } = planTaskSessions({
    tasks, boundTaskIds: new Set(), projectFolders: new Map([['p-rs', 'f1']]),
    prevTaskSessions: {},
  });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].taskId, 'RS-9');
  assert.equal(actions[0].folderId, 'f1');
});
