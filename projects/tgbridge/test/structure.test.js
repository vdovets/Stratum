/**
 * @file test/structure.test.js
 * @role Тесты структуры проекта: шапки файлов, загрузка модулей, реестр команд.
 * @uses все модули src
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('каждый модуль начинается с шапки @file/@role', () => {
  const files = walk(path.join(ROOT, 'src'));
  assert.ok(files.length >= 15, `модулей слишком мало: ${files.length}`);
  for (const file of files) {
    const head = fs.readFileSync(file, 'utf8').split('\n').slice(0, 12).join('\n');
    assert.ok(head.startsWith('/**'), `${path.relative(ROOT, file)}: нет шапки`);
    assert.match(head, /@file /, `${path.relative(ROOT, file)}: нет @file`);
    assert.match(head, /@role /, `${path.relative(ROOT, file)}: нет @role`);
  }
});

test('модули загружаются без побочных эффектов', () => {
  const mods = [
    '../src/config', '../src/store', '../src/roles', '../src/runtime',
    '../src/lib/text', '../src/lib/time', '../src/lib/areas', '../src/lib/mirror',
    '../src/lib/telegram', '../src/lib/media', '../src/dsh/api', '../src/dsh/client',
    '../src/dsh/transport-api', '../src/dsh/transport-headless',
    '../src/features/sessions', '../src/features/watchers', '../src/features/bindings',
    '../src/features/reconcile', '../src/features/backup', '../src/features/reminders',
    '../src/features/ops', '../src/features/approvals', '../src/features/queue', '../src/features/metrics',
    '../src/features/archive-sync',
    '../src/features/general',
    '../src/ui', '../src/commands', '../src/tasks', '../src/handlers', '../src/poll',
  ];
  for (const mod of mods) assert.ok(require(mod), `не загрузился ${mod}`);
});

test('реестр команд: уникальные имена и допустимый формат', () => {
  const { BOT_COMMANDS, MENU_GROUPS } = require('../src/ui');
  const names = BOT_COMMANDS.map(([name]) => name);
  assert.equal(new Set(names).size, names.length, 'есть дубли команд');
  for (const name of names) assert.match(name, /^[a-z][a-z0-9_]{0,31}$/);
  assert.ok(MENU_GROUPS.length >= 4);
});

test('реестр команд: в блоке 360 есть организация', () => {
  const { BOT_COMMANDS } = require('../src/ui');
  const org = BOT_COMMANDS.find(([cmd]) => cmd === 'org');
  assert.ok(org, '/org отсутствует в меню');
  assert.match(org[1], /^360 · /);
});
