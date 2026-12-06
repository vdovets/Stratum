import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('манифест: dsh.bundle.patch, exports и files согласованы', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, '@stratum/dsh-stratum-mcp');
  assert.ok(pkg.version);
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.ok(fs.existsSync(path.join(root, 'cordis.patch.yml')));
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.exports['./icon'], './icon.svg');
  for (const item of ['cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg']) {
    assert.ok(pkg.files.includes(item), `files: ${item}`);
  }
});

test('патч: транспорт, адрес, токен через credential-ссылку, без литерала', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /name: '@deepseek-ai\/dsh-mcp-client'/);
  assert.match(patch, /serverName: stratum/);
  assert.match(patch, /transport: streamable-http/);
  assert.match(patch, /url: https:\/\/mcp\.offlinenet\.io\/mcp/);
  assert.match(patch, /Authorization: 'Bearer \$\{credential:STRATUM_MCP_TOKEN\}'/);
  assert.match(patch, /expandTemplates: true/);
  assert.match(patch, /failOnStartupError: true/);
  assert.match(patch, /toolCallTimeoutMs: 30000/);
  assert.ok(!/http:\/\//.test(patch), 'только https');
  assert.ok(!/Bearer (?!\$\{credential:)[A-Za-z0-9_-]{16,}/.test(patch), 'в патче нет литерального токена');
});

test('локали: заголовок, описание, существующий detail', () => {
  for (const lang of ['en', 'ru']) {
    const meta = JSON.parse(read(`locale/${lang}.json`)).meta;
    assert.ok(meta.title && meta.title.length > 3, `${lang}: title`);
    assert.ok(meta.description && meta.description.length > 10, `${lang}: description`);
    assert.ok(fs.existsSync(path.join(root, meta.detail)), `${lang}: ${meta.detail}`);
  }
});

test('иконка: SVG, не больше 256 КБ', () => {
  const icon = read('icon.svg');
  assert.match(icon, /^<svg /);
  assert.ok(Buffer.byteLength(icon) < 256 * 1024);
});

test('описание: оба инструмента и откат упомянуты', () => {
  const detail = read('docs/DETAIL.md');
  assert.match(detail, /mcp__stratum__recent_signals/);
  assert.match(detail, /mcp__stratum__market_snapshot/);
  assert.match(detail, /remove_bundle/);
  assert.match(detail, /credential:STRATUM_MCP_TOKEN/);
});
