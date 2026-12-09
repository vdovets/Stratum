/**
 * @file test/groups.test.js
 * @role Группы по областям (задание 4): парсинг GROUPS, выбор целевой группы,
 *       создание темы в целевой группе, отсутствие дублей между группами,
 *       каталог /topics по всем группам с меткой и фильтром «эта группа»,
 *       проекция state.groups и документация Community (T-214…T-219).
 * @uses src/config, src/features/groups, src/features/sessions, src/features/topics-index
 * @invariants Telegram подменён fetch-заглушкой; сети нет. Существующие темы
 *             не переносятся и не удаляются — проверяется отсутствие вызовов.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-groups-'));
const MAIN = '-1001111111111';
const CRYPTO = '-1002222222222';

process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_CHATS = MAIN;
process.env.ALLOWED_USERS = '42:owner';
process.env.WORKDIR = WORK;
process.env.BRIDGE_STATE_FILE = path.join(WORK, 'state.json');
process.env.GROUPS = `workspace=${MAIN};crypto=${CRYPTO}`;

const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
let topicId = 700;
let createFails = false;

global.fetch = async (url, options = {}) => {
  const method = String(url).split('/').pop();
  const body = options.body ? JSON.parse(options.body) : null;
  calls.push({ method, body });
  if (method === 'createForumTopic') {
    if (createFails) {
      return { ok: true, json: async () => ({ ok: false, description: 'Bad Request: not enough rights to create a topic' }) };
    }
    topicId += 1;
    return { ok: true, json: async () => ({ ok: true, result: { message_thread_id: topicId } }) };
  }
  return { ok: true, json: async () => ({ ok: true, result: true }) };
};

const { ALLOWED } = require('../src/config');
const groups = require('../src/features/groups');
const index = require('../src/features/topics-index');
const { state } = require('../src/store');
const bindingModel = require('../src/features/bindings');
const { unmappedReport, createTopicForSession } = require('../src/features/sessions');

const CRYPTO_AREA = path.posix.join(WORK, 'projects', 'crypto');
const JOURNAL_AREA = path.posix.join(WORK, 'projects', 'journal');

test('T-214: парсинг GROUPS — области по умолчанию, явная область, мусор отбрасывается', () => {
  const list = groups.parseGroups(`crypto=${CRYPTO};journal=${CRYPTO.slice(0, -1)}3:projects/journal`, { workdir: WORK });
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { name: 'crypto', chatId: Number(CRYPTO), areas: [CRYPTO_AREA], primary: false });
  assert.deepEqual(list[1].areas, [JOURNAL_AREA], 'относительная область считается от WORKDIR');

  const bad = groups.parseGroups('Crypto=123;bad name=-1001;x=/etc', { workdir: WORK });
  assert.equal(bad.length, 0, 'невалидные записи не превращаются в группы');

  const outside = groups.parseGroups(`x=-100444:/etc`, { workdir: WORK });
  assert.equal(outside.length, 0, 'область вне WORKDIR не принимается');

  const dup = groups.parseGroups(`a=-100333;b=-100333`, { workdir: WORK });
  assert.equal(dup.length, 1, 'один чат — одна группа');
});

test('T-214: основная группа — та, чья область ровно WORKDIR', () => {
  const list = groups.parseGroups(`crypto=${CRYPTO};workspace=${MAIN}`, { workdir: WORK });
  assert.equal(list.find((g) => g.primary).chatId, Number(MAIN));
  // Без записи workspace в GROUPS основная — GROUP_ID из ALLOWED_CHATS, а не первая строка.
  const noMain = groups.parseGroups(`a=-100333;b=-100444`, { workdir: WORK });
  assert.equal(noMain.some((g) => g.primary), false, 'первая группа не становится главной по умолчанию');
  assert.equal(groups.primaryChatId(), Number(MAIN), 'основная — из GROUP_ID');
});

test('T-214: groupForArea — самое длинное совпадение, иначе основная', () => {
  const list = [
    { name: 'workspace', chatId: Number(MAIN), areas: [WORK], primary: true },
    { name: 'crypto', chatId: Number(CRYPTO), areas: [CRYPTO_AREA], primary: false },
  ];
  assert.equal(groups.groupForArea(CRYPTO_AREA, list).chatId, Number(CRYPTO));
  assert.equal(groups.groupForArea(path.posix.join(CRYPTO_AREA, 'sub'), list).chatId, Number(CRYPTO));
  assert.equal(groups.groupForArea(path.posix.join(WORK, 'docs'), list).chatId, Number(MAIN));
  assert.equal(groups.groupForArea('', list).chatId, Number(MAIN), 'без области — основная');
});

test('T-214: без GROUPS поведение прежнее — одна основная группа', () => {
  const list = groups.parseGroups('', { workdir: WORK });
  assert.equal(list.length, 0);
  const target = groups.groupForArea(path.posix.join(WORK, 'docs'), list);
  assert.equal(target.chatId, groups.primaryChatId(), 'без списка — основная из конфига');
});

test('T-214: чат из GROUPS допущен, даже если его нет в ALLOWED_CHATS', () => {
  groups.applyGroupsToAllowed();
  assert.ok(ALLOWED.includes(CRYPTO), 'чат группы проходит проверку ALLOWED');
  assert.ok(ALLOWED.includes(MAIN));
});

test('T-215: тема создаётся в целевой группе области, привязка — с её chatId', async () => {
  state.bindings = {};
  calls.length = 0;
  const res = await createTopicForSession({ sessionId: 'session-c1', title: 'Смета', cwd: CRYPTO_AREA });
  assert.equal(res.ok, true);
  const create = calls.find((c) => c.method === 'createForumTopic');
  assert.equal(Number(create.body.chat_id), Number(CRYPTO), 'crypto-сессия уходит в crypto-группу');
  assert.match(create.body.name, /^crypto · Смета/);
  const rec = bindingModel.get(Number(CRYPTO), res.threadId);
  assert.equal(rec.sessionId, 'session-c1');
  const mainCalls = calls.filter((c) => Number(c.body && c.body.chat_id) === Number(MAIN));
  assert.equal(mainCalls.length, 0, 'в основную группу ничего не отправлено');
});

test('T-215: сессия с темой в другой группе не получает вторую', () => {
  const bindingRows = [
    { chatId: Number(MAIN), threadId: 5, sessionId: 'session-old', status: 'active' },
  ];
  const items = [{ sessionId: 'session-old', title: 'Крипта', cwd: CRYPTO_AREA }];
  const all = unmappedReport({ items, bindingRows, archived: new Set(), chatId: null });
  assert.equal(all.candidates.length, 0, 'привязка в любой группе считается привязкой');
});

test('T-206: бот не админ — тема не создаётся, привязки нет, ошибка возвращается', async () => {
  state.bindings = {};
  calls.length = 0;
  createFails = true;
  const res = await createTopicForSession({ sessionId: 'session-c2', title: 'Без прав', cwd: CRYPTO_AREA });
  createFails = false;
  assert.equal(res.ok, false);
  assert.match(res.error, /right/i);
  assert.equal(bindingModel.list().length, 0, 'битая тема не попадает в привязки');
});

test('T-208: state.groups — проекция конфига, повторный вызов ничего не меняет', () => {
  const first = groups.syncGroupsState();
  assert.equal(first, 2, 'основная и crypto');
  assert.deepEqual(Object.keys(state.groups).sort(), [MAIN, CRYPTO].sort());
  assert.equal(state.groups[CRYPTO].name, 'crypto');
  assert.deepEqual(state.groups[CRYPTO].areas, [CRYPTO_AREA]);
  assert.equal(state.groups[MAIN].primary, true);
  assert.equal(groups.syncGroupsState(), 0, 'идемпотентно');
});

test('T-216: /topics видит все группы, метка группы — у неосновной', () => {
  const recs = [
    { chatId: Number(MAIN), threadId: 5, title: 'Портал', status: 'active', area: WORK },
    { chatId: Number(CRYPTO), threadId: 6, title: 'Смета', status: 'active', area: CRYPTO_AREA },
  ].map((r) => ({ ...r, groupLabel: groups.groupLabelOfChat(r.chatId) }));

  const menu = index.menuView(recs, { chatId: Number(MAIN) });
  assert.match(menu.text, /Группы: основная \(1\) · crypto \(1\)/);
  assert.ok(menu.keyboard.inline_keyboard.flat().some((b) => /Эта группа/.test(b.text)),
    'кнопка «эта группа» есть, когда групп несколько');

  const view = index.listView(recs, { section: 'active', page: 1, chatId: Number(MAIN) });
  const buttons = view.keyboard.inline_keyboard.flat();
  const crypto = buttons.find((b) => /Смета/.test(b.text));
  assert.match(crypto.text, /^\[crypto\]/, 'у чужой группы — метка в кнопке');
  assert.equal(crypto.url, `https://t.me/c/${CRYPTO.slice(4)}/6`, 'ссылка ведёт в свою группу');
  const main = buttons.find((b) => /Портал/.test(b.text));
  assert.ok(!/^\[/.test(main.text), 'основная группа без метки');
});

test('T-216: фильтр «эта группа» и разбор аргумента/callback', () => {
  const recs = [
    { chatId: Number(MAIN), threadId: 5, title: 'Портал', status: 'active' },
    { chatId: Number(CRYPTO), threadId: 6, title: 'Смета', status: 'active' },
  ];
  const here = index.listView(recs, { section: 'here', page: 1, hereChatId: Number(CRYPTO), chatId: Number(CRYPTO) });
  assert.match(here.text, /Эта группа · 1/);
  const flat = here.keyboard.inline_keyboard.flat();
  assert.ok(flat.some((b) => /Смета/.test(b.text)));
  assert.ok(!flat.some((b) => /Портал/.test(b.text)), 'чужие группы в фильтр не попадают');

  assert.deepEqual(index.parseArg('эта группа'), { kind: 'here' });
  assert.deepEqual(index.parseArg('here'), { kind: 'here' });
  assert.deepEqual(index.parseCallback('tp:here:2'), { kind: 'here', page: 2 });
});

test('T-217: инструкция Community/папок — в docs/groups.md, бот их не создаёт', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'groups.md'), 'utf8');
  assert.match(doc, /Community/i);
  assert.match(doc, /не созда(ё|е)т/i, 'честно сказано, что бот не создаёт Community');
  assert.match(doc, /GROUPS/);
  assert.match(doc, /откат/i);
});

test('T-219: существующие темы не переносятся и не удаляются', () => {
  // Авто-синхронизация вызывает только createForumTopic и привязку: ни переноса,
  // ни удаления, ни закрытия в маршрутизации групп нет.
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'sessions.js'), 'utf8');
  assert.ok(!/deleteForumTopic|editForumTopic|closeForumTopic/.test(src),
    'маршрутизация групп не трогает чужие темы');
});

test('T-216: «Эта группа» появляется и с одной явной группой (неявная основная)', () => {
  const cryptoOnly = [
    { name: 'crypto', chatId: Number(CRYPTO), areas: [CRYPTO_AREA], primary: false },
  ];
  assert.equal(groups.groupCount(cryptoOnly), 2, 'crypto + неявная основная');
  assert.equal(groups.groupCount([]), 1, 'без GROUPS — одна группа');
  assert.equal(groups.groupCount([
    { name: 'workspace', chatId: Number(MAIN), areas: [WORK], primary: true },
    { name: 'crypto', chatId: Number(CRYPTO), areas: [CRYPTO_AREA], primary: false },
  ]), 2);
});

test('T-218: viewer видит темы только своего чата, владелец — всех групп', () => {
  state.bindings = {
    [`${MAIN}:5`]: { sessionId: 's-main', title: 'Портал', status: 'active', area: WORK, tags: [] },
    [`${CRYPTO}:6`]: { sessionId: 's-crypto', title: 'Смета', status: 'active', area: CRYPTO_AREA, tags: [] },
  };
  const { visibleTopicsRecords } = require('../src/commands');
  const viewer = visibleTopicsRecords(Number(MAIN), 'viewer');
  assert.equal(viewer.length, 1, 'viewer не видит чужую группу');
  assert.equal(viewer[0].chatId, Number(MAIN));
  const owner = visibleTopicsRecords(Number(MAIN), 'owner');
  assert.equal(owner.length, 2, 'владелец видит каталог всех групп');
});

test('T-224: служебную тему «Кросс-тест» маршрутизация групп не создаёт', async () => {
  state.bindings = {};
  calls.length = 0;
  const { createTopicForSession: create } = require('../src/features/sessions');
  const res = await create({ sessionId: 'session-x', title: 'Кросс-тест', cwd: CRYPTO_AREA });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'protected');
  assert.equal(calls.filter((c) => c.method === 'createForumTopic').length, 0,
    'защищённая тема не создаётся даже в группе области');
});
