import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hashToken, parseTokens } from '../src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'scripts', 'tokens.mjs');

/** Прогон скрипта в изолированном каталоге: настоящий secrets/ не трогаем. */
function makeEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-tokens-'));
  return {
    dir,
    file: path.join(dir, 'tokens.json'),
    run(...args) {
      return execFileSync('node', [script, ...args], {
        env: { ...process.env, TOKENS_DIR: dir, TOKENS_FILE: path.join(dir, 'tokens.json') },
        encoding: 'utf8',
      });
    },
    tokens() {
      return parseTokens(fs.readFileSync(path.join(dir, 'tokens.json'), 'utf8'));
    },
    plaintext(client) {
      const value = fs.readFileSync(path.join(dir, `${client}.token`), 'utf8').trim();
      return value;
    },
  };
}

test('tokens.mjs: issue пишет хеш и плейнтекст 600, значение не печатается', () => {
  const env = makeEnv();
  const out = env.run('issue', 'dsh', '--allow', '*');
  const token = env.plaintext('dsh');
  assert.ok(!out.includes(token), 'значение токена не должно попадать в вывод');
  const record = env.tokens().get('dsh');
  assert.deepEqual(record.hash.toString('hex'), hashToken(token).toString('hex'));
  const mode = fs.statSync(path.join(env.dir, 'dsh.token')).mode & 0o777;
  assert.equal(mode, 0o600);
});

test('tokens.mjs: rotate оставляет старый токен рабочим, confirm его отзывает', () => {
  const env = makeEnv();
  env.run('issue', 'perplexity', '--allow', 'recent_signals');
  const first = env.plaintext('perplexity');

  const out = env.run('rotate', 'perplexity');
  const second = env.plaintext('perplexity');
  assert.notEqual(second, first, 'плейнтекст должен обновиться');
  assert.ok(!out.includes(second));

  const during = env.tokens().get('perplexity');
  // Часовой пояс: новое значение — message.hash, старое — message.prev.
  assert.equal(during.hash.toString('hex'), hashToken(second).toString('hex'));
  assert.equal(during.prev.toString('hex'), hashToken(first).toString('hex'));
  assert.deepEqual(during.allow, ['recent_signals'], 'allow сохраняется при ротации');

  // Повторная ротация до confirm запрещена: иначе потеряется ещё не заменённый токен.
  assert.throws(() => env.run('rotate', 'perplexity'), /сначала confirm/);

  env.run('confirm', 'perplexity');
  const after = env.tokens().get('perplexity');
  assert.equal(after.prev, null);
  assert.equal(after.hash.toString('hex'), hashToken(second).toString('hex'));
  assert.throws(() => env.run('confirm', 'perplexity'), /окно ротации не открыто/);
});

test('tokens.mjs: list показывает открытое окно, revoke убирает клиента', () => {
  const env = makeEnv();
  env.run('issue', 'dsh', '--allow', '*');
  assert.ok(!env.run('list').includes('окно ротации'));
  env.run('rotate', 'dsh');
  assert.match(env.run('list'), /окно ротации/);
  const out = env.run('revoke', 'dsh');
  assert.match(out, /отозван/);
  assert.ok(!fs.readFileSync(path.join(env.dir, 'tokens.json'), 'utf8').includes('dsh'));
});

test('tokens.mjs: rotate для неизвестного клиента — ошибка, а не новый клиент', () => {
  const env = makeEnv();
  env.run('issue', 'dsh', '--allow', '*');
  assert.throws(() => env.run('rotate', 'unknown'), /сначала issue/);
  // Имя клиента проверяется по тому же шаблону, что в auth.js.
  assert.throws(() => env.run('rotate', 'Нет-Такого'), /имя клиента/);
});

test('tokens.mjs: allow сужает список без смены токена и окна', () => {
  const env = makeEnv();
  env.run('issue', 'dsh', '--allow', '*');
  env.run('rotate', 'dsh');
  const before = env.tokens().get('dsh');
  const plainBefore = env.plaintext('dsh');
  const out = env.run('allow', 'dsh', '--allow', 'recent_signals,market_snapshot');
  const after = env.tokens().get('dsh');
  assert.ok(!out.includes(plainBefore), 'значение токена не печатается');
  assert.equal(after.hash.toString('hex'), before.hash.toString('hex'), 'токен не меняется');
  assert.equal(after.prev.toString('hex'), before.prev.toString('hex'), 'окно ротации сохраняется');
  assert.equal(env.plaintext('dsh'), plainBefore, 'плейнтекст не переписывается');
  assert.deepEqual(after.allow, ['recent_signals', 'market_snapshot']);
  assert.throws(() => env.run('allow', 'dsh', '--allow', ''), /корректный --allow/);
  assert.throws(() => env.run('allow', 'dsh', '--allow', 'recent signals'), /корректный --allow/);
  assert.throws(() => env.run('allow', 'dsh', '--allow', ','), /корректный --allow/);
  assert.throws(() => env.run('issue', 'x', '--allow', 'recent signals'), /корректный --allow/);
  assert.throws(() => env.run('allow', 'unknown', '--allow', 'x'), /сначала issue/);
});
