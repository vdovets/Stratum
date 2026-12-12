// Тесты приёмника вебхуков Plane: канонизация подписи и текст сообщения.
//
// Почему это тест, а не «проверим в бою»: Plane подписывает HMAC не то тело, что
// отправляет (Python json.dumps против компактного JSON), поэтому ошибка в
// канонизации тихо даёт 401 и отключение вебхука после пяти доставок. Здесь
// проверяются все варианты, которые Plane может посчитать.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { pyDumps, candidates, verifySignature, composeMessage, composeKumaMessage, dedupeKey, resolveTarget } from '../hook.js';

const payload = {
  event: 'issue',
  action: 'updated',
  webhook_id: 'wh-1',
  workspace_id: 'ws-1',
  workspace_slug: 'stratum',
  data: {
    id: 'issue-1',
    name: 'Перевести стенд на HTTPS',
    sequence_id: 12,
    sort_order: 65535,
    state: { id: 'st-2', name: 'Готово', group: 'completed', color: '#16a34a' },
    assignees: [{ id: 'u-1', display_name: 'DSH Агент' }],
    project: 'p-1',
    updated_at: '2026-12-09T02:00:00+00:00',
  },
  activity: { field: 'state_id', old_value: 'st-1', new_value: 'st-2', actor: { id: 'u-2' } },
};

const hmac = (text, secret) => createHmac('sha256', secret).update(text, 'utf8').digest('hex');

test('pyDumps повторяет json.dumps: пробелы после разделителей и \\uXXXX для кириллицы', () => {
  assert.equal(pyDumps({ a: 1, b: 'да' }), '{"a": 1, "b": "\\u0434\\u0430"}');
  assert.equal(pyDumps([1, 2.5, true, null]), '[1, 2.5, true, null]');
  assert.equal(pyDumps('ё'), '"\\u0451"');
});

test('кандидаты включают компактный, питоновский и raw-вариант', () => {
  const raw = JSON.stringify(payload);
  const names = candidates(raw).map((c) => c.name);
  assert.ok(names.includes('raw'));
  assert.ok(names.includes('compact'));
  assert.ok(names.includes('py'));
});

test('sort_order как float тоже принимается (Python печатает 65535.0)', () => {
  const secret = 's3cret';
  const raw = JSON.stringify(payload);
  const pythonStyle = pyDumps(payload).replace('"sort_order": 65535,', '"sort_order": 65535.0,');
  const verdict = verifySignature(raw, hmac(pythonStyle, secret), secret);
  assert.equal(verdict.ok, true);
});

test('подпись над питоновской строкой принимается, над чужим телом — нет', () => {
  const secret = 's3cret';
  const raw = JSON.stringify(payload);
  const good = verifySignature(raw, hmac(pyDumps(payload), secret), secret);
  assert.equal(good.ok, true);
  const bad = verifySignature(raw, hmac('{"event": "issue"}', secret), secret);
  assert.equal(bad.ok, false);
  const wrongSecret = verifySignature(raw, hmac(pyDumps(payload), 'other'), secret);
  assert.equal(wrongSecret.ok, false);
});

test('без секрета или без заголовка подпись не проходит', () => {
  const raw = JSON.stringify(payload);
  assert.equal(verifySignature(raw, 'abc', '').ok, false);
  assert.equal(verifySignature(raw, '', 'secret').ok, false);
});

test('создание задачи — сообщение с номером и ссылкой', () => {
  const text = composeMessage({ ...payload, action: 'created' });
  assert.match(text, /^➕ Plane: #12 Перевести стенд на HTTPS/);
});

test('смена статуса — стрелка и название статуса', () => {
  const text = composeMessage(payload);
  assert.match(text, /^✅ Plane: #12 Перевести стенд на HTTPS → Готово/);
});

test('смена статуса приходит как поле state, а не state_id', () => {
  // Именно так Plane сериализует изменение статуса; раньше это молча отбрасывалось.
  const text = composeMessage({ ...payload, activity: { ...payload.activity, field: 'state' } });
  assert.ok(text, 'событие с field=state не должно теряться');
  assert.match(text, /^✅ Plane: #12 Перевести стенд на HTTPS → Готово/);
});

test('правка срока — понятная строка', () => {
  const text = composeMessage({
    ...payload,
    activity: { field: 'target_date', old_value: null, new_value: '2026-12-15' },
  });
  assert.match(text, /срок: 2026-12-15/);
});

test('комментарий — автор, html без тегов и сущностей', () => {
  // В вебхуке приходит только comment_html (строки comment_stripped там нет).
  const text = composeMessage({
    event: 'issue_comment',
    action: 'created',
    data: {
      id: 'c-1',
      comment_html: '<p>Готово &amp; проверено: 5 &lt; 7 &#39;ок&#39;</p><p>Второй абзац<br>с переносом</p>',
      issue: 'issue-1',
      project: 'p-1',
    },
    activity: { actor: { display_name: 'Владелец' } },
  });
  assert.match(text, /^💬 Plane · Владелец: Готово & проверено: 5 < 7 'ок'/);
  assert.match(text, /Второй абзац с переносом/);
  assert.ok(!/&amp;|&lt;|&gt;|&#39;|<p>/.test(text), 'без html-сущностей и тегов');
});

test('прочие события не шумят в тему', () => {
  assert.equal(composeMessage({ event: 'project', action: 'created', data: {} }), null);
  assert.equal(composeMessage({ ...payload, activity: { field: 'description_html' } }), null);
});

test('ключ дедупа различает поля и совпадает на повторе', () => {
  const a = dedupeKey(payload);
  const b = dedupeKey({ ...payload, activity: { ...payload.activity, field: 'target_date' } });
  assert.equal(a, dedupeKey(payload));
  assert.notEqual(a, b);
});

test('алерт Kuma: упал/поднялся, имя монитора и ссылка', () => {
  const down = composeKumaMessage({
    monitor: { id: 30, name: 'Plane CE', url: 'https://plane.offlinenet.io' },
    heartbeat: { status: 0, time: '2026-12-09 05:00:00' },
    msg: '🔴 Host is DOWN',
  });
  assert.match(down, /^🚨 Kuma · Plane CE: упал/);
  assert.match(down, /Host is DOWN/);
  assert.match(down, /https:\/\/plane\.offlinenet\.io/);

  const up = composeKumaMessage({
    monitor: { id: 30, name: 'Plane CE', url: 'https://plane.offlinenet.io' },
    heartbeat: { status: 1 },
    msg: '🟢 Host is UP',
  });
  assert.match(up, /^✅ Kuma · Plane CE: поднялся/);
});

test('алерт Kuma: heartbeat строкой и тестовое уведомление без полей', () => {
  const asString = composeKumaMessage({
    monitor: { name: 'Plane CE' },
    heartbeat: JSON.stringify({ status: 0 }),
    msg: 'down',
  });
  assert.match(asString, /упал/);
  const test = composeKumaMessage({ msg: 'Это тестовое уведомление' });
  assert.match(test, /^🔔 Kuma · монитор: событие/);
  assert.match(test, /тестовое уведомление/);
});

/* ---------- карта «проект → чат и тема» (решение 12.12 §13.2) ---------- */

const routes = [
  { project: 'SES', projectId: '31f67cdb-b140-4217-87e4-de29fa3bee28', chat: '-1003959616343', thread: 5198, area: 'workspace' },
  { project: 'CRYPT', projectId: 'crypto-uuid', chat: '-1003959616344', thread: 12, area: 'crypto' },
];

test('маршрут по UUID проекта из события', () => {
  const target = resolveTarget({ project: '31f67cdb-b140-4217-87e4-de29fa3bee28', routes, chat: 'default-chat', thread: '1' });
  assert.deepEqual(target, { chat: '-1003959616343', thread: '5198', area: 'workspace' });
});

test('маршрут по короткому идентификатору проекта', () => {
  const target = resolveTarget({ project: 'CRYPT', routes, chat: 'default-chat', thread: '1' });
  assert.equal(target.chat, '-1003959616344');
  assert.equal(target.area, 'crypto');
});

test('нет проекта в карте — тема по умолчанию, а не молчание', () => {
  const target = resolveTarget({ project: 'unknown-uuid', routes, chat: 'default-chat', thread: '7' });
  assert.deepEqual(target, { chat: 'default-chat', thread: '7', area: 'default' });
});

test('маршрут без thread берёт тему по умолчанию (карта не обязана повторять её)', () => {
  const target = resolveTarget({ project: 'SES', routes: [{ project: 'SES', chat: '-100' }], chat: 'default-chat', thread: '9' });
  assert.equal(target.thread, '9');
  assert.equal(target.chat, '-100');
  assert.equal(target.area, 'SES');
});
