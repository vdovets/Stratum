/**
 * @file test/tags-view.test.js
 * @role Окно тегов: `/find` по темам и сниппетам индекса (T-203, T-204), страница
 *       тега с группировкой и счётчиками (T-207), фильтр область/статус (T-208),
 *       пагинация и короткие callback (T-209), облако General (T-206),
 *       имя в `/tag_access` (T-212).
 * @uses src/features/tags-view, src/features/tags, src/features/tag-index, src/features/bindings
 * @invariants Состояние — во временном каталоге; чтение ничего не меняет: снимок
 *             state и размера индекса до и после совпадает. Telegram и сеть не трогаем.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-tags-view-'));
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_CHATS = '-1001234567890';
process.env.ALLOWED_USERS = '42:owner,43:viewer';
process.env.BRIDGE_STATE_FILE = path.join(DIR, 'state.json');

const test = require('node:test');
const assert = require('node:assert/strict');
const view = require('../src/features/tags-view');
const tags = require('../src/features/tags');
const index = require('../src/features/tag-index');
const dashboard = require('../src/features/dashboard');
const { state } = require('../src/store');
const bindingModel = require('../src/features/bindings');

const CHAT = -1001234567890;

function clean() {
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, { offset: 0, threads: {}, bindings: {}, tagRegistry: {}, tagAccess: {} });
  bindingModel.migrate();
  index.reset();
  fs.rmSync(index.filePath(), { force: true });
}

function bind(threadId, extra = {}) {
  return bindingModel.bind({
    chatId: CHAT, threadId, sessionId: `session-${threadId}`,
    title: `Тема ${threadId}`, area: '/workspace', ...extra,
  });
}

function recs() {
  return bindingModel.list().filter((rec) => Number(rec.chatId) === CHAT);
}

/** Индекс: сообщение с хэштегами, как его увидел бот. */
function message(threadId, messageId, text, ts = Date.now()) {
  return index.record({
    chatId: CHAT, threadId, messageId, text, ts,
    sessionId: `session-${threadId}`, source: 'tg',
  });
}

test.beforeEach(() => clean());

// --- T-203: /find по названиям тем ------------------------------------------

test('T-203: /find ищет по названию темы без учёта регистра и даёт ссылки', () => {
  bind(5, { title: 'Сверка контракта' });
  bind(6, { title: 'Другая тема' });
  const found = view.findView(recs(), { query: 'СВЕРКА', chatId: CHAT });
  assert.equal(found.kind, 'results');
  assert.equal(found.topics.length, 1);
  assert.match(found.text, /🔎 «СВЕРКА» · 1 тема/);
  assert.match(found.text, /Сверка контракта/);
  const buttons = found.keyboard.inline_keyboard.flat();
  const link = buttons.find((b) => b.url && b.url.includes('t.me/c/1234567890/5'));
  assert.ok(link, 'тема открывается URL-кнопкой на t.me');
  for (const btn of buttons) {
    if (btn.callback_data) assert.ok(Buffer.byteLength(btn.callback_data, 'utf8') <= 64, btn.callback_data);
  }
});

test('T-203: /find без совпадений отвечает честно, а не пустой строкой', () => {
  bind(5);
  const empty = view.findView(recs(), { query: 'нет-такого', chatId: CHAT });
  assert.equal(empty.kind, 'empty');
  assert.match(empty.text, /Ничего не нашлось/);
  assert.match(empty.text, /\/tags <тег>/);
  const hint = view.findView(recs(), { query: '', chatId: CHAT });
  assert.equal(hint.kind, 'hint');
  assert.match(hint.text, /\/find <часть названия темы/);
});

test('T-203: /find не отдаёт больше 20 тем', () => {
  for (let i = 1; i <= 25; i += 1) bind(i, { title: `Проект ${i}` });
  const found = view.findView(recs(), { query: 'проект', chatId: CHAT });
  assert.equal(found.topics.length, view.FIND_LIMIT);
  assert.equal(view.FIND_LIMIT, 20);
});

// --- T-204: /find по сниппетам индекса --------------------------------------

test('T-204: /find ищет по сниппетам индекса: дата, тема и ссылка', () => {
  bind(5, { title: 'Сверка контракта' });
  message(5, 100, 'задача #сверка и детали', Date.UTC(2026, 11, 7, 11, 30));
  const found = view.findView(recs(), { query: 'детали', chatId: CHAT });
  assert.equal(found.kind, 'results');
  assert.equal(found.messages.length, 1);
  assert.equal(found.topics.length, 0, 'запрос по слову из сообщения не цепляет название темы');
  assert.match(found.text, /Сообщения \(сниппеты индекса\)/);
  assert.match(found.text, /07\.12/);
  assert.match(found.text, /детали/);
  const url = view.messageUrl(found.messages[0]);
  assert.match(url, /^https:\/\/t\.me\/c\/1234567890\/5\/100$/);
});

test('T-204: /find не ищет по коду и URL — только по тому, что в индекс попало', () => {
  bind(5);
  index.record({ chatId: CHAT, threadId: 5, messageId: 1, text: '```\n#код\n``` https://x.test/#якорь', ts: Date.now() });
  const found = view.findView(recs(), { query: 'код', chatId: CHAT });
  assert.equal(found.messages.length, 0);
  assert.equal(index.size(), 0);
});

// --- T-207: страница тега ---------------------------------------------------

test('T-207: страница тега группирует активные и архив, считает сообщения и сниппеты', () => {
  bind(5, { title: 'Сверка контракта' });
  bind(7, { title: 'Старый проект' });
  bindingModel.setStatus(`${CHAT}:7`, 'stale');
  tags.addTags(CHAT, 5, ['проект']);
  tags.addTags(CHAT, 7, ['проект']);
  message(5, 100, 'задача #проект и #todo', Date.UTC(2026, 11, 7, 11, 30));
  message(5, 101, 'ещё #проект', Date.UTC(2026, 11, 7, 12, 30));

  const page = view.tagPageView(recs(), 'проект', { chatId: CHAT });
  assert.equal(page.kind, 'page');
  assert.equal(page.total, 2);
  assert.equal(page.active, 1);
  assert.equal(page.archive, 1);
  assert.equal(page.messages, 2);
  assert.match(page.text, /🏷 #проект · 2 темы · 2 сообщения/);
  assert.match(page.text, /Активные: 1 · Архив: 1/);
  assert.match(page.text, /Активные/);
  assert.match(page.text, /Архив/);
  assert.match(page.text, /Последние сообщения/);
  assert.match(page.text, /2 сообщения/);
  const buttons = page.keyboard.inline_keyboard.flat();
  assert.ok(buttons.some((b) => b.callback_data === 'tag:page' || b.url), 'есть кнопки навигации/тем');
  assert.ok(buttons.some((b) => b.url && b.url.includes('/tags.html#tag=' + encodeURIComponent('проект'))), 'кнопка «Открыть в вебе»');
});

test('T-207: страница авто-тега объясняет, что он ставится ботом', () => {
  bind(5);
  bind(7);
  bindingModel.setStatus(`${CHAT}:7`, 'stale');
  const active = view.tagPageView(recs(), 'актив', { chatId: CHAT });
  assert.equal(active.kind, 'page');
  assert.match(active.text, /Авто-тег/);
  assert.equal(active.active, 1);
  const archive = view.tagPageView(recs(), '#архив', { chatId: CHAT });
  assert.equal(archive.archive, 1);
});

test('T-207: тег без тем — честный пустой ответ с подсказкой', () => {
  bind(5);
  const empty = view.tagPageView(recs(), 'нет', { chatId: CHAT });
  assert.equal(empty.kind, 'empty');
  assert.match(empty.text, /🏷 #нет — тем нет/);
  assert.match(empty.text, /\/tag нет/);
  assert.ok(empty.keyboard, 'пустая страница всё равно даёт облако тегов');
});

// --- T-208: фильтр область/статус -------------------------------------------

test('T-208: фильтр по статусу сужает список, но counts не теряются', () => {
  bind(5, { title: 'Активная' });
  bind(7, { title: 'Старая' });
  bindingModel.setStatus(`${CHAT}:7`, 'stale');
  tags.addTags(CHAT, 5, ['проект']);
  tags.addTags(CHAT, 7, ['проект']);

  const filtered = view.tagPageView(recs(), 'проект', { chatId: CHAT, filter: view.parseFilter('актив') });
  assert.equal(filtered.total, 2, 'счётчик тем не теряется');
  assert.equal(filtered.active, 1);
  assert.equal(filtered.archive, 1);
  assert.equal(filtered.shown, 1, 'в списке только активные');
  assert.match(filtered.text, /Фильтр: активные — показано 1 из 2/);
  assert.doesNotMatch(filtered.text, /Старая/);
});

test('T-208: фильтр по области выбирает тему по area', () => {
  bind(5, { title: 'Крипто', area: '/workspace/projects/crypto' });
  bind(7, { title: 'Рабочая', area: '/workspace' });
  tags.addTags(CHAT, 5, ['проект']);
  tags.addTags(CHAT, 7, ['проект']);
  const filtered = view.tagPageView(recs(), 'проект', { chatId: CHAT, filter: view.parseFilter('crypto') });
  assert.equal(filtered.shown, 1);
  assert.match(filtered.text, /Фильтр: область crypto/);
  assert.match(filtered.text, /Крипто/);
  assert.doesNotMatch(filtered.text, /Рабочая/);
  // Навигация сохраняет область: на странице 2 фильтр тот же.
  for (let i = 8; i <= 20; i += 1) {
    bind(i, { title: `Крипто ${i}`, area: '/workspace/projects/crypto' });
    tags.addTags(CHAT, i, ['проект']);
  }
  const page2 = view.tagPageView(recs(), 'проект', { chatId: CHAT, filter: view.parseFilter('crypto'), page: 2 });
  assert.equal(page2.shown, 14, 'фильтр области сохраняется на второй странице');
  const nav = page2.keyboard.inline_keyboard.find((row) => row.some((b) => b.text === '⬅️'));
  assert.ok(nav, 'есть кнопка назад');
  const back = nav.find((b) => b.text === '⬅️');
  const backParsed = view.parseTagCallback(back.callback_data);
  assert.equal(backParsed.area, 'crypto', '⬅️ несёт область');
  assert.equal(backParsed.page, 1);
});

test('T-208: parseTagArg понимает «тег фильтр» и не путает тег с мусором', () => {
  const plain = view.parseTagArg('проект');
  assert.equal(plain.tag, 'проект');
  assert.equal(plain.filter.kind, '');
  assert.equal(plain.error, '');
  const archive = view.parseTagArg('#проект архив');
  assert.equal(archive.tag, 'проект');
  assert.equal(archive.filter.kind, 'status');
  assert.equal(archive.filter.value, 'archive');
  const area = view.parseTagArg('проект workspace');
  assert.equal(area.filter.kind, 'area');
  assert.equal(area.filter.value, 'workspace');
  assert.equal(view.parseTagArg('плохо!').tag, '');
  assert.ok(view.parseTagArg('плохо!').error);
});

// --- T-209: пагинация и callback -------------------------------------------

test('T-209: 10 тем на теге делятся на страницы, вторая страница отличается', () => {
  for (let i = 1; i <= 10; i += 1) {
    bind(i, { title: `Тема номер ${i}` });
    tags.addTags(CHAT, i, ['много']);
  }
  const first = view.tagPageView(recs(), 'много', { chatId: CHAT, page: 1 });
  assert.equal(first.total, 10);
  assert.equal(first.pages, 2);
  assert.match(first.text, /Страница 1 из 2/);
  const second = view.tagPageView(recs(), 'много', { chatId: CHAT, page: 2 });
  assert.match(second.text, /Страница 2 из 2/);
  assert.notEqual(first.text, second.text);
  const nav = first.keyboard.inline_keyboard.find((row) => row.some((b) => b.callback_data === 'tag:page'));
  assert.ok(nav, 'есть ряд навигации со счётчиком страниц');
  const next = nav.find((b) => b.text === '➡️');
  assert.ok(next, 'страница 1 знает про следующую');
  assert.ok(Buffer.byteLength(next.callback_data, 'utf8') <= 64);
});

test('T-209: callback с тегом ≤ 64 байт и переживает 32-символьный русский тег', () => {
  const long = 'я'.repeat(32);
  const cb = view.cbTagView(long);
  assert.ok(Buffer.byteLength(cb, 'utf8') <= 64, cb);
  assert.match(cb, /^tag:h:[a-z0-9]{6}$/);

  bind(5);
  tags.addTags(CHAT, 5, [long]);
  const resolved = view.resolveTagKey(recs(), cb.slice('tag:h:'.length));
  assert.deepEqual(resolved, { tag: long });
  assert.equal(view.resolveTagKey(recs(), 'zzzzzz'), null, 'устаревший ключ — null, а не догадка');

  const parsed = view.parseTagCallback(view.cbTagView('проект', 3, { status: 'archive' }));
  assert.equal(parsed.kind, 'view');
  assert.equal(parsed.page, 3);
  assert.equal(parsed.status, 'archive');
  assert.equal(parsed.area, '');
  // Область едет в ссылке вместе со страницей — иначе ➡️ потерял бы фильтр.
  const areaCb = view.cbTagView('проект', 2, { area: 'crypto' });
  assert.ok(Buffer.byteLength(areaCb, 'utf8') <= 64, areaCb);
  const areaParsed = view.parseTagCallback(areaCb);
  assert.equal(areaParsed.page, 2);
  assert.equal(areaParsed.area, 'crypto');
  assert.equal(areaParsed.status, '');
  assert.equal(view.parseTagCallback('tag:page').kind, 'page');
  assert.equal(view.parseTagCallback('tag:cloud').kind, 'cloud');
  assert.equal(view.parseTagCallback('tag:unknown').kind, 'unknown');
});

// --- T-206: облако General --------------------------------------------------

test('T-206: облако General — counts, топ и кнопки на страницы тегов', () => {
  bind(5, { title: 'Сверка' });
  bind(7, { title: 'Крипто', area: '/workspace/projects/crypto' });
  tags.addTags(CHAT, 5, ['проект', 'todo']);
  tags.addTags(CHAT, 7, ['проект']);

  const cloud = view.cloudView(recs(), { chatId: CHAT });
  assert.equal(cloud.kind, 'cloud');
  assert.match(cloud.text, /^🏷 Теги/);
  assert.match(cloud.text, /Ручных меток: 3/);
  assert.match(cloud.text, /Топ: #проект 2/);
  assert.match(cloud.text, /Авто: #актив 2 · #архив 0/);
  assert.match(cloud.text, /#crypto 1/);
  const buttons = cloud.keyboard.inline_keyboard.flat();
  const project = buttons.find((b) => b.text.startsWith('#проект'));
  assert.ok(project, 'у тега есть кнопка');
  assert.equal(project.callback_data, view.cbTagView('проект'));
  assert.ok(buttons.some((b) => b.text === '🏷 Реестр'));
  assert.ok(buttons.some((b) => b.callback_data === 'tag:cloud'));
  assert.ok(buttons.some((b) => b.url && b.url.endsWith('/tags.html')));
  for (const btn of buttons) {
    if (btn.callback_data) assert.ok(Buffer.byteLength(btn.callback_data, 'utf8') <= 64, btn.callback_data);
  }
});

test('T-206: дашборд показывает «Теги: N · топ-3» из привязок', () => {
  bind(5);
  bind(7);
  tags.addTags(CHAT, 5, ['проект', 'todo']);
  tags.addTags(CHAT, 7, ['проект']);
  const text = dashboard.dashboardText({ themes: {}, tags: { total: 3, top: '#проект 2 · #todo 1' } });
  assert.match(text, /Теги: 3 · #проект 2 · #todo 1/);
});

// --- T-212: имя в /tag_access -----------------------------------------------

test('T-212: /tag_access показывает имя, если оно сохранено при выдаче права', () => {
  bind(5);
  tags.grant(CHAT, 5, '43', { by: '42', name: 'Анна' });
  assert.equal(tags.userLabel('43'), 'Анна (43)');
  assert.equal(tags.userLabel('99'), '99', 'без имени — только id, как раньше');
  assert.deepEqual(tags.grants().map((g) => g.userId), ['43']);
});

// --- чтение ничего не меняет ------------------------------------------------

test('окно тегов только читает: state и индекс после всех экранов те же', () => {
  bind(5, { title: 'Сверка контракта' });
  tags.addTags(CHAT, 5, ['проект']);
  message(5, 100, 'задача #проект');
  const before = JSON.stringify(state);
  const size = index.size();

  view.cloudView(recs(), { chatId: CHAT });
  view.tagPageView(recs(), 'проект', { chatId: CHAT });
  view.findView(recs(), { query: 'сверка', chatId: CHAT });
  view.tagPageView(recs(), 'нет-такого', { chatId: CHAT });

  assert.equal(JSON.stringify(state), before);
  assert.equal(index.size(), size);
});
