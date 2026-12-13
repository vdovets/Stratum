/**
 * @file test/registry.test.js
 * @role Тесты витрины реестра: снимок, счётчики по папкам, строка «тема — номер ·
 *       поток · сессия», флаги, страницы, поиск и разбор callback_data.
 * @uses src/features/registry-index
 * @invariants Тесты не ходят в сеть, не пишут state.json и не меняют темы:
 *             витрина только читает снимок inbox/registry/registry.json.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const index = require('../src/features/registry-index');

const DAY = '2026-12-13';

function row(over = {}) {
  return {
    area: 'workspace', theme: 'Тема', topic: 'workspace · Тема', thread: 101,
    chatId: -1001234567890,
    id: 'SES-1', session: 'session-a', title: 'Тема', status: 'живая',
    task: 'SES-1 · В работе', labels: [], flags: [], ...over,
  };
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-registry-'));
}

function writeSnapshot(dir, rows, extra = {}) {
  const file = path.join(dir, 'registry.json');
  fs.writeFileSync(file, JSON.stringify({ day: DAY, areas: { workspace: 'Stratum chat ai', crypto: 'crypto', journal: 'journal' }, rows, ...extra }));
  return file;
}

test('readSnapshot: снимок читается, возраст считается от mtime', () => {
  const dir = tmpDir();
  const file = writeSnapshot(dir, [row()]);
  const snap = index.readSnapshot(file);
  assert.equal(snap.ok, true);
  assert.equal(snap.day, DAY);
  assert.equal(snap.rows.length, 1);
  assert.ok(snap.mtimeMs > 0);
  assert.ok(snap.ageMs >= 0);
});

test('readSnapshot: нет файла и битый JSON — ok:false с причиной, без исключения', () => {
  const dir = tmpDir();
  const missing = index.readSnapshot(path.join(dir, 'нет.json'));
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'ENOENT');
  const broken = path.join(dir, 'broken.json');
  fs.writeFileSync(broken, '{ не json');
  const bad = index.readSnapshot(broken);
  assert.equal(bad.ok, false);
  assert.ok(bad.error);
});

test('snapshotPath: путь внутри рабочей папки — снимок таймера', () => {
  const p = index.snapshotPath('/workspace');
  assert.equal(p, path.join('/workspace', 'inbox', 'registry', 'registry.json'));
});

test('summarize: строки, темы, живые/архив и флаги по папкам', () => {
  const rows = [
    row(),
    row({ id: null, flags: ['нет номера'], thread: 102 }),
    row({ area: 'crypto', id: 'SES-9', flags: ['нет задачи в Plane'], thread: null, status: 'архив' }),
    row({ area: 'journal', id: 'SES-12', flags: ['архив, задача «В работе»'] }),
  ];
  const { counts, areas } = index.summarize(rows, { workspace: 'Stratum chat ai' });
  assert.equal(counts.total, 4);
  assert.equal(counts.withTopic, 3);
  assert.equal(counts.alive, 3);
  assert.equal(counts.archive, 1);
  assert.equal(counts.problems, 3);
  assert.equal(counts.flags['нет номера'], 1);
  assert.equal(counts.actionable, 2, 'нет задачи и архив при «В работе» — действия');
  assert.equal(counts.incomplete, 1, 'нет номера — неполные данные');
  assert.deepEqual(areas.map((a) => a.area), ['workspace', 'crypto', 'journal']);
  assert.equal(areas[0].label, 'Stratum chat ai');
  assert.equal(areas[0].total, 2);
});

test('summarize: строка с действием и неполным флагом — в обеих осях, без расхождения счётчика', () => {
  const { counts } = index.summarize([row({ id: null, flags: ['номер из состояния', 'нет задачи в Plane'] })]);
  assert.equal(counts.problems, 1);
  assert.equal(counts.actionable, 1);
  assert.equal(counts.incomplete, 1);
});

test('rowLine: тема — номер · поток · сессия, флаги в конце', () => {
  const line = index.rowLine(row({ theme: 'Сверка', id: 'SES-28', thread: 39, status: 'живая', flags: ['нет номера'] }));
  assert.match(line, /\[Сверка\]\(https:\/\/t\.me\/c\/1234567890\/39\) — SES-28 · #39 · живая \(a\) ⚠ нет номера/);
  // Старый снимок без chatId — текстом, без ссылки и без падения.
  const legacy = index.rowLine({ theme: 'Сверка', thread: 39, session: 'session-a', status: 'живая', flags: [] });
  assert.match(legacy, /^Сверка — без номера/);
  const noTopic = index.rowLine(row({ theme: 'Без темы', thread: null, topic: '' }));
  assert.match(noTopic, /#?— · живая|— · живая/);
  const noSession = index.rowLine(row({ session: '', id: 'SES-9', flags: ['задача без сессии'] }));
  assert.match(noSession, /нет сессии/);
  const noId = index.rowLine(row({ id: null, flags: ['нет номера'] }));
  assert.match(noId, /без номера/);
});

test('menuView: счётчики, кнопки папок и расхождений, callback ≤64 байт', () => {
  const dir = tmpDir();
  const file = writeSnapshot(dir, [
    row(),
    row({ id: null, flags: ['нет номера'] }),
    row({ area: 'crypto', flags: ['нет номера'] }),
  ]);
  const view = index.menuView(index.readSnapshot(file));
  assert.match(view.text, /^📋 Реестр тем/);
  assert.match(view.text, /строк 3 · с темами 3 · живых 3/);
  assert.match(view.text, /⚠ действия: 0/);
  assert.match(view.text, /неполные данные: 2/);
  assert.match(view.text, /нет номера 2/);
  assert.match(view.text, /МСК/, 'время снимка — московское');
  const buttons = view.keyboard.inline_keyboard.flat();
  const cbs = buttons.map((b) => b.callback_data || '');
  assert.ok(cbs.includes('rg:a:workspace:1'));
  assert.ok(cbs.includes('rg:a:crypto:1'));
  assert.ok(cbs.includes('rg:p:1'));
  assert.ok(cbs.includes('rg:menu'));
  assert.ok(cbs.includes('tp:menu'), 'назад в каталог тем');
  for (const cb of cbs) assert.ok(Buffer.byteLength(cb) <= 64, 'длинный callback: ' + cb);
});

test('menuView: снимка нет — честный текст и кнопки, без падения', () => {
  const view = index.menuView(index.readSnapshot(path.join(tmpDir(), 'нет.json')));
  assert.equal(view.kind, 'missing');
  assert.match(view.text, /Снимка нет/);
  assert.match(view.text, /раз в 5 минут/);
  assert.ok(view.keyboard.inline_keyboard.flat().some((b) => b.callback_data === 'rg:menu'));
});

test('listView: папка — страницы по 10, счётчики не теряются, страница зажимается', () => {
  const dir = tmpDir();
  const rows = Array.from({ length: 25 }, (_, i) => row({ id: 'SES-' + (i + 1), thread: 100 + i }));
  const file = writeSnapshot(dir, rows);
  const snap = index.readSnapshot(file);
  const first = index.listView(snap, { kind: 'area', area: 'workspace', page: 1 });
  assert.match(first.text, /📁 Stratum chat ai · 25 строк/);
  assert.equal(first.total, 25);
  assert.equal(first.pages, 3);
  assert.equal(first.page, 1);
  assert.equal((first.text.match(/^• /gm) || []).length, 10);
  assert.match(first.text, /Страница 1 из 3/);
  const second = index.listView(snap, { kind: 'area', area: 'workspace', page: 2 });
  assert.equal(second.page, 2);
  const tail = index.listView(snap, { kind: 'area', area: 'workspace', page: 99 });
  assert.equal(tail.page, 3);
  assert.equal((tail.text.match(/^• /gm) || []).length, 5);
});

test('listView: расхождения — только строки с флагами, папка в скобках', () => {
  const dir = tmpDir();
  const file = writeSnapshot(dir, [
    row(),
    row({ flags: ['нет номера'] }),
    row({ area: 'crypto', flags: ['задача без сессии'], session: '' }),
  ]);
  const view = index.listView(index.readSnapshot(file), { kind: 'problems', page: 1 });
  assert.match(view.text, /⚠ Расхождения · 2 · действий 1/);
  assert.match(view.text, /Сначала строки, где нужно действие/);
  assert.match(view.text, /\[Stratum chat ai\]/);
  assert.match(view.text, /\[crypto\]/);
  assert.equal((view.text.match(/^• /gm) || []).length, 2);
});

test('listView: поиск по теме и номеру — одна страница', () => {
  const dir = tmpDir();
  const file = writeSnapshot(dir, [
    row({ theme: 'Сверка', title: 'Сверка' }),
    row({ theme: 'Журнал', title: 'Журнал', id: 'SES-7' }),
  ]);
  const snap = index.readSnapshot(file);
  const byTheme = index.listView(snap, { kind: 'search', query: 'сверк' });
  assert.match(byTheme.text, /🔎 «сверк» · 1/);
  const byId = index.listView(snap, { kind: 'search', query: 'SES-7' });
  assert.match(byId.text, /🔎 «SES-7» · 1/);
  const none = index.listView(snap, { kind: 'search', query: 'нет-такого' });
  assert.match(none.text, /Ничего не нашлось/);
});

test('staleNote: старый снимок и чужой день видны в тексте', () => {
  const dir = tmpDir();
  const file = writeSnapshot(dir, [row()]);
  const snap = index.readSnapshot(file);
  const later = snap.mtimeMs + 20 * 60 * 1000;
  const lines = index.staleNote(snap, later);
  assert.match(lines.join(' '), /таймер молчит/);
  const otherDay = index.staleNote({ ...snap, day: '2026-12-12', ageMs: 0 }, Date.parse('2026-12-13T10:00:00'));
  assert.match(otherDay.join(' '), /Снимок за 2026-12-12/);
});

test('parseArg: папки, расхождения, поиск и пустой аргумент', () => {
  assert.deepEqual(index.parseArg(''), { kind: 'menu' });
  assert.deepEqual(index.parseArg('crypto'), { kind: 'area', area: 'crypto', page: 1 });
  assert.deepEqual(index.parseArg('Крипта'), { kind: 'area', area: 'crypto', page: 1 });
  assert.deepEqual(index.parseArg('Журнал'), { kind: 'area', area: 'journal', page: 1 });
  assert.equal(index.parseArg('расхождения').kind, 'problems');
  assert.deepEqual(index.parseArg('SES-28'), { kind: 'search', query: 'SES-28' });
});

test('parseCallback: известные, устаревшие и чужие callback', () => {
  assert.deepEqual(index.parseCallback('rg:menu'), { kind: 'menu' });
  assert.deepEqual(index.parseCallback('rg:page'), { kind: 'page' });
  assert.deepEqual(index.parseCallback('rg:a:crypto:2'), { kind: 'area', area: 'crypto', page: 2 });
  assert.deepEqual(index.parseCallback('rg:p:3'), { kind: 'problems', page: 3 });
  assert.deepEqual(index.parseCallback('rg:a:bad area:1'), { kind: 'stale' });
  assert.deepEqual(index.parseCallback('rg:x'), { kind: 'stale' });
  assert.deepEqual(index.parseCallback('tp:menu'), { kind: 'not-registry' });
});

test('viewFor: неизвестная папка — stale, известная — строки, меню — сводка', () => {
  const dir = tmpDir();
  const file = writeSnapshot(dir, [row()]);
  const snap = index.readSnapshot(file);
  assert.deepEqual(index.viewFor(snap, { kind: 'area', area: 'nope', page: 1 }), { kind: 'stale' });
  const empty = index.viewFor(snap, { kind: 'area', area: 'journal', page: 1 });
  assert.equal(empty.kind, 'area', 'известная папка без строк — список, а не stale');
  assert.match(empty.text, /Пусто/);
  assert.equal(index.viewFor(snap, { kind: 'area', area: 'workspace', page: 1 }).kind, 'area');
  assert.equal(index.viewFor(snap, { kind: 'menu' }).kind, 'menu');
  assert.equal(index.viewFor(index.readSnapshot(path.join(dir, 'нет.json')), { kind: 'menu' }).kind, 'missing');
});

test('витрина только читает: ни state.json, ни файла снимка не пишет', () => {
  const dir = tmpDir();
  const file = writeSnapshot(dir, [row()]);
  const before = fs.readFileSync(file, 'utf8');
  const snap = index.readSnapshot(file);
  index.menuView(snap);
  index.listView(snap, { kind: 'area', area: 'workspace' });
  index.listView(snap, { kind: 'problems' });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'снимок не изменился');
  assert.equal(fs.existsSync(path.join(dir, 'state.json')), false, 'state.json не появился');
});
