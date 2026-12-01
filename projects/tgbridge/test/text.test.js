/**
 * @file test/text.test.js
 * @role Тесты чистых преобразований текста.
 * @uses src/lib/text
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chunks, mdToHtml, chunkText, messageText, human } = require('../src/lib/text');

test('chunks: короткий текст — одна часть', () => {
  assert.deepEqual(chunks('привет'), ['привет']);
});

test('chunks: длинный текст режется по лимиту и не теряет символы', () => {
  const src = ('строка текста\n').repeat(900);
  const parts = chunks(src, 3800);
  assert.ok(parts.length > 1);
  for (const part of parts) assert.ok(part.length <= 3800);
  assert.equal(parts.join(''), src);
});

test('mdToHtml: HTML из ответа экранируется', () => {
  assert.match(mdToHtml('<script>x</script>'), /^&lt;script&gt;/);
});

test('mdToHtml: markdown превращается в разметку Telegram', () => {
  const html = mdToHtml('**жирный** и `код`\n```js\nlet a = 1;\n```');
  assert.match(html, /<b>жирный<\/b>/);
  assert.match(html, /<code>код<\/code>/);
  assert.match(html, /<pre>let a = 1;<\/pre>/);
});

test('chunkText: все известные формы чанка', () => {
  assert.equal(chunkText({ text: 'a' }), 'a');
  assert.equal(chunkText({ textDelta: 'b' }), 'b');
  assert.equal(chunkText({ delta: { text: 'c' } }), 'c');
  assert.equal(chunkText({ choices: [{ delta: { content: 'd' } }] }), 'd');
  assert.equal(chunkText(null), '');
});

test('messageText: только текстовые блоки', () => {
  const data = { message: { content: [{ type: 'text', text: 'раз' }, { type: 'image' }, { type: 'text', text: 'два' }] } };
  assert.equal(messageText(data), 'раздва');
  assert.equal(messageText({}), '');
});

test('human: секунды и минуты', () => {
  assert.equal(human(5000), '5 с');
  assert.equal(human(65000), '1 мин 5 с');
});
