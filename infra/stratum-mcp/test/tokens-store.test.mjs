import test from 'node:test';
import assert from 'node:assert/strict';
import { createTokenStore } from '../src/tokens-store.js';

const tokensOf = (name) => new Map([[name, { hash: Buffer.alloc(32), prev: null, allow: ['*'] }]]);

test('tokens-store: файл перечитывается только при изменении mtime и размера', () => {
  let reads = 0;
  let mtimeMs = 1000;
  let size = 10;
  const store = createTokenStore('/tokens.json', {
    statFile: () => ({ mtimeMs, size }),
    readTokens: () => {
      reads += 1;
      return tokensOf(`client-${reads}`);
    },
  });
  assert.equal(store.get().keys().next().value, 'client-1');
  assert.equal(store.get().keys().next().value, 'client-1', 'без изменений файла — из кеша');
  assert.equal(reads, 1);
  mtimeMs = 2000;
  assert.equal(store.get().keys().next().value, 'client-2', 'mtime изменился — перечитали');
  assert.equal(reads, 2);
  size = 20;
  assert.equal(store.get().keys().next().value, 'client-3', 'размер изменился — перечитали');
  assert.equal(reads, 3);
});

test('tokens-store: битый новый файл не роняет сервис — работаем на прежнем наборе', () => {
  const errors = [];
  let good = true;
  let mtimeMs = 1;
  const store = createTokenStore('/tokens.json', {
    statFile: () => ({ mtimeMs, size: 5 }),
    readTokens: () => {
      if (!good) throw new Error('не JSON');
      return tokensOf('dsh');
    },
    onError: (error) => errors.push(error.message),
  });
  assert.equal(store.get().keys().next().value, 'dsh');
  good = false;
  mtimeMs = 2;
  assert.equal(store.get().keys().next().value, 'dsh', 'старый набор остался рабочим');
  assert.deepEqual(errors, ['не JSON']);
  good = true;
  mtimeMs = 3;
  assert.equal(store.get().keys().next().value, 'dsh');
});

test('tokens-store: первый запуск с битым файлом — ошибка, а не пустой набор', () => {
  const store = createTokenStore('/tokens.json', {
    statFile: () => ({ mtimeMs: 1, size: 1 }),
    readTokens: () => {
      throw new Error('мусор');
    },
  });
  assert.throws(() => store.get(), /мусор/);
});

test('tokens-store: пропавший файл не ломает работу с прежним набором', () => {
  let exists = true;
  const store = createTokenStore('/tokens.json', {
    statFile: () => {
      if (!exists) throw Object.assign(new Error('нет файла'), { code: 'ENOENT' });
      return { mtimeMs: 1, size: 1 };
    },
    readTokens: () => tokensOf('dsh'),
    onError: () => {},
  });
  assert.equal(store.get().keys().next().value, 'dsh');
  exists = false;
  assert.equal(store.get().keys().next().value, 'dsh');
});
