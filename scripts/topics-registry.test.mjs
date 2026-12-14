/**
 * @file scripts/topics-registry.test.mjs
 * @role Тесты реестра тем: область по пути, строка «папка → тема → номер → сессия →
 *       группа», расхождения видны флагами.
 * @uses node:test, node:assert, scripts/topics-registry.mjs
 * @invariants Без сети: строки собираются из переданных данных.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf, registryRows, registryLine, topicTheme, topicsFromBridge, topicsFromEndpoint } from './topics-registry.mjs';

const tasks = (list) => new Map(list.map((t) => [t.id, t]));
const session = (over = {}) => ({
  id: 'session-1', cwd: '/workspace', title: 'Планер · SES-5 Пульт', goal: '', subagent: false, ...over,
});

test('область = папка: самый длинный путь выигрывает', () => {
  assert.equal(areaOf('/workspace'), 'workspace');
  assert.equal(areaOf('/workspace/projects/crypto'), 'crypto');
  assert.equal(areaOf('/workspace/projects/crypto/deep'), 'crypto');
  assert.equal(areaOf('/workspace/projects/journal'), 'journal');
  assert.equal(areaOf('/workspace/projects/journal/2026'), 'journal');
  assert.equal(areaOf(''), 'workspace');
});

test('строка реестра: папка, тема, номер, сессия и группа в одном месте', () => {
  const rows = registryRows({
    sessions: [session()],
    tasks: tasks([{ id: 'SES-5', name: 'Пульт', state: 'В работе', stateGroup: 'started', labels: ['Планер'] }]),
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].area, 'workspace');
  assert.equal(rows[0].theme, 'Планер');
  assert.equal(rows[0].id, 'SES-5');
  assert.equal(rows[0].status, 'живая');
  assert.deepEqual(rows[0].labels, ['Планер']);
  assert.equal(rows[0].flags.length, 0);
  assert.equal(rows[0].chatId, null, 'без темы чата нет — витрина покажет текстом');
  assert.match(registryLine(rows[0]), /Stratum chat ai/);
});

test('расхождения видны флагами: нет номера, нет задачи, архив при «В работе»', () => {
  const rows = registryRows({
    sessions: [
      session({ id: 'a', title: 'Без номера' }),
      session({ id: 'b', title: 'Планер · SES-77 Нет в Plane' }),
      session({ id: 'c', title: 'Планер · SES-5 Пульт' }),
    ],
    archived: new Set(['c']),
    tasks: tasks([{ id: 'SES-5', name: 'Пульт', state: 'В работе', stateGroup: 'started', labels: [] }]),
  });
  const byId = new Map(rows.map((r) => [r.session, r]));
  assert.deepEqual(byId.get('a').flags, ['нет номера']);
  assert.deepEqual(byId.get('b').flags, ['нет задачи в Plane']);
  assert.deepEqual(byId.get('c').flags, ['архив, задача «В работе»']);
});

test('задача без сессии — отдельная строка, только для задач в работе', () => {
  const rows = registryRows({
    sessions: [],
    tasks: tasks([
      { id: 'SES-90', name: 'Планер · сирота', state: 'В работе', stateGroup: 'started', labels: [] },
      { id: 'SES-91', name: 'Планер · бэклог', state: 'Бэклог', stateGroup: 'backlog', labels: [] },
    ]),
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'SES-90');
  assert.deepEqual(rows[0].flags, ['задача без сессии']);
  assert.equal(rows[0].status, 'нет сессии');
});

test('служебные сессии и субагенты в реестр не попадают', () => {
  const rows = registryRows({
    sessions: [session({ id: 's1', title: 'ежедневный дайджест' }), session({ id: 's2', subagent: true })],
    tasks: tasks([]),
  });
  assert.equal(rows.length, 0);
});

test('второй номер в цели привязывает строку к задаче (как у движка)', () => {
  const rows = registryRows({
    sessions: [session({ title: 'Планер', goal: 'продолжить SES-5' })],
    tasks: tasks([{ id: 'SES-5', name: 'Пульт', state: 'В работе', stateGroup: 'started', labels: [] }]),
  });
  assert.equal(rows[0].id, 'SES-5');
  assert.equal(rows[0].flags.length, 0);
});

test('задача, заведённая движком без переименования, берётся из состояния', () => {
  const rows = registryRows({
    sessions: [session({ id: 's-x', title: 'Без префикса темы' })],
    tasks: tasks([{ id: 'SES-55', name: 'Без префикса темы', state: 'В работе', stateGroup: 'started', labels: [] }]),
    state: { sessions: { 's-x': { taskId: 'SES-55', createdTaskId: 'SES-55' } } },
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'SES-55');
  assert.deepEqual(rows[0].flags, ['номер из состояния']);
});

test('тема из имени Telegram-темы: часть после последней «·»', () => {
  assert.equal(topicTheme('workspace · Крипта'), 'Крипта');
  assert.equal(topicTheme('Алёрты'), 'Алёрты');
  assert.equal(topicTheme('crypto · journal · Газета'), 'journal · Газета');
  assert.equal(topicTheme(''), '');
});

test('связи сессий с темами берутся из состояния моста', () => {
  const map = topicsFromBridge({
    bindings: {
      '-100:77': { chatId: -100, threadId: 77, sessionId: 's1', topicName: 'workspace · Крипта' },
      '-100:78': { chatId: -100, threadId: 78, sessionId: 's2', topicName: 'workspace · Планер' },
      '-100:79': { chatId: -100, threadId: 79 },
    },
  });
  assert.equal(map.size, 2);
  assert.equal(map.get('s1').threadId, 77);
  assert.equal(map.get('s2').topicName, 'workspace · Планер');
});

test('пустое имя сессии — тема берётся из темы Telegram', () => {
  const rows = registryRows({
    sessions: [session({ id: 's1', title: 'Без префикса', cwd: '/workspace/projects/crypto' })],
    topics: topicsFromBridge({ bindings: { '-100:77': { chatId: -100, threadId: 77, sessionId: 's1', topicName: 'crypto · Крипта' } } }),
  });
  assert.equal(rows[0].theme, 'Крипта');
  assert.equal(rows[0].thread, 77);
  assert.equal(rows[0].chatId, -100, 'чат в строке — для ссылки t.me/c');
  assert.match(registryLine(rows[0]), /#77/);
});

test('префикс имени сессии сильнее темы Telegram', () => {
  const rows = registryRows({
    sessions: [session({ id: 's1', title: 'Планер · SES-5 Пульт' })],
    topics: topicsFromBridge({ bindings: { '-100:77': { chatId: -100, threadId: 77, sessionId: 's1', topicName: 'workspace · Крипта' } } }),
  });
  assert.equal(rows[0].theme, 'Планер');
});

test('устаревшая привязка не заслоняет живую (P1 стража)', () => {
  const map = topicsFromBridge({
    bindings: {
      '-100:10': { chatId: -100, threadId: 10, sessionId: 's1', topicName: 'workspace · Старый', status: 'stale' },
      '-100:11': { chatId: -100, threadId: 11, sessionId: 's1', topicName: 'workspace · Живой', status: 'active', primary: true },
    },
  });
  assert.equal(map.get('s1').threadId, 11);
  assert.equal(map.get('s1').topicName, 'workspace · Живой');
});

test('General-тема: поток 0 показывается числом, а не «?»', () => {
  const rows = registryRows({
    sessions: [session({ id: 's0' })],
    topics: topicsFromBridge({ bindings: { '-100:0': { chatId: -100, threadId: 0, sessionId: 's0', topicName: 'workspace · Главная' } } }),
  });
  assert.equal(rows[0].thread, 0);
  assert.match(registryLine(rows[0]), /#0/);
});

test('ответ эндпоинта моста превращается в ту же карту', () => {
  const map = topicsFromEndpoint({ ok: true, topics: [
    { chatId: -100, threadId: 5, sessionId: 's5', topicName: 'workspace · Крипта', status: 'active', primary: true },
    { chatId: -100, threadId: 6, sessionId: 's6', topicName: 'workspace · Планер', status: 'stale' },
  ] });
  assert.equal(map.size, 2);
  assert.equal(map.get('s5').threadId, 5);
  assert.equal(map.get('s6').status, 'stale');
});

test('живая привязка из эндпоинта важнее устаревшей', () => {
  const map = topicsFromEndpoint({ topics: [
    { chatId: -100, threadId: 5, sessionId: 's1', topicName: 'workspace · Старый', status: 'stale' },
    { chatId: -100, threadId: 7, sessionId: 's1', topicName: 'workspace · Живой', status: 'active', primary: true },
  ] });
  assert.equal(map.get('s1').threadId, 7);
});

test('пустой ответ эндпоинта не ломает реестр', () => {
  assert.equal(topicsFromEndpoint({}).size, 0);
  assert.equal(topicsFromEndpoint({ topics: [] }).size, 0);
});
