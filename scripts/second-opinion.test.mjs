import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDocument, sanitize } from './second-opinion.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'second-opinion.mjs');

// Тела «секретов» собираются в рантайме: в файле теста нет готовых шаблонов,
// поэтому ни страж, ни проверка секретов не срабатывают на сам тест.
const fake = (prefix, count) => prefix + 'a'.repeat(count);

test('sanitize: ключи вычищаются, обычный текст — нет', () => {
  const yandex = fake('y0__', 20);
  const apiKey = fake('sk-', 20);
  const secret = sanitize(`ключ ${yandex} и ${apiKey}`);
  assert.equal(secret.redactions, 2);
  assert.ok(!secret.text.includes(yandex));
  assert.ok(secret.text.includes('<redacted:yandex-oauth>'));
  assert.ok(secret.text.includes('<redacted:api-key>'));

  const plain = sanitize('решение: использовать модульный реестр, ключ — не нужен');
  assert.equal(plain.redactions, 0);
  assert.equal(plain.text, 'решение: использовать модульный реестр, ключ — не нужен');
});

test('sanitize: Authorization и kv-секреты не утекают', () => {
  const token = fake('abc', 24);
  const auth = sanitize(`Authorization: Bearer ${token}`);
  assert.ok(!auth.text.includes(token));
  assert.ok(auth.text.includes('Authorization: Bearer <redacted:auth-header>'));

  const password = fake('hunter', 12);
  const kv = sanitize(`password=${password}`);
  assert.ok(!kv.text.includes(password));
  assert.ok(kv.text.includes('<redacted:kv-secret>'));
});

test('документ: секции, вопрос и пометка о секретах', () => {
  const value = fake('secret-value-', 6);
  const { markdown, redactions } = buildDocument({
    id: 'abc123',
    question: 'Верна ли схема модулей?',
    context: `token=${value}`,
  });
  assert.equal(redactions, 1);
  assert.match(markdown, /# Второе мнение/);
  assert.match(markdown, /## Вопрос/);
  assert.match(markdown, /Верна ли схема модулей\?/);
  assert.match(markdown, /вычищено 1/);
  assert.ok(!markdown.includes(value));
  assert.match(markdown, /Автоматическая отправка не выполняется/);
});

test('CLI: файл создаётся, секрет из контекста вычищен', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'second-opinion-'));
  const context = path.join(dir, 'context.md');
  const out = path.join(dir, 'opinion.md');
  const key = fake('sk-', 20);
  fs.writeFileSync(context, `контекст\nключ ${key}\n`);
  execFileSync(process.execPath, [script, '--question', 'Проверить план', '--context', context, '--out', out, '--id', 't1']);
  const text = fs.readFileSync(out, 'utf8');
  assert.match(text, /id: t1/);
  assert.ok(!text.includes(key));
  assert.match(text, /вычищено 1/);
});

test('документ: секрет в вопросе и ограничениях тоже вычищается', () => {
  const key = fake('sk-', 20);
  const { markdown, redactions } = buildDocument({
    id: 'q1',
    question: `Проверь план с ключом ${key}`,
    constraints: 'password=hunter2hunter2',
    checks: 'не смотреть token=abcdef',
  });
  assert.equal(redactions, 3);
  assert.ok(!markdown.includes(key));
  assert.ok(!markdown.includes('hunter2hunter2'));
  assert.ok(!markdown.includes('abcdef'));
  assert.match(markdown, /вычищено 3/);
});
