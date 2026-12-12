/**
 * @file test/aliases-visible.test.js
 * @role Алиасы из конфига действительно доходят до защиты и до /health:
 *       12.12 ключ TOPIC_ALIASES потерялся в /run/secrets/bridge.env, мост видел
 *       ноль адресатов, и «Входящие» снова стала сессией — молча.
 * @uses src/config, src/features/approvals, src/lib/topics
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.TOPIC_ALIASES = 'inbox=-100:7877';

const test = require('node:test');
const assert = require('node:assert/strict');

const { TOPIC_ALIASES } = require('../src/config');
const { isServiceTopic } = require('../src/lib/topics');
const { health } = require('../src/features/approvals');

test('алиасы из env видны и защищают поток-адресат', () => {
  assert.equal(TOPIC_ALIASES.size, 1);
  assert.equal(isServiceTopic(null, -100, 7877, TOPIC_ALIASES), true);
  assert.equal(isServiceTopic(null, -100, 50, TOPIC_ALIASES), false, 'соседняя тема обычная');
});

test('/health показывает число адресатов, а не ноль', () => {
  assert.equal(health().serviceTopics.aliases, 1);
});
