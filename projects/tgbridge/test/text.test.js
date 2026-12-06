/**
 * @file test/text.test.js
 * @role Тесты чистых преобразований текста.
 * @uses src/lib/text
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chunks, mdToHtml, chunkText, messageText, human, repoFileLinks, fileButtons } = require('../src/lib/text');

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

test('mdToHtml: абсолютные ссылки остаются кликабельными', () => {
  assert.equal(mdToHtml('[x](https://example.com/a?b=1)'), '<a href="https://example.com/a?b=1">x</a>');
});

test('mdToHtml: относительный путь к файлу репозитория → GitHub-ссылка', () => {
  assert.equal(
    mdToHtml('[plan](docs/sessions/x.md)'),
    '<a href="https://github.com/vdovets/Stratum/blob/main/docs/sessions/x.md">plan</a>',
  );
  assert.equal(
    mdToHtml('[dir](projects/crypto/docs/)'),
    '<a href="https://github.com/vdovets/Stratum/tree/main/projects/crypto/docs/">dir</a>',
  );
});

test('mdToHtml: неизвестный путь и javascript: не становятся ссылками', () => {
  assert.equal(mdToHtml('[x](notes.txt)'), '[x](notes.txt)');
  assert.doesNotMatch(mdToHtml('[x](javascript:alert(1))'), /<a /);
});

test('repoFileLinks: только файлы репозитория, без дублей и ..', () => {
  const links = repoFileLinks('[a](docs/x.md) [b](projects/crypto/docs/) [c](docs/x.md) [d](../etc/passwd) [e](https://x.y/z) [g](AGENTS.md)');
  assert.deepEqual(links, ['docs/x.md', 'projects/crypto/docs/', 'AGENTS.md']);
});

test('fileButtons: путь в callback_data, длинный путь отбрасывается', () => {
  const rows = fileButtons(['docs/x.md', 'a'.repeat(80)]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0].callback_data, 'file:docs/x.md');
  assert.match(rows[0][0].text, /^📎 x\.md$/);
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
