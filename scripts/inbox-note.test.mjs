import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSources, parseExport } from './inbox-note.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'inbox-note.mjs');

const EXPORT = `# Резюме видео про плагины

Это короткая выжимка видео про плагины DeepSeek Harness и порядок настройки.

- **Что это:** YouTube Shorts с канала @demo.[^1_1]
- **Тема:** подборка плагинов для старта.[^1_1]
- **Теги:** #dsh #plugins

<div align="center">⁂</div>

[^1_1]: https://youtube.com/shorts/abc123\\#comet-fff731fd
[^2_1]: https://www.perplexity.ai/search/abcdef
`;

test('extractSources: сноски, фрагмент comet- отрезан, порядок сохранён', () => {
  assert.deepEqual(extractSources(EXPORT), [
    'https://youtube.com/shorts/abc123',
    'https://www.perplexity.ai/search/abcdef',
  ]);
});

test('parseExport: заголовок, источник, выжимка, claims, теги', () => {
  const note = parseExport(EXPORT, { file: 'inbox/123-doc-video.md', createdAt: new Date('2026-12-07T00:00:00Z') });
  assert.equal(note.title, 'Резюме видео про плагины');
  assert.equal(note.source_url, 'https://youtube.com/shorts/abc123');
  assert.equal(note.perplexity_url, 'https://www.perplexity.ai/search/abcdef');
  assert.match(note.summary, /короткая выжимка видео/);
  assert.deepEqual(note.claims, [
    'Что это: YouTube Shorts с канала @demo.',
    'Тема: подборка плагинов для старта.',
  ]);
  assert.deepEqual(note.tags, ['#dsh', '#plugins']);
  assert.equal(note.summary_source, 'perplexity');
  assert.equal(note.verified, false);
  assert.equal(note.verified_by, null);
  assert.equal(note.imported_from, '123-doc-video.md');
  assert.equal(note.created_at, '2026-12-07T00:00:00.000Z');
  assert.match(note.id, /^[a-f0-9]{12}$/);
});

test('стыд: raw_text из экспорта не сохраняется, длинный хвост не копируется', () => {
  const sentinel = 'СЕКРЕТНЫЙ_ХВОСТ_' + 'x'.repeat(200);
  const long = `${EXPORT}\n\n${'Длинный абзац. '.repeat(400)}${sentinel}\n`;
  const note = parseExport(long, { file: 'inbox/123.md' });
  assert.equal(Object.hasOwn(note, 'raw_text'), false, 'ключа raw_text нет');
  const json = JSON.stringify(note);
  assert.ok(!json.includes(sentinel), 'хвост не попал в заметку');
  assert.ok(note.summary.length <= 1500, 'выжимка ограничена');
});

test('секреты в экспорте вычищаются из заметки', () => {
  const key = 'sk-' + 'a'.repeat(20);
  const note = parseExport(`# Заголовок ${key}\n\nАбзац с ключом ${key} и текстом для выжимки.\n`, { file: 'x.md' });
  assert.ok(!JSON.stringify(note).includes(key), 'ключ вычищен');
  assert.ok(JSON.stringify(note).includes('<redacted:api-key>'));
});

test('CLI: пишет JSON-заметку в указанный путь', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-note-'));
  const file = path.join(dir, 'export.md');
  const out = path.join(dir, 'note.json');
  fs.writeFileSync(file, EXPORT);
  execFileSync(process.execPath, [script, '--file', file, '--out', out], { stdio: 'ignore' });
  const note = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(note.summary_source, 'perplexity');
  assert.equal(note.verified, false);
  assert.ok(!Object.hasOwn(note, 'raw_text'));
  assert.equal(note.imported_from, 'export.md');
});
