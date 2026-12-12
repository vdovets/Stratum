/**
 * @file scripts/session-name.test.mjs
 * @role Тесты правила имени сессии: тема, короткое имя, границы, итоговая строка.
 * @uses node:test, node:assert, scripts/session-name.mjs
 * @invariants Без сети: проверяются чистые функции правила (`docs/planedhs.md` §3.7).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themeOf, shortName, compose, validate, suggest } from './session-name.mjs';

test('тема из префикса в квадратных скобках', () => {
  assert.equal(themeOf({ title: '[Планер] Страница настроек' }), 'Планер');
  assert.equal(themeOf({ title: 'Тема: Почта — DMARC' }), 'Почта');
});

test('тема по ключевым словам', () => {
  assert.equal(themeOf({ title: 'Сверка Plane ↔ DSH' }), 'Планер');
  assert.equal(themeOf({ title: 'Дайджест почты и DMARC' }), 'Почта');
  assert.equal(themeOf({ title: 'Защита служебной темы в боте' }), 'Бот');
});

test('темы нет — «Разное», а не пусто', () => {
  assert.equal(themeOf({ title: 'Greeting' }), 'Разное');
  assert.equal(themeOf({}), 'Разное');
});

test('короткое имя: без темы, номеров и фигур', () => {
  assert.equal(shortName('Планер · SES-15 Движок: одна сессия', { theme: 'Планер' }), 'Движок: одна сессия');
  assert.equal(shortName('[Почта] DKIM для stratum.is', { theme: 'Почта' }), 'DKIM для stratum.is');
});

test('короткое имя не длиннее 40 символов и режется по слову', () => {
  const long = 'Очень длинное название сессии, которое никак не влезает в сорок символов';
  const name = shortName(long, { max: 40 });
  assert.ok(name.length <= 40, `длина ${name.length}`);
  assert.ok(!name.endsWith(' '));
  assert.ok(long.startsWith(name));
});

test('итоговая строка по правилу', () => {
  assert.equal(compose({ theme: 'Планер', code: 'SES-15', name: 'Движок' }), 'Планер · SES-15 Движок');
  assert.equal(compose({ theme: 'Разное', name: 'Без задачи' }), 'Разное · Без задачи');
});

test('границы: имя ≤ 40, строка ≤ 60, один номер', () => {
  assert.equal(validate('Планер · SES-15 Движок').ok, true);
  assert.equal(validate('Планер · SES-15 Движок и SES-17 Диалог').ok, false);
  assert.match(validate('Планер · SES-15 Движок и SES-17 Диалог').problems.join(' '), /должен быть один/);
  assert.equal(validate(`Планер · SES-15 ${'я'.repeat(41)}`).ok, false);
  assert.equal(validate(`${'я'.repeat(61)}`).ok, false);
  assert.equal(validate('').ok, false);
});

test('предложение укладывается в границы само', () => {
  const s = suggest({ title: 'Планер: проверка логики и долгов сессий по всем сессиям сразу' });
  assert.equal(s.theme, 'Планер');
  assert.ok(s.full.length <= 60, `строка ${s.full.length}`);
  assert.equal(s.check.ok, true, s.check.problems.join('; '));
});

test('предложение с кодом задачи укладывается в границы', () => {
  const s = suggest({ title: 'Движок: одна сессия = одна задача', code: 'SES-15' });
  assert.match(s.full, /SES-15/);
  assert.ok(s.full.length <= 60, `строка ${s.full.length}`);
});
