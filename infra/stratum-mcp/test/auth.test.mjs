import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticate, hashToken, parseTokens, tokenHashHex } from '../src/auth.js';

function tokensOf(...pairs) {
  return new Map(pairs.map(([name, token, allow]) => [name, { hash: hashToken(token), allow: allow ?? ['*'] }]));
}

test('tokenHashHex: sha256 в hex, детерминированный', () => {
  const hash = tokenHashHex('секрет-1');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hash, tokenHashHex('секрет-1'));
  assert.notEqual(hash, tokenHashHex('секрет-2'));
});

test('parseTokens: строка — полный доступ, объект — allow-список', () => {
  const hex = tokenHashHex('abc');
  const full = parseTokens({ dsh: hex }).get('dsh');
  assert.deepEqual(full.allow, ['*']);
  assert.equal(full.hash.length, 32);

  const limited = parseTokens({ clients: { perplexity: { hash: `sha256:${hex}`, allow: ['recent_signals', 'btc.*'] } } }).get('perplexity');
  assert.deepEqual(limited.allow, ['recent_signals', 'btc.*']);
});

test('parseTokens: мусор отвергается, а не игнорируется', () => {
  assert.throws(() => parseTokens({}), /пуст/);
  assert.throws(() => parseTokens({ dsh: 'не-хеш' }), /sha256/);
  assert.throws(() => parseTokens({ 'имя с пробелом': tokenHashHex('a') }), /имя/);
  assert.throws(() => parseTokens('[]'), /объект/);
  assert.throws(() => parseTokens({ clients: { dsh: { hash: tokenHashHex('a'), allow: [] } } }), /allow/);
  assert.throws(() => parseTokens({ clients: { dsh: { hash: tokenHashHex('a'), allow: ['a b'] } } }), /allow/);
  assert.throws(() => parseTokens({ clients: { dsh: { allow: ['*'] } } }), /sha256/);
});

test('authenticate: 401 без заголовка, 403 чужой, клиент и allow по токену', () => {
  const tokens = tokensOf(['dsh', 'tok-dsh'], ['perplexity', 'tok-ppx', ['recent_signals']]);
  assert.equal(authenticate(undefined, tokens).status, 401);
  assert.equal(authenticate('Basic abc', tokens).status, 401);
  assert.equal(authenticate('Bearer не-наш', tokens).status, 403);
  assert.deepEqual(authenticate('Bearer tok-dsh', tokens), { ok: true, client: 'dsh', allow: ['*'] });
  assert.deepEqual(authenticate('bearer tok-ppx', tokens), { ok: true, client: 'perplexity', allow: ['recent_signals'] });
});

test('authenticate: лишние пробелы и регистр схемы', () => {
  const tokens = tokensOf(['dsh', 'tok']);
  assert.equal(authenticate('  Bearer   tok  ', tokens).client, 'dsh');
  assert.equal(authenticate('BEARER tok', tokens).client, 'dsh');
});

test('parseTokens: prev — необязательный второй хеш, мусор в нём отвергается', () => {
  const current = tokenHashHex('новый');
  const previous = tokenHashHex('старый');
  const parsed = parseTokens({ clients: { dsh: { hash: current, prev: previous, allow: ['*'] } } }).get('dsh');
  assert.equal(parsed.prev.length, 32);
  assert.equal(parseTokens({ dsh: current }).get('dsh').prev, null);
  assert.throws(() => parseTokens({ dsh: { hash: current, prev: 'не-хеш' } }), /prev/);
});

test('authenticate: во время окна ротации работают оба токена, после confirm — только новый', () => {
  const tokens = new Map([
    [
      'dsh',
      { hash: hashToken('новый'), prev: hashToken('старый'), allow: ['*'] },
    ],
  ]);
  assert.equal(authenticate('Bearer новый', tokens).ok, true);
  assert.equal(authenticate('Bearer старый', tokens).ok, true);
  assert.equal(authenticate('Bearer чужой', tokens).status, 403);

  const closed = new Map([['dsh', { hash: hashToken('новый'), prev: null, allow: ['*'] }]]);
  assert.equal(authenticate('Bearer новый', closed).ok, true);
  assert.equal(authenticate('Bearer старый', closed).status, 403);
});
