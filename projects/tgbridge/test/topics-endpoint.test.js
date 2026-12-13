/**
 * @file test/topics-endpoint.test.js
 * @role Маршрут GET /topics.json: привязки «тема ↔ сессия» без секретов.
 * @uses src/features/approvals (topicsList)
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-topics-'));
process.env.BRIDGE_STATE_FILE = path.join(dir, 'state.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

fs.writeFileSync(process.env.BRIDGE_STATE_FILE, JSON.stringify({
  bindings: {
    '-100:77': { sessionId: 's1', topicName: 'workspace · Крипта', title: 'Крипта', status: 'active', primary: true },
    '-100:78': { sessionId: 's2', topicName: 'workspace · Планер', title: 'Планер', status: 'stale' },
    '-100:79': { title: 'пустая тема', status: 'pending' },
  },
}), 'utf8');

const test = require('node:test');
const assert = require('node:assert/strict');
const { topicsList } = require('../src/features/approvals');

test('отдаёт все привязки: поток, сессия, имя темы, статус', () => {
  const out = topicsList();
  assert.equal(out.ok, true);
  assert.equal(out.count, 3);
  const крипта = out.topics.find((t) => t.threadId === 77);
  assert.equal(крипта.sessionId, 's1');
  assert.equal(крипта.topicName, 'workspace · Крипта');
  assert.equal(крипта.status, 'active');
  assert.equal(крипта.primary, true);
});

test('тема без сессии остаётся в списке — реестру нужен факт, а не догадка', () => {
  const out = topicsList();
  const пустая = out.topics.find((t) => t.threadId === 79);
  assert.equal(пустая.sessionId, '');
  assert.equal(пустая.status, 'pending');
});

test('в ответе нет секретов и лишних полей', () => {
  const out = topicsList();
  const keys = Object.keys(out.topics[0]).sort();
  assert.deepEqual(keys, ['chatId', 'primary', 'sessionId', 'status', 'threadId', 'title', 'topicName']);
  assert.ok(!JSON.stringify(out).includes('test-token'));
});
