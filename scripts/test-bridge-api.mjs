#!/usr/bin/env node
// Тест транспорта моста через API живого dsh web (без Telegram).
// Запускается внутри контейнера tgbridge:
//   BRIDGE_NO_START=1 node /workspace/scripts/test-bridge-api.mjs
// Telegram-вызовы перехватываются, реально ходит только API dsh.

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sent = [];

// Перехват Telegram: запоминаем payload, ответ всегда ok.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('api.telegram.org')) {
    const body = opts.body ? JSON.parse(String(opts.body)) : {};
    sent.push({ method: u.split('/').pop(), body });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: sent.length } }) };
  }
  return realFetch(url, opts);
};

const bridgePath = process.env.TEST_BRIDGE_PATH || '../projects/tgbridge/bridge.js';
const bridge = require(bridgePath);
const { execute, state } = bridge;

const CHAT = Number(process.env.TEST_CHAT || 60148637);
const TEXT = process.env.TEST_TEXT || 'Ответь одним словом: дуплекс';
const started = Date.now();

await execute(CHAT, 0, TEXT);
const seconds = Math.round((Date.now() - started) / 1000);

const texts = sent.map((s) => s.body.text).filter(Boolean);
const edits = sent.filter((s) => s.method === 'editMessageText').length;
const finalText = texts.length > 1 ? texts[texts.length - 2] : texts[texts.length - 1];
const thread = state.threads[`${CHAT}:0`] || {};

console.log(JSON.stringify({
  step: 'bridge-api',
  seconds,
  telegramCalls: sent.length,
  edits,
  first: String(texts[0] || '').slice(0, 40),
  final: String(finalText || '').slice(0, 200),
  sessionId: thread.sessionId || null,
}, null, 1));

// Проверка /open: привязать тему к свежей сессии по короткому id
let openOk = false;
if (thread.sessionId) {
  sent.length = 0;
  await bridge.handleCommand('/open', thread.sessionId.replace('session-', '').slice(0, 8), CHAT, 0);
  const reopened = state.threads[`${CHAT}:0`] || {};
  openOk = reopened.sessionId === thread.sessionId && sent.some((s) => String(s.body.text || '').includes('привязана'));
}
console.log(JSON.stringify({ step: 'open', ok: openOk }));

const ok = Boolean(thread.sessionId) && Boolean(finalText) && seconds < 180 && openOk;
process.exit(ok ? 0 : 1);
