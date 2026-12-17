import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnv, buildEnv } from './beszel-key-rotate.mjs';

test('validateEnv requires KEY/TOKEN', () => {
  assert.throws(() => validateEnv([]), /KEY/);
  const m = validateEnv([{ name: 'KEY', value: 'ssh-ed25519 AAAA test' }, { name: 'TOKEN', value: 'x'.repeat(36) }]);
  assert.equal(m.TOKEN.length, 36);
});

test('buildEnv updates KEY/TOKEN and keeps others', () => {
  const env = [{ name: 'KEY', value: 'oldkey' }, { name: 'TOKEN', value: 'oldtoken' }, { name: 'OTHER', value: 'x' }];
  const out = buildEnv(env, 'ssh-ed25519 new', 'newtoken');
  const map = Object.fromEntries(out.map((e) => [e.name, e.value]));
  assert.equal(map.KEY, 'ssh-ed25519 new');
  assert.equal(map.TOKEN, 'newtoken');
  assert.equal(map.OTHER, 'x');
});
