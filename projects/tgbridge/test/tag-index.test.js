/**
 * @file test/tag-index.test.js
 * @role Индекс сообщений по хэштегам: извлечение, URL и код, дедуп, cap 2000,
 *       атомарная запись и источники (T-198, T-199, T-200, T-202).
 * @uses src/features/tag-index
 * @invariants Файлы — во временном каталоге; чужой истории нет, только переданный текст.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-tag-index-'));
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_CHATS = '-1001234567890';
process.env.ALLOWED_USERS = '42:owner';
process.env.BRIDGE_STATE_FILE = path.join(DIR, 'state.json');

const test = require('node:test');
const assert = require('node:assert/strict');
const index = require('../src/features/tag-index');

function clearAll() {
  index.reset();
  fs.rmSync(index.filePath(), { force: true });
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });
}

function seed(entries) {
  fs.writeFileSync(index.filePath(), JSON.stringify({ version: 1, entries }), { mode: 0o600 });
  index.reset();
}

test.beforeEach(() => clearAll());

test('extractTags: явные хэштеги RU/EN, нижний регистр, без повторов', () => {
  assert.deepEqual(index.extractTags('#Проект и #todo, ещё #проект'), ['проект', 'todo']);
  assert.deepEqual(index.extractTags('слово#тег не тег'), []);
  assert.deepEqual(index.extractTags('# Заголовок не тег'), []);
  assert.deepEqual(index.extractTags('#а-б_в1 #я'), ['а-б_в1', 'я']);
  assert.deepEqual(index.extractTags(''), []);
});

test('extractTags: URL и код-блоки не индексируются (T-199)', () => {
  assert.deepEqual(index.extractTags('https://example.test/page#anchor'), []);
  assert.deepEqual(index.extractTags('смотри t.me/stratum/42#comment'), []);
  assert.deepEqual(index.extractTags('```\n#код\n```'), []);
  assert.deepEqual(index.extractTags('инлайн `#код` и [ссылка](https://x.test/#ref)'), []);
  assert.deepEqual(index.extractTags('#веб и https://x.test/#ref'), ['веб']);
});

test('record: сообщение с хэштегами попадает в индекс, дубль не плодит запись (T-198)', () => {
  const first = index.record({
    chatId: -1001234567890, threadId: 5, messageId: 101, sessionId: 'session-a',
    ts: 1000, text: 'Задача #проект и #todo', source: 'tg',
  });
  assert.deepEqual(first.added, ['проект', 'todo']);
  assert.equal(index.size(), 2);

  const again = index.record({
    chatId: -1001234567890, threadId: 5, messageId: 101, sessionId: 'session-a',
    ts: 1000, text: 'Задача #проект и #todo', source: 'tg',
  });
  assert.deepEqual(again.added, [], 'дубль того же сообщения не индексируется');
  assert.deepEqual(again.skipped, ['проект', 'todo']);
  assert.equal(index.size(), 2);
});

test('record: строковый id веб-сообщения тоже индексируется и дедуплицируется', () => {
  const first = index.record({ chatId: 1, threadId: 2, messageId: 'legacy-message:7', sessionId: 's', ts: 5, text: '#веб', source: 'web' });
  assert.deepEqual(first.added, ['веб']);
  assert.equal(index.list({ tag: 'веб' }).items[0].messageId, 'legacy-message:7');
  const again = index.record({ chatId: 1, threadId: 2, messageId: 'legacy-message:7', sessionId: 's', ts: 5, text: '#веб', source: 'web' });
  assert.deepEqual(again.added, [], 'повтор не плодит запись');
});

test('record: без хэштегов и без messageId записи нет', () => {
  assert.deepEqual(index.record({ chatId: 1, threadId: 2, messageId: 3, text: 'просто текст' }), { added: [], skipped: [] });
  assert.deepEqual(index.record({ chatId: 1, threadId: 2, messageId: 0, text: '#тег' }), { added: [], skipped: ['тег'] });
  assert.equal(index.size(), 0);
});

test('list: фильтры по тегу, теме и сессии, новые сверху', () => {
  index.record({ chatId: 1, threadId: 2, messageId: 1, sessionId: 's1', ts: 100, text: '#a' });
  index.record({ chatId: 1, threadId: 2, messageId: 2, sessionId: 's2', ts: 200, text: '#a #b' });
  index.record({ chatId: 1, threadId: 3, messageId: 3, sessionId: 's2', ts: 300, text: '#b', source: 'web' });

  const byTag = index.list({ tag: '#a' });
  assert.equal(byTag.total, 2);
  assert.deepEqual(byTag.items.map((e) => e.messageId), [2, 1], 'новые сверху');
  assert.equal(index.list({ tag: 'b', sessionId: 's2' }).total, 2);
  assert.equal(index.list({ chatId: 1, threadId: 3 }).total, 1);
  assert.equal(index.list({}).items[0].source, 'web');
});

test('lastSource: последний источник темы — из последней записи', () => {
  index.record({ chatId: 1, threadId: 2, messageId: 1, ts: 100, text: '#a', source: 'tg' });
  index.record({ chatId: 1, threadId: 2, messageId: 2, ts: 200, text: '#b', source: 'web' });
  assert.equal(index.lastSource(1, 2), 'web');
  assert.equal(index.lastSource(1, 3), '');
});

test('cap 2000: старые вытесняются, файл остаётся валидным JSON (T-200)', () => {
  const entries = Array.from({ length: index.CAP - 1 }, (_, i) => ({
    tag: 'старый', chatId: 1, threadId: 2, messageId: i + 1, sessionId: 's',
    ts: 1000 + i, snippet: 's', source: 'tg',
  }));
  seed(entries);

  index.record({ chatId: 1, threadId: 2, messageId: 9001, ts: 99999, text: '#новый1 #новый2' });

  assert.equal(index.size(), index.CAP, 'не больше cap');
  const tags = index.counts();
  assert.equal(tags['новый1'], 1);
  assert.equal(tags['новый2'], 1);
  assert.equal(tags['старый'], index.CAP - 2);

  const raw = JSON.parse(fs.readFileSync(index.filePath(), 'utf8'));
  assert.equal(raw.version, 1);
  assert.ok(Array.isArray(raw.entries));
  const stat = fs.statSync(index.filePath());
  assert.equal(stat.mode & 0o777, 0o600, 'файл только для владельца');
});

test('T-202: индекс переживает перезапуск (reset читает файл), tmp не остаётся', () => {
  index.record({ chatId: 1, threadId: 2, messageId: 7, ts: 10, text: '#жив' });
  index.reset();
  assert.equal(index.size(), 1);
  const leftovers = fs.readdirSync(DIR).filter((name) => name.includes('.tmp-'));
  assert.deepEqual(leftovers, [], 'временных файлов не осталось');
});
