import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticate, hashToken, parseTokens, tokenHashHex } from '../src/auth.js';

function tokensOf(...pairs) {
  return new Map(pairs.map(([name, token]) => [name, hashToken(token)]));
}

test('tokenHashHex: sha256 в hex, детерминированный', () => {
  const hash = tokenHashHex('секрет-1');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hash, tokenHashHex('секрет-1'));
  assert.notEqual(hash, tokenHashHex('секрет-2'));
});

test('parseTokens: плоский объект и {"clients": {...}}', () => {
  const hex = tokenHashHex('abc');
  assert.deepEqual([...parseTokens({ dsh: hex }).keys()], ['dsh']);
  assert.deepEqual([...parseTokens({ clients: { perplexity: `sha256:${hex}` } }).keys()], ['perplexity']);
});

test('parseTokens: мусор отвергается, а не игнорируется', () => {
  assert.throws(() => parseTokens({}), /пуст/);
  assert.throws(() => parseTokens({ dsh: 'не-хеш' }), /sha256/);
  assert.throws(() => parseTokens({ 'имя с пробелом': tokenHashHex('a') }), /имя/);
  assert.throws(() => parseTokens('[]'), /объект/);
});

test('authenticate: 401 без заголовка, 403 чужой, клиент по токену', () => {
  const tokens = tokensOf(['dsh', 'tok-dsh'], ['perplexity', 'tok-ppx']);
  assert.equal(authenticate(undefined, tokens).status, 401);
  assert.equal(authenticate('Basic abc', tokens).status, 401);
  assert.equal(authenticate('Bearer не-наш', tokens).status, 403);
  assert.deepEqual(authenticate('Bearer tok-dsh', tokens), { ok: true, client: 'dsh' });
  assert.deepEqual(authenticate('bearer tok-ppx', tokens), { ok: true, client: 'perplexity' });
  assert.equal(authenticate('Bearer tok-dsh ', tokens).ok, true);
});

test('authenticate: лишние пробелы и регистр схемы', () => {
  const tokens = tokensOf(['dsh', 'tok']);
  assert.equal(authenticate('  Bearer   tok  ', tokens).client, 'dsh');
  assert.equal(authenticate('BEARER tok', tokens).client, 'dsh');
});
