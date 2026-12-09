import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('манифест: dsh.bundle.patch, exports и files согласованы', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, '@stratum/dsh-plane-mcp');
  assert.ok(pkg.version);
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.ok(fs.existsSync(path.join(root, 'cordis.patch.yml')));
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.exports['./icon'], './icon.svg');
  for (const item of ['cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg']) {
    assert.ok(pkg.files.includes(item), `files: ${item}`);
  }
});

test('патч: stdio, закреплённая версия сервера, адрес и слаг воркспейса', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /name: '@deepseek-ai\/dsh-mcp-client'/);
  assert.match(patch, /serverName: plane/);
  assert.match(patch, /transport: stdio/);
  assert.match(patch, /plane-mcp-server==0\.3\.7/);
  assert.match(patch, /PLANE_BASE_URL: https:\/\/plane\.offlinenet\.io/);
  assert.match(patch, /PLANE_WORKSPACE_SLUG: stratum/);
  assert.match(patch, /failOnStartupError: true/);
  assert.match(patch, /startupTimeoutMs: 180000/);
});

test('токен не хранится в конфиге: только чтение файла секрета', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /\. \/run\/secrets\/plane\.env/);
  // Литерального PAT быть не должно: токен Plane — 40-символьный hex или длиннее.
  assert.ok(!/PLANE_API_KEY:\s*[A-Za-z0-9]{30,}/.test(patch), 'в патче нет значения токена');
  assert.ok(!/plane_[a-z0-9]{20,}/.test(patch), 'в патче нет токена Plane');
});

test('документация: файл секрета и проверка подключения описаны', () => {
  const detail = read('docs/DETAIL.md');
  assert.match(detail, /\/run\/secrets\/plane\.env/);
  assert.match(detail, /PLANE_API_KEY/);
  assert.match(detail, /mcp__plane__/);
  assert.match(detail, /remove_bundle/);
});

test('локали: заголовок, описание, существующий detail', () => {
  for (const lang of ['en', 'ru']) {
    const meta = JSON.parse(read(`locale/${lang}.json`)).meta;
    assert.ok(meta.title && meta.title.length > 3, `${lang}: title`);
    assert.ok(meta.description && meta.description.length > 10, `${lang}: description`);
    assert.ok(fs.existsSync(path.join(root, meta.detail)), `${lang}: detail`);
  }
});
