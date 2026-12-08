/**
 * @file test/topics-index.test.js
 * @role Тесты каталога тем: разделы, счётчики, поиск, страницы, ссылки t.me/c,
 *       кнопки одного тапа и разбор callback_data (T-160…T-165, чистые функции).
 * @uses src/features/topics-index, src/lib/topics
 * @invariants Тесты не ходят в сеть и не меняют state: модуль только читает записи.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const index = require('../src/features/topics-index');

const CHAT = -1001234567890;

function rec(over = {}) {
  return {
    chatId: CHAT, threadId: 1, title: 'Тема', topicName: 'workspace · Тема',
    status: 'active', area: '/workspace', primary: true, ...over,
  };
}

test('topicUrl: приватная группа с темой и General, публичная и личка — null', () => {
  assert.equal(index.topicUrl(CHAT, 42), 'https://t.me/c/1234567890/42');
  assert.equal(index.topicUrl(CHAT, 0), 'https://t.me/c/1234567890', 'General без threadId');
  assert.equal(index.topicUrl(42, 7), null, 'личка числовой ссылки не имеет');
  assert.equal(index.topicUrl(-100123, 7), null, 'слишком короткий id — не супергруппа');
  assert.equal(index.topicUrl('', 0), null);
});

test('shortTitle: одна строка, до 44 символов + «…», по границе слова', () => {
  assert.equal(index.shortTitle('Короткая тема'), 'Короткая тема');
  const long = 'Очень длинное название темы, которое точно не поместится в кнопку Telegram';
  const cut = index.shortTitle(long);
  assert.ok(cut.length <= 45, `длина ${cut.length}`);
  assert.ok(cut.endsWith('…'));
  assert.ok(!cut.includes('\n'));
  assert.equal(index.shortTitle('  много \n пробелов  '), 'много пробелов');
  assert.equal(index.shortTitle(''), 'Тема');
});

test('classify: General и защищённые — служебные, stale/orphan — архив, pending — активная', () => {
  assert.equal(index.classify(rec({ threadId: 0, title: 'General' })), 'service');
  assert.equal(index.classify(rec({ title: 'Алерты', topicName: 'Алерты' })), 'service');
  assert.equal(index.classify(rec({ status: 'stale', lastError: 'archived' })), 'archive');
  assert.equal(index.classify(rec({ status: 'orphan' })), 'archive');
  assert.equal(index.classify(rec({ status: 'pending', threadId: 5 })), 'active');
  assert.equal(index.classify(rec()), 'active');
});

test('countsOf: total = active + archive + service', () => {
  const recs = [
    rec({ threadId: 0 }), rec({ threadId: 1 }), rec({ threadId: 2, status: 'stale' }),
    rec({ threadId: 3, status: 'orphan' }), rec({ threadId: 4, title: 'Кросс-тест отчёт', topicName: 'Кросс-тест отчёт' }),
  ];
  const counts = index.countsOf(recs);
  assert.deepEqual(counts, { total: 5, active: 1, archive: 2, service: 2 });
  assert.equal(counts.active + counts.archive + counts.service, counts.total);
});

test('areasOf: области проектов по алфавиту, служебные не участвуют', () => {
  const recs = [
    rec({ threadId: 1, area: '/workspace' }),
    rec({ threadId: 2, area: '/workspace/projects/crypto' }),
    rec({ threadId: 3, area: '/workspace/projects/crypto' }),
    rec({ threadId: 4, area: '' }),
    rec({ threadId: 0, area: '/workspace' }),
  ];
  assert.deepEqual(index.areasOf(recs).map((a) => a.label), ['без области', 'crypto', 'workspace']);
});

test('selectTopics: разделы, поиск без учёта регистра и по теме сессии', () => {
  const recs = [
    rec({ threadId: 1, title: 'Сверка', topicName: 'workspace · Сверка' }),
    rec({ threadId: 2, title: 'Архивная', status: 'stale' }),
    rec({ threadId: 3, title: 'Другая', topicName: 'workspace · Продолжение кросс-теста', area: '/workspace' }),
  ];
  assert.deepEqual(index.selectTopics(recs, { section: 'active' }).items.map((r) => r.threadId), [3, 1], 'по алфавиту названий');
  assert.equal(index.selectTopics(recs, { section: 'archive' }).total, 1);
  assert.equal(index.selectTopics(recs, { section: 'service' }).total, 0, 'служебных здесь нет');
  assert.equal(index.selectTopics(recs, { section: 'search', query: 'сверк' }).items[0].threadId, 1);
  assert.equal(index.selectTopics(recs, { section: 'search', query: 'КРОСС' }).total, 1, 'поиск идёт по всем темам, без учёта регистра');
  assert.equal(index.selectTopics(recs, { section: 'search', query: 'кросс' }).total, 1, 'но поиск ищет по всем');
});

test('selectTopics: страницы по 20, номера не выходят за границы (T-164)', () => {
  const recs = Array.from({ length: 25 }, (_, i) => rec({ threadId: i + 1, title: `Тема ${String(i + 1).padStart(2, '0')}` }));
  const page1 = index.selectTopics(recs, { section: 'active', page: 1 });
  assert.equal(page1.items.length, 20);
  assert.equal(page1.pages, 2);
  assert.equal(page1.total, 25);
  const page2 = index.selectTopics(recs, { section: 'active', page: 2 });
  assert.equal(page2.items.length, 5);
  const tooFar = index.selectTopics(recs, { section: 'active', page: 99 });
  assert.equal(tooFar.page, 2, 'несуществующая страница прижимается к последней');
  assert.equal(index.selectTopics(recs, { section: 'active', page: 0 }).page, 1);
});

test('selectTopics: проекты фильтруются по области, пустая — «без области»', () => {
  const recs = [
    rec({ threadId: 1, area: '/workspace' }),
    rec({ threadId: 2, area: '/workspace/projects/crypto' }),
    rec({ threadId: 3, area: '' }),
  ];
  assert.equal(index.selectTopics(recs, { section: 'projects', area: 'crypto' }).total, 1);
  assert.equal(index.selectTopics(recs, { section: 'projects', area: 'без области' }).total, 1);
  assert.equal(index.selectTopics(recs, { section: 'projects', area: 'нет такой' }).total, 0);
});

test('selectTopics: не мутирует записи и не трогает state', () => {
  const recs = [rec({ threadId: 2, title: 'Б' }), rec({ threadId: 1, title: 'А' })];
  const before = JSON.stringify(recs);
  index.selectTopics(recs, { section: 'active' });
  index.countsOf(recs);
  index.areasOf(recs);
  assert.equal(JSON.stringify(recs), before);
});

test('parseArg: пусто — меню, разделы на двух языках, остальное — поиск', () => {
  assert.deepEqual(index.parseArg(''), { kind: 'menu' });
  assert.deepEqual(index.parseArg('  '), { kind: 'menu' });
  assert.deepEqual(index.parseArg('archive'), { kind: 'section', section: 'archive' });
  assert.deepEqual(index.parseArg('Активные'), { kind: 'section', section: 'active' });
  assert.deepEqual(index.parseArg('проекты'), { kind: 'projects' });
  assert.deepEqual(index.parseArg('служебные'), { kind: 'section', section: 'service' });
  assert.deepEqual(index.parseArg('сверка'), { kind: 'search', query: 'сверка' });
});

test('parseCallback: кнопки каталога и «Список устарел» на чужой раздел', () => {
  assert.deepEqual(index.parseCallback('tp:menu'), { kind: 'menu' });
  assert.deepEqual(index.parseCallback('tp:refresh'), { kind: 'menu' });
  assert.deepEqual(index.parseCallback('tp:areas'), { kind: 'areas' });
  assert.deepEqual(index.parseCallback('tp:find'), { kind: 'find' });
  assert.deepEqual(index.parseCallback('tp:list:archive:2'), { kind: 'section', section: 'archive', page: 2 });
  assert.deepEqual(index.parseCallback('tp:area:3:1'), { kind: 'area', index: 3, page: 1 });
  assert.deepEqual(index.parseCallback('tp:page'), { kind: 'page' });
  assert.deepEqual(index.parseCallback('tp:list:unknown:1'), { kind: 'stale' });
  assert.deepEqual(index.parseCallback('tp:area:-1:1'), { kind: 'stale' });
  assert.deepEqual(index.parseCallback('tp:what'), { kind: 'stale' });
  assert.deepEqual(index.parseCallback('bd:sync'), { kind: 'not-topics' });
  assert.deepEqual(index.parseCallback(''), { kind: 'not-topics' });
});

test('menuText и menuKeyboard: счётчики совпадают с разделами', () => {
  const recs = [
    rec({ threadId: 0 }), rec({ threadId: 1 }), rec({ threadId: 2, status: 'stale' }),
    rec({ threadId: 3, status: 'stale' }), rec({ threadId: 4, title: 'Алерты', topicName: 'Алерты' }),
  ];
  const text = index.menuText(recs);
  assert.match(text, /^🗂 Папки тем/);
  assert.match(text, /1 активная · 2 в архиве/);
  assert.match(text, /2 служебные/);
  assert.match(text, /Выберите раздел/);
  const kb = index.menuKeyboard(recs).inline_keyboard;
  const cbs = kb.flat().map((b) => b.callback_data);
  assert.ok(cbs.includes('tp:list:active:1'));
  assert.ok(cbs.includes('tp:list:archive:1'));
  assert.ok(cbs.includes('tp:list:service:1'));
  assert.ok(cbs.includes('tp:areas'));
  assert.ok(cbs.includes('tp:find'));
});

test('listText: архив, активные, служебные и поиск (T-161)', () => {
  const archive = index.listView(Array.from({ length: 31 }, (_, i) => rec({ threadId: i + 1, status: 'stale' })), { section: 'archive', chatId: CHAT });
  assert.match(archive.text, /🗂 Архив · 31/);
  assert.match(archive.text, /Страница 1 из 2/);
  const active = index.listView([rec({ threadId: 1 })], { section: 'active', chatId: CHAT });
  assert.match(active.text, /🗂 Активные · 1/);
  const search = index.searchView([rec({ threadId: 1, title: 'Сверка' })], { query: 'свер', chatId: CHAT });
  assert.match(search.text, /🔎 «свер» · 1/);
  const empty = index.listView([], { section: 'service', chatId: CHAT });
  assert.match(empty.text, /🗂 Служебные · 0/);
  assert.match(empty.text, /Пусто/);
});

test('listKeyboard: тема — URL-кнопкой, General — на группу, навигация и ≤100 кнопок', () => {
  const recs = [rec({ threadId: 5, title: 'Сверка' }), rec({ threadId: 0, title: 'General' })];
  const view = index.listView(recs, { section: 'active', page: 1, chatId: CHAT });
  const buttons = view.keyboard.inline_keyboard.flat();
  const urls = buttons.filter((b) => b.url).map((b) => b.url);
  assert.deepEqual(urls, ['https://t.me/c/1234567890/5'], 'General в активные не попадает');
  const service = index.listView([rec({ threadId: 0, title: 'General' })], { section: 'service', page: 1, chatId: CHAT });
  const generalBtn = service.keyboard.inline_keyboard.flat().find((b) => b.url);
  assert.equal(generalBtn.url, 'https://t.me/c/1234567890');
  assert.ok(service.keyboard.inline_keyboard.flat().some((b) => b.callback_data === 'tp:menu'));

  const many = index.listView(Array.from({ length: 20 }, (_, i) => rec({ threadId: i + 10, title: `Т${i}` })), { section: 'active', page: 1, chatId: CHAT });
  assert.ok(many.keyboard.inline_keyboard.flat().length <= 100);
});

test('listKeyboard: публичная группа — кнопка без url, но с подсказкой callback', () => {
  // Ссылка строится по chatId самой привязки (тема может быть из другой группы);
  // публичная группа не имеет числовой ссылки — кнопка без url, но не мёртвая.
  const recs = [rec({ chatId: 42, threadId: 7, title: 'Тема' })];
  const view = index.listView(recs, { section: 'active', page: 1, chatId: 42 });
  const btn = view.keyboard.inline_keyboard.flat().find((b) => b.text === 'Тема');
  assert.equal(btn.url, undefined);
  assert.equal(btn.callback_data, 'tp:nolink');
});

test('callback_data всех кнопок ≤ 64 байт (лимит Telegram)', () => {
  const recs = [rec({ threadId: 0 }), ...Array.from({ length: 45 }, (_, i) => rec({ threadId: i + 1, status: i < 25 ? 'stale' : 'active' }))];
  const keyboards = [
    index.menuKeyboard(recs), index.areasKeyboard(recs),
    index.listView(recs, { section: 'archive', page: 2, chatId: CHAT }).keyboard,
    index.areasView(recs).keyboard, index.findView().keyboard,
  ];
  for (const keyboard of keyboards) {
    for (const btn of keyboard.inline_keyboard.flat()) {
      if (btn.callback_data) {
        assert.ok(Buffer.byteLength(btn.callback_data) <= 64, `длинный callback: ${btn.callback_data}`);
      }
    }
  }
});

test('поиск — одна страница до 20: ➡️ не ведёт в несуществующий callback', () => {
  const recs = Array.from({ length: 25 }, (_, i) => rec({ threadId: i + 1, title: `Сверка ${i + 1}` }));
  const view = index.searchView(recs, { query: 'сверка', chatId: CHAT });
  assert.equal(view.pages, 1);
  assert.equal(view.total, 20);
  assert.match(view.text, /Нашлось тем: 20/);
  const buttons = view.keyboard.inline_keyboard.flat();
  assert.ok(!buttons.some((b) => b.text === '➡️'), 'страниц в поиске нет');
});

test('areaView: индекс области из callback, отсутствующая — устаревший список', () => {
  const recs = [rec({ threadId: 1, area: '/workspace/projects/crypto' })];
  const view = index.areaView(recs, { index: 0, chatId: CHAT });
  assert.match(view.text, /📁 Проекты · crypto · 1/);
  assert.deepEqual(index.areaView(recs, { index: 9, chatId: CHAT }), { kind: 'stale' });
});
