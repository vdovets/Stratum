/**
 * @file test/help.test.js
 * @role /help обязан упоминать каждую команду из реестра BOT_COMMANDS.
 * @uses src/ui
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { BOT_COMMANDS, helpText } = require('../src/ui');

test('help: в справке есть каждая команда из реестра', () => {
  const help = helpText();
  const missing = BOT_COMMANDS.map(([cmd]) => cmd).filter((cmd) => !help.includes('/' + cmd));
  assert.deepEqual(missing, [], 'команды без строки в /help: ' + missing.join(', '));
});
