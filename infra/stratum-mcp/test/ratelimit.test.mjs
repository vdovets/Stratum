import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../src/ratelimit.js';

test('лимит 60/мин: 60 проходит, 61-й — отказ с retry-after', () => {
  let ts = 0;
  const limiter = createRateLimiter({ limit: 60, windowMs: 60_000, now: () => ts });
  for (let index = 0; index < 60; index += 1) assert.equal(limiter.check('dsh').ok, true);
  const denied = limiter.check('dsh');
  assert.equal(denied.ok, false);
  assert.equal(denied.retryAfterSec, 60);
  ts = 30_000;
  assert.equal(limiter.check('dsh').retryAfterSec, 30);
});

test('окно сбрасывается после windowMs', () => {
  let ts = 0;
  const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => ts });
  assert.equal(limiter.check('a').ok, true);
  assert.equal(limiter.check('a').ok, true);
  assert.equal(limiter.check('a').ok, false);
  ts = 1000;
  assert.equal(limiter.check('a').ok, true);
});

test('клиенты считаются отдельно', () => {
  const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, now: () => 0 });
  assert.equal(limiter.check('dsh').ok, true);
  assert.equal(limiter.check('dsh').ok, false);
  assert.equal(limiter.check('perplexity').ok, true);
});

test('старые корзины чистятся', () => {
  let ts = 0;
  const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: () => ts });
  limiter.check('a');
  ts = 5000;
  limiter.check('b');
  assert.equal(limiter.size(), 1);
});
