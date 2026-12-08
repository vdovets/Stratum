/**
 * @file test/menu-order.test.js
 * @role Порядок команд в меню Telegram: блоки идут целиком, справка — первой.
 * @uses src/ui
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');

const { BOT_COMMANDS } = require('../src/ui');

const ORDER = ['Справка', 'Проект', 'Теги', 'ИИ', 'Сервер', '360', 'Прочее'];

function groupOf(desc) {
  return desc.includes(' · ') ? desc.split(' · ')[0].trim() : 'Прочее';
}

test('блоки команд не перемешаны: начатый блок идёт до конца', () => {
  const seen = new Set();
  let prev = null;
  for (const [cmd, desc] of BOT_COMMANDS) {
    const group = groupOf(desc);
    if (group === prev) continue;
    assert.ok(!seen.has(group),
      `блок «${group}» разорван: /${cmd} идёт после другого блока`);
    seen.add(group);
    prev = group;
  }
});

test('порядок блоков: Справка → Проект → Теги → ИИ → Сервер → 360 → Прочее', () => {
  const groups = [...new Set(BOT_COMMANDS.map(([, desc]) => groupOf(desc)))];
  assert.deepEqual(groups, ORDER);
});

test('справка и меню стоят в начале меню', () => {
  const first = BOT_COMMANDS.slice(0, 2).map(([cmd]) => cmd);
  assert.deepEqual(first, ['help', 'menu']);
});

test('forget доступен из меню рядом с reminders', () => {
  const names = BOT_COMMANDS.map(([cmd]) => cmd);
  assert.ok(names.includes('forget'), '/forget не попадает в меню команд');
  assert.ok(names.indexOf('forget') > names.indexOf('reminders'));
});
