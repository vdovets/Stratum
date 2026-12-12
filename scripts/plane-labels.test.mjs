/**
 * @file scripts/plane-labels.test.mjs
 * @role Тесты списка меток тем: фиксированный состав, идемпотентный план создания.
 * @uses node:test, node:assert, scripts/plane-labels.mjs, scripts/lib/plane-engine-core.mjs
 * @invariants Без сети: чистые функции и список.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_LABELS, planLabels } from './plane-labels.mjs';
import { TOPIC_LABELS } from './lib/plane-engine-core.mjs';

test('список меток: 8–10, цвета — HEX, имена не пустые', () => {
  assert.ok(PLAN_LABELS.length >= 8 && PLAN_LABELS.length <= 10, `меток ${PLAN_LABELS.length}`);
  for (const label of PLAN_LABELS) {
    assert.ok(label.name.trim());
    assert.match(label.color, /^#[0-9A-F]{6}$/i);
  }
});

test('список меток совпадает с TOPIC_LABELS движка: одно место правды', () => {
  assert.deepEqual(PLAN_LABELS.map((l) => l.name).sort(), [...TOPIC_LABELS].sort());
});

test('план: пустой проект — создать всё, ничего не «есть»', () => {
  const { create, present } = planLabels([]);
  assert.equal(create.length, PLAN_LABELS.length);
  assert.equal(present.length, 0);
});

test('план идемпотентен: существующие метки не создаются, регистр не мешает', () => {
  const existing = [{ id: '1', name: 'планер' }, { id: '2', name: 'Бот' }];
  const { create, present } = planLabels(existing);
  assert.deepEqual(present.sort(), ['Бот', 'Планер']);
  assert.equal(create.length, PLAN_LABELS.length - 2);
  assert.ok(!create.some((l) => l.name.toLowerCase() === 'бот'));
});

test('план не выдумывает метки вне списка', () => {
  const { create } = planLabels([{ id: '1', name: 'Чужая метка' }]);
  assert.ok(!create.some((l) => l.name === 'Чужая метка'));
  assert.equal(create.length, PLAN_LABELS.length);
});
