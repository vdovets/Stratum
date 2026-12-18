/**
 * @file scripts/secret-mask.test.mjs
 * @role Тесты маски: значение никогда не попадает в вывод, имена и длины — видны.
 * @uses node:test, node:assert, scripts/lib/secret-mask.mjs
 * @invariants Проверяем именно то, что сломалось дважды: утечка значения из ответа API.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskValue, maskUrl, maskEnv, maskYaml, maskJson, looksSecret } from './lib/secret-mask.mjs';

test('имя с секретом угадывается, обычное — нет', () => {
  assert.equal(looksSecret('POSTGRES_PASSWORD'), true);
  assert.equal(looksSecret('SECRET_KEY'), true);
  assert.equal(looksSecret('GEMINI_API_KEY'), true);
  assert.equal(looksSecret('DATABASE_URL'), true);
  assert.equal(looksSecret('PGHOST'), false);
  assert.equal(looksSecret('EMAIL_PORT'), false);
});

test('значение не печатается: только маска и длина', () => {
  const out = maskValue('POSTGRES_PASSWORD', 'abcd1234');
  assert.ok(!out.includes('abcd1234'));
  assert.match(out, /8/);
});

test('URL: пароль скрыт, адрес виден', () => {
  const out = maskUrl('postgresql://plane:s3cretpass@plane-db:5432/plane');
  assert.ok(!out.includes('s3cretpass'));
  assert.match(out, /plane-db:5432\/plane/);
  assert.match(out, /:\*\*\*\(10\)@/);
});

test('env контейнера: секретные строки маскируются, остальные целы', () => {
  const out = maskEnv(['PGHOST=plane-db', 'POSTGRES_PASSWORD=hunter2', 'SECRET_KEY=abcdef']);
  assert.deepEqual(out[0], 'PGHOST=plane-db');
  assert.ok(!out.join(' ').includes('hunter2'));
  assert.ok(!out.join(' ').includes('abcdef'));
  assert.match(out[1], /POSTGRES_PASSWORD=«\*\*\*»/);
});

test('YAML стека: пароль в якоре и в URL не виден', () => {
  const yaml = [
    'x-db-env: &db-env',
    '  POSTGRES_PASSWORD: 99818c69d4bf2b3806e09b65',
    '  PGHOST: plane-db',
    '  DATABASE_URL: postgresql://plane:99818c69d4bf2b3806e09b65@plane-db:5432/plane',
  ].join('\n');
  const out = maskYaml(yaml);
  assert.ok(!out.includes('99818c69d4bf2b3806e09b65'), 'значение пароля не должно остаться');
  assert.match(out, /PGHOST: plane-db/);
  assert.match(out, /POSTGRES_PASSWORD: «\*\*\*» \(24\)/);
  assert.match(out, /plane-db:5432\/plane/);
});

test('JSON ответа: секретные поля маскируются рекурсивно', () => {
  const out = maskJson({ Name: 'plane', Env: ['A=1'], secret_key: 'plane_wh_abc', nested: { token: 'xyz' } });
  const text = JSON.stringify(out);
  assert.ok(!text.includes('plane_wh_abc'));
  assert.ok(!text.includes('xyz'));
  assert.ok(text.includes('plane'));
  assert.ok(text.includes('A=1'));
});
