// Проверки маршрута вопросов: кто отвечает первым, что возвращается в DSH.
// Мост и веб подменяются фейками — сеть и Telegram не нужны.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';

/** Кордоновый контекст с одним слушателем `user-questions/request`. */
function makeCtx() {
  const listeners = [];
  return {
    listeners,
    on(name, listener, options) {
      listeners.push({ name, listener, options });
      return () => true;
    },
  };
}

/** Запрос вопроса так, как его видит waterfall. */
function makeRequest(sessionId = 'session-abc') {
  const agent = { session: { header: { id: sessionId } } };
  return {
    agent,
    questions: [{ id: 'q1', question: 'Куда деплоим?', options: [{ label: 'staging' }, { label: 'prod' }] }],
    signal: new AbortController().signal,
    wait: { callId: 'call-1', timed: false },
  };
}

/** Фейковый мост: отдаёт заранее заданный ответ и запоминает тело запроса. */
function fakeBridge(body, { ok = true } = {}) {
  const calls = [];
  const fetchImpl = (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => body });
  };
  return { fetchImpl, calls };
}

/** Обещание, которое разрешится позже — вручную. */
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('ответ из Telegram побеждает, если пришёл первым', async () => {
  const ctx = makeCtx();
  const answers = { answers: [{ id: 'q1', selected: ['prod'] }] };
  const bridge = fakeBridge(answers);
  apply(ctx, { endpoint: 'http://bridge/question', fetchImpl: bridge.fetchImpl, tracePath: '/tmp/q-1.log' });
  const listener = ctx.listeners[0].listener;
  const web = deferred();
  const result = await listener(makeRequest(), () => web.promise);
  assert.deepEqual(result, answers);
  assert.equal(bridge.calls.length, 1);
  assert.equal(bridge.calls[0].body.sessionId, 'session-abc');
  assert.equal(bridge.calls[0].body.questions.length, 1);
  // веб-обещание осталось висеть — карточку закроет хост
  web.resolve({ answers: [{ id: 'q1', selected: ['staging'] }] });
});

test('ответ из веба побеждает, а вопрос в Telegram снимается', async () => {
  const ctx = makeCtx();
  const body = deferred();
  let bridgeSignal = null;
  const fetchImpl = (url, init) => {
    bridgeSignal = init.signal;
    return body.promise;
  };
  apply(ctx, { fetchImpl, tracePath: '/tmp/q-2.log' });
  const listener = ctx.listeners[0].listener;
  const webAnswer = { answers: [{ id: 'q1', selected: ['staging'] }] };
  const result = await listener(makeRequest(), () => Promise.resolve(webAnswer));
  assert.deepEqual(result, webAnswer);
  // соединение с мостом отменено: бот погасит карточку вопроса
  assert.equal(bridgeSignal.aborted, true);
  body.reject(new Error('aborted'));
});

test('мост не знает тему — ждём веб и возвращаем его ответ', async () => {
  const ctx = makeCtx();
  const bridge = fakeBridge({ unavailable: true });
  apply(ctx, { fetchImpl: bridge.fetchImpl, tracePath: '/tmp/q-3.log' });
  const listener = ctx.listeners[0].listener;
  const webAnswer = { answers: [{ id: 'q1', selected: ['staging'] }] };
  const result = await listener(makeRequest(), () => Promise.resolve(webAnswer));
  assert.deepEqual(result, webAnswer);
});

test('вкладки нет, но человек ответил в Telegram — возвращаем ответ бота', async () => {
  const ctx = makeCtx();
  const tg = deferred();
  const fetchImpl = () => tg.promise.then(() => ({ ok: true, json: async () => ({ answers: [{ id: 'q1', selected: ['prod'] }] }) }));
  apply(ctx, { fetchImpl, tracePath: '/tmp/q-4.log' });
  const listener = ctx.listeners[0].listener;
  const web = deferred();
  const pending = listener(makeRequest(), () => web.promise);
  // веб отказал первым: нет ответчика
  web.reject(new Error('no user-questions answerer accepted the request'));
  tg.resolve();
  const result = await pending;
  assert.deepEqual(result, { answers: [{ id: 'q1', selected: ['prod'] }] });
});

test('без живого агента запрос идёт дальше без запроса в мост', async () => {
  const ctx = makeCtx();
  let asked = 0;
  apply(ctx, { fetchImpl: () => { asked += 1; return Promise.resolve({ ok: true, json: async () => ({}) }); }, tracePath: '/tmp/q-5.log' });
  const listener = ctx.listeners[0].listener;
  const passthrough = { answers: [{ id: 'q1', selected: [] }] };
  const result = await listener({ questions: [] }, () => Promise.resolve(passthrough));
  assert.deepEqual(result, passthrough);
  assert.equal(asked, 0);
});

test('слушатель встаёт первым в цепочке', () => {
  const ctx = makeCtx();
  apply(ctx, { tracePath: '/tmp/q-6.log' });
  assert.equal(ctx.listeners.length, 1);
  assert.equal(ctx.listeners[0].name, 'user-questions/request');
  assert.deepEqual(ctx.listeners[0].options, { prepend: true });
});
