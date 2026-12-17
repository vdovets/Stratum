/**
 * @file test/tags.test.js
 * @role Магазин тегов: нормализация, реестр, ручные теги, лимит 10, права owner/grant,
 *       авто-теги из DSH, аудит tagEvents, облако и реестр (T-190…T-197, T-202).
 * @uses src/features/tags, src/features/tag-audit, src/features/tag-index, src/features/bindings
 * @invariants Состояние — во временном каталоге; Telegram и сеть не трогаем.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-tags-'));
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_CHATS = '-1001234567890';
process.env.ALLOWED_USERS = '42:owner,43:viewer';
process.env.BRIDGE_STATE_FILE = path.join(DIR, 'state.json');

const test = require('node:test');
const assert = require('node:assert/strict');
const tags = require('../src/features/tags');
const audit = require('../src/features/tag-audit');
const index = require('../src/features/tag-index');
const { state, save } = require('../src/store');
const bindingModel = require('../src/features/bindings');

const CHAT = -1001234567890;

function clean() {
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, { offset: 0, threads: {}, bindings: {}, tagRegistry: {}, tagAccess: {} });
  bindingModel.migrate();
  audit.reset();
  index.reset();
  fs.rmSync(audit.filePath(), { force: true });
  fs.rmSync(index.filePath(), { force: true });
}

function bind(threadId, extra = {}) {
  return bindingModel.bind({
    chatId: CHAT, threadId, sessionId: `session-${threadId}`,
    title: `Тема ${threadId}`, area: '/workspace', ...extra,
  });
}

test.beforeEach(() => clean());

// --- нормализация и резерв ---------------------------------------------------

test("P3: tagNames обновляется лениво, нулевые имена уходят из реестра", async () => {
  bind(5);
  tags.resetNameCache();
  tags.grant(CHAT, 5, "43", { by: "42", name: "Старое имя" });
  assert.equal(tags.userLabel("43"), "Старое имя (43)");
  const tg = require("../src/lib/telegram");
  const orig = tg.tg;
  tg.tg = async (method) => (method === "getChat"
    ? { ok: true, result: { first_name: "Новое", last_name: "Имя" } }
    : { ok: true, result: true });
  try {
    const changed = await tags.refreshNames();
    assert.deepEqual(changed, ["43"]);
    assert.equal(tags.userLabel("43"), "Новое Имя (43)");
    assert.deepEqual(await tags.refreshNames(), [], "в пределах TTL повторно не спрашиваем");
  } finally { tg.tg = orig; }
  tags.addTags(CHAT, 5, ["srochno"], { by: "42", source: "tg", reason: "command" });
  assert.ok(state.tagRegistry.srochno, "тег в реестре");
  tags.removeTag(CHAT, 5, "srochno", { by: "42", source: "tg", reason: "command" });
  const removed = tags.pruneRegistry(bindingModel.list());
  assert.ok(removed.includes("srochno"));
  assert.equal(state.tagRegistry.srochno, undefined);
});

test('normalize: #, регистр, пробелы и допустимые символы', () => {
  assert.deepEqual(tags.normalize('  #Проект  '), { ok: true, tag: 'проект' });
  assert.deepEqual(tags.normalize('todo-list_1'), { ok: true, tag: 'todo-list_1' });
  assert.deepEqual(tags.normalize('два слова'), { ok: true, tag: 'два_слова' });
  assert.equal(tags.normalize('').ok, false);
  assert.equal(tags.normalize('   ').ok, false);
  assert.equal(tags.normalize('плохо!').ok, false);
  assert.equal(tags.normalize('a'.repeat(33)).ok, false);
  assert.equal(tags.normalize('#').ok, false);
  assert.ok(tags.isReserved('#Актив'), 'актив — авто-тег');
  assert.ok(!tags.isReserved('проект'));
});

test('RESERVED: авто-теги нельзя поставить и снять вручную (T-196)', () => {
  bind(5);
  const add = tags.addTags(CHAT, 5, ['актив']);
  assert.equal(add.ok, false);
  assert.match(add.message, /авто-тег/);
  assert.deepEqual(tags.manualTags(bindingModel.get(CHAT, 5)), []);

  const remove = tags.removeTag(CHAT, 5, 'актив');
  assert.equal(remove.ok, false);
  assert.match(remove.message, /снять его нельзя/);
});

// --- ручные теги -------------------------------------------------------------

test('/tag: тег попадает в binding.tags и реестр, ответ одной строкой (T-190)', () => {
  bind(5);
  const res = tags.addTags(CHAT, 5, ['#Проект', 'todo'], { by: '42', source: 'tg' });
  assert.equal(res.ok, true);
  assert.deepEqual(res.added, ['проект', 'todo']);
  assert.match(res.message, /^🏷 Добавил: #проект #todo\. Теги темы: #проект #todo$/);
  assert.deepEqual(bindingModel.get(CHAT, 5).tags, ['проект', 'todo']);
  assert.ok(state.tagRegistry['проект'] && state.tagRegistry['проект'].createdAt > 0);
  assert.equal(state.tagRegistry['проект'].by, '42');
});

test('/untag: снимает тег, повтор — no-op, а не ошибка (T-191)', () => {
  bind(5);
  tags.addTags(CHAT, 5, ['проект', 'todo']);
  const first = tags.removeTag(CHAT, 5, 'проект', { by: '42' });
  assert.equal(first.removed, true);
  assert.deepEqual(first.tags, ['todo']);
  const again = tags.removeTag(CHAT, 5, 'проект', { by: '42' });
  assert.equal(again.removed, false);
  assert.equal(again.ok, true);
  assert.match(again.message, /и так не стоит/);
});

test('лимит 10 ручных тегов: 11-й отказ, первые десять целы (T-192)', () => {
  bind(5);
  const ten = Array.from({ length: tags.MAX_MANUAL }, (_, i) => `тег${i}`);
  assert.equal(tags.addTags(CHAT, 5, ten).added.length, tags.MAX_MANUAL);
  const eleventh = tags.addTags(CHAT, 5, ['лишний']);
  assert.equal(eleventh.ok, false);
  assert.match(eleventh.message, /10 тегов/);
  assert.deepEqual(tags.manualTags(bindingModel.get(CHAT, 5)), ten);
});

test('дубль тега — no-op; тег не на теме — отказ без падения', () => {
  bind(5);
  tags.addTags(CHAT, 5, ['проект']);
  const dup = tags.addTags(CHAT, 5, ['проект']);
  assert.equal(dup.ok, false);
  assert.match(dup.message, /Уже стоит: #проект/);
  const missing = tags.addTags(CHAT, 999, ['проект']);
  assert.equal(missing.error, 'not-topic');
  assert.match(missing.message, /не тема бота/);
});

test('T-202: теги и реестр переживают перезапуск (state.json валиден)', () => {
  bind(5);
  tags.addTags(CHAT, 5, ['проект']);
  save();
  const raw = JSON.parse(fs.readFileSync(process.env.BRIDGE_STATE_FILE, 'utf8'));
  assert.deepEqual(raw.bindings[`${CHAT}:5`].tags, ['проект']);
  assert.ok(raw.tagRegistry['проект']);
});

// --- права: owner выдаёт право на конкретную тему ---------------------------

test('право ставить теги: только выданной теме, viewer без права — нет (T-193)', () => {
  bind(5);
  bind(6);
  assert.equal(tags.canTag(CHAT, 5, '43'), false, 'viewer без grant');
  const granted = tags.grant(CHAT, 5, '43', { by: '42' });
  assert.equal(granted.ok, true);
  assert.equal(tags.canTag(CHAT, 5, '43'), true, 'grant в этой теме');
  assert.equal(tags.canUntag(CHAT, 5, '43'), true);
  assert.equal(tags.canTag(CHAT, 6, '43'), false, 'другая тема — без права (T-194)');
  assert.equal(tags.grant(CHAT, 5, 'не-ид').ok, false);

  const rows = tags.grants();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].userId, '43');
  assert.deepEqual(rows[0].actions, ['tag', 'untag']);

  tags.revoke(CHAT, 5, '43');
  assert.equal(tags.canTag(CHAT, 5, '43'), false);
  assert.deepEqual(tags.grants(), []);
});

test('grant без темы бота — отказ', () => {
  const res = tags.grant(CHAT, 777, '43');
  assert.equal(res.ok, false);
  assert.match(res.message, /не тема бота/);
});

// --- авто-теги ---------------------------------------------------------------

test('область и статус: workspace/crypto, актив/архив (T-196)', () => {
  assert.equal(tags.areaTagOf({ area: '/workspace' }), 'workspace');
  assert.equal(tags.areaTagOf({ area: '/workspace/projects/crypto' }), 'crypto');
  assert.equal(tags.statusTagOf({ status: 'active' }), 'актив');
  assert.equal(tags.statusTagOf({ status: 'pending' }), 'актив');
  assert.equal(tags.statusTagOf({ status: 'active', topicClosed: true }), 'архив');
  assert.equal(tags.statusTagOf({ status: 'stale' }), 'архив');
  assert.equal(tags.statusTagOf({ status: 'orphan' }), 'архив');
  const auto = tags.autoTagsFor({ area: '/workspace/projects/crypto', status: 'stale' }, { lastSource: 'web' });
  assert.deepEqual(auto.map((t) => t.tag), ['crypto', 'архив', 'web']);
  assert.ok(auto.every((t) => t.auto === true));
  assert.deepEqual(auto.map((t) => t.group), ['area', 'status', 'source']);
});

test('события журнала: #tool, #mcp, #approval, #question, #plan, #goal, #model, #file (T-197)', () => {
  const events = [
    { type: 'tool/call', seq: 5, data: { name: 'mcp__stratum__market_snapshot' } },
    { type: 'tool/call', seq: 6, data: { name: 'read' } },
    { type: 'tool/call', seq: 7, data: { name: 'ask_user_question' } },
    { type: 'tool/call', seq: 8, data: { name: 'present' } },
    { type: 'approval/asked', seq: 9, data: { toolName: 'bash' } },
    { type: 'todo/write', seq: 10, data: { todos: [] } },
    { type: 'goal/change', seq: 11, data: {} },
    { type: 'model/selection', seq: 12, data: {} },
    { type: 'turn/end', seq: 13, data: {} },
  ];
  const found = tags.eventTags(events);
  const byTag = Object.fromEntries(found.map((t) => [t.tag, t.eventSeq]));
  assert.deepEqual(Object.keys(byTag).sort(), ['approval', 'file', 'goal', 'mcp', 'model', 'plan', 'question', 'tool']);
  assert.equal(byTag.tool, 8, 'последний tool/call по seq');
  assert.equal(byTag.mcp, 5);
  assert.equal(byTag.file, 8);
  assert.equal(byTag.plan, 10);
  assert.equal(byTag.q ?? null, null);
});

test('источник: память процесса важнее индекса (любая реплика, не только с хэштегом)', () => {
  bind(5);
  const rec = bindingModel.get(CHAT, 5);
  assert.equal(tags.lastSourceOf(rec), '');
  tags.noteSource(CHAT, 5, 'web');
  assert.equal(tags.lastSourceOf(rec), 'web');
  index.record({ chatId: CHAT, threadId: 5, messageId: 1, ts: 100, text: '#x', source: 'tg' });
  assert.equal(tags.lastSourceOf(rec), 'web', 'память процесса не перебивается индексом');
  tags.noteSource(CHAT, 5, 'tg');
  assert.equal(tags.lastSourceOf(rec), 'tg');
});

test('авто-теги не мешают ручным и не дублируются в тексте', () => {
  bind(5);
  tags.addTags(CHAT, 5, ['проект']);
  const rec = bindingModel.get(CHAT, 5);
  const text = tags.topicTagsText(rec, { lastSource: 'tg' });
  assert.match(text, /^🏷 Теги темы: #проект/);
  assert.match(text, /Авто: #workspace #актив #tg/);
});

// --- аудит ------------------------------------------------------------------

test('аудит: add/remove пишут кто, когда, откуда', () => {
  bind(5);
  tags.addTags(CHAT, 5, ['проект'], { by: '42', source: 'tg', reason: 'command' });
  const add = audit.list({ tag: 'проект' })[0];
  assert.equal(add.action, 'add');
  assert.equal(add.by, '42');
  assert.equal(add.source, 'tg');
  assert.equal(add.chatId, CHAT);
  assert.equal(add.threadId, 5);
  assert.ok(add.at > 0);

  tags.removeTag(CHAT, 5, 'проект', { by: '43', source: 'api', reason: 'api' });
  const remove = audit.list({ tag: 'проект' })[0];
  assert.equal(remove.action, 'remove');
  assert.equal(remove.source, 'api');
  assert.equal(remove.by, '43');
});

test('аудит авто-события: eventSeq сохраняется, дубль по seq не пишется (T-197)', () => {
  const event = { action: 'auto', tag: 'tool', target: 'topic', chatId: CHAT, threadId: 5, sessionId: 's1', eventSeq: 42, source: 'journal', reason: 'tool/call' };
  assert.ok(audit.record(event));
  assert.equal(audit.record(event), null, 'тот же seq не дублируется');
  const rows = audit.list({ tag: 'tool', sessionId: 's1' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].eventSeq, 42);
});

test('аудит: cap 5000 — старые вытесняются, файл валиден (T-200)', () => {
  const events = Array.from({ length: audit.CAP - 1 }, (_, i) => ({
    id: `seed-${i}`, at: 1000 + i, action: 'add', tag: 'старый', target: 'topic',
    chatId: CHAT, threadId: 5, messageId: 0, sessionId: '', eventSeq: 0,
    by: '42', source: 'tg', reason: 'command', snippet: '',
  }));
  fs.writeFileSync(audit.filePath(), JSON.stringify({ version: 1, events }), { mode: 0o600 });
  audit.reset();

  audit.record({ action: 'add', tag: 'новый', chatId: CHAT, threadId: 5, by: '42' });

  assert.equal(audit.size(), audit.CAP);
  const raw = JSON.parse(fs.readFileSync(audit.filePath(), 'utf8'));
  assert.equal(raw.version, 1);
  assert.equal(raw.events[raw.events.length - 1].tag, 'новый');
  assert.equal(fs.statSync(audit.filePath()).mode & 0o777, 0o600);
});

// --- тексты и кнопки ---------------------------------------------------------

test('/tags в General — облако с counts; в теме — теги темы (T-195)', () => {
  bind(0, { area: '/workspace' });
  bind(5, { area: '/workspace/projects/crypto' });
  tags.addTags(CHAT, 0, ['проект']);
  tags.addTags(CHAT, 5, ['проект', 'todo']);

  const recs = bindingModel.list().filter((b) => b.chatId === CHAT);
  const cloud = tags.cloudText(recs);
  assert.match(cloud, /^🏷 Теги/);
  assert.match(cloud, /#проект · 2/);
  assert.match(cloud, /#todo · 1/);
  assert.match(cloud, /Авто: #актив 2/);
  assert.match(cloud, /#crypto 1/);

  const topic = tags.topicTagsText(bindingModel.get(CHAT, 5), { lastSource: '' });
  assert.match(topic, /#проект #todo/);

  const registry = tags.registryText(recs);
  assert.match(registry, /🏷 Реестр тегов/);
  assert.match(registry, /Ручных меток: 3/);
});

test('/tags <тег> — темы с тегом', () => {
  bind(0, { title: 'General' });
  bind(5, { title: 'Сверка' });
  tags.addTags(CHAT, 5, ['проект']);
  const recs = bindingModel.list().filter((b) => b.chatId === CHAT);
  assert.deepEqual(tags.topicsWithTag(recs, '#проект').map((b) => b.threadId), [5]);
  assert.deepEqual(tags.topicsWithTag(recs, 'нет'), []);
});

test('кнопки «Снять»: ссылка на тег короткая и проверяемая, callback ≤ 64 байт', () => {
  bind(5);
  const long = 'я'.repeat(32);
  tags.addTags(CHAT, 5, ['проект', long]);
  const rec = bindingModel.get(CHAT, 5);
  const kb = tags.topicTagsKeyboard(CHAT, 5, rec);
  for (const row of kb.inline_keyboard) {
    for (const btn of row) assert.ok(Buffer.byteLength(btn.callback_data) <= 64, btn.callback_data);
  }
  const ref = kb.inline_keyboard[0][0].callback_data.slice('tag:rm:'.length);
  assert.equal(tags.resolveTagRef(rec.tags, ref), 'проект');
  assert.equal(tags.resolveTagRef(rec.tags, ref.replace(/:./, ':x')), null, 'подменённая ссылка — null');
  assert.equal(tags.resolveTagRef(rec.tags, '0:zz'), null);
  assert.equal(tags.resolveTagRef(rec.tags, '9:aaaa'), null);
});
