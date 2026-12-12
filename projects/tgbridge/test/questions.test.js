/**
 * @file test/questions.test.js
 * @role Вопросы ask_user_question в теме: первый шаг, шаги 1-2-3, номер, мультивыбор,
 *   снятие вопроса при ответе в вебе, /health и защита от чужих тем.
 * @uses src/features/questions, src/features/bindings
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42';
process.env.ALLOWED_CHATS = '42';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const calls = [];
let messageId = 100;
global.fetch = async (url, opts) => {
  const method = String(url).split('/').pop();
  calls.push({ method, body: opts && opts.body ? JSON.parse(opts.body) : null });
  return { ok: true, json: async () => ({ ok: true, result: { message_id: ++messageId } }) };
};

const bindingModel = require('../src/features/bindings');
const questions = require('../src/features/questions');

// Привязки подменяются точечно: тест не читает и не пишет state моста.
const bindings = new Map();
bindingModel.list = () => [...bindings.values()];
function bind(chatId, threadId, sessionId) {
  const record = { chatId, threadId, sessionId, status: 'active' };
  bindings.set(`${chatId}:${threadId}`, record);
  return record;
}

/** Тело запроса к приёмнику: `data`/`end` как у IncomingMessage. */
function fakeRequest(payload) {
  const emitter = new EventEmitter();
  setImmediate(() => {
    emitter.emit('data', Buffer.from(JSON.stringify(payload)));
    emitter.emit('end');
  });
  return emitter;
}

/** Ответ приёмника: пишет тело, отдаёт событие close как настоящий ServerResponse. */
function fakeResponse() {
  const emitter = new EventEmitter();
  const state = { status: 0, body: '', writableEnded: false };
  emitter.writeHead = (status) => { state.status = status; };
  emitter.end = (body) => { state.body = body; state.writableEnded = true; emitter.emit('close'); };
  emitter.state = state;
  return emitter;
}

// Карточки — сообщения в тему; строка в General идёт без message_thread_id.
function sent() {
  return calls.filter((call) => call.method === 'sendMessage' && call.body && call.body.message_thread_id).map((call) => call.body);
}

function notices() {
  return calls.filter((call) => call.method === 'sendMessage' && call.body && !call.body.message_thread_id).map((call) => call.body);
}

function callbacks() {
  return calls.filter((call) => call.method === 'editMessageText').map((call) => call.body);
}

/** Дождаться, пока мост отправит первый шаг. */
function tick(times = 3) {
  return new Promise((resolve) => {
    let left = times;
    const step = () => (left-- > 0 ? setImmediate(step) : resolve());
    step();
  });
}

/** id вопроса из callback_data последней клавиатуры. */
function questionIdFrom(body) {
  const row = body.reply_markup.inline_keyboard[0][0];
  return row.callback_data.split(':')[1];
}

test('вопрос до привязки: мост сам создаёт тему и карточка не теряется', async () => {
  calls.length = 0;
  const sessions = require('../src/features/sessions');
  const original = sessions.autoSyncOnce;
  sessions.autoSyncOnce = async () => { bind(42, 11, 'session-early'); return 1; };
  try {
    const res = fakeResponse();
    const pending = questions.handleQuestionRequest(fakeRequest({
      sessionId: 'session-early',
      questions: [{ id: 'q1', question: 'Тема ещё не создана?', options: [{ label: 'да' }, { label: 'нет' }] }],
    }), res);
    await tick();
    const card = sent()[0];
    assert.match(card.text, /Тема ещё не создана\?/);
    const id = questionIdFrom(card);
    await questions.handleQuestionCallback({
      id: 'cb-early', data: `q:${id}:0:1`, message: { chat: { id: 42 }, message_thread_id: 11 },
    });
    const answer = await pending;
    assert.equal(res.state.status, 200);
    assert.deepEqual(JSON.parse(res.state.body).answers, [{ id: 'q1', selected: ['нет'] }]);
  } finally {
    sessions.autoSyncOnce = original;
  }
});

test('один вопрос: кнопка варианта возвращает ответ в DSH', async () => {
  calls.length = 0;
  bind(42, 7, 'session-one');
  const res = fakeResponse();
  const pending = questions.handleQuestionRequest(fakeRequest({
    sessionId: 'session-one',
    questions: [{ id: 'q1', question: 'Куда деплоим?', options: [{ label: 'staging' }, { label: 'prod' }] }],
  }), res);
  await tick();
  const card = sent()[0];
  assert.match(card.text, /Куда деплоим\?/);
  assert.match(card.text, /1\. staging/);
  assert.equal(card.reply_markup.inline_keyboard.length, 3);   // 2 варианта + пропуск
  const id = questionIdFrom(card);
  assert.equal(questions.questionStats().open, 1);
  await questions.handleQuestionCallback({
    id: 'cb1', data: `q:${id}:0:1`, message: { chat: { id: 42 }, message_thread_id: 7 },
  });
  const answer = await pending;
  assert.equal(res.state.status, 200);
  assert.deepEqual(JSON.parse(res.state.body), { answers: [{ id: 'q1', selected: ['prod'] }] });
  assert.equal(questions.questionStats().open, 0);
  // карточка закрыта с пометкой ответа и без кнопок
  assert.match(callbacks().pop().text, /✅ prod/);
  assert.deepEqual(callbacks().pop().reply_markup, { inline_keyboard: [] });
});

test('шаги 1-2-3: второй шаг приходит после ответа на первый', async () => {
  calls.length = 0;
  bind(42, 8, 'session-steps');
  const res = fakeResponse();
  const pending = questions.handleQuestionRequest(fakeRequest({
    sessionId: 'session-steps',
    questions: [
      { id: 'a', header: 'Стенд', question: 'Где проверяем?', options: [{ label: 'staging' }, { label: 'prod' }] },
      { id: 'b', question: 'Сколько минут ждать?' },
      { id: 'c', header: 'Итог', question: 'Выкладывать?' },
    ],
  }), res);
  await tick();
  assert.match(sent()[0].text, /Шаг 1 из 3/);
  const id = questionIdFrom(sent()[0]);
  await questions.handleQuestionCallback({
    id: 'cb1', data: `q:${id}:0:0`, message: { chat: { id: 42 }, message_thread_id: 8 },
  });
  await tick();
  const second = sent().pop();
  assert.match(second.text, /Шаг 2 из 3/);
  // третий шаг: ответ текстом, а не кнопкой
  assert.equal(questions.takeQuestionText(42, 8, 'пять минут'), true);
  await tick();
  const third = sent().pop();
  assert.match(third.text, /Шаг 3 из 3/);
  // Строка в General — одна на вопрос, а не на каждый шаг.
  assert.equal(notices().length, 1);
  assert.equal(questions.takeQuestionText(42, 8, 'да'), true);
  const answer = await pending;
  assert.deepEqual(JSON.parse(res.state.body), {
    answers: [
      { id: 'a', selected: ['staging'] },
      { id: 'b', selected: [], custom: 'пять минут' },
      { id: 'c', selected: [], custom: 'да' },
    ],
  });
});

test('номер варианта в сообщении — это ответ, а не новая задача', async () => {
  calls.length = 0;
  bind(42, 9, 'session-number');
  const res = fakeResponse();
  const pending = questions.handleQuestionRequest(fakeRequest({
    sessionId: 'session-number',
    questions: [{ id: 'q1', question: 'Выбор', options: [{ label: 'раз' }, { label: 'два' }, { label: 'три' }] }],
  }), res);
  await tick();
  assert.equal(questions.takeQuestionText(42, 9, '3'), true);
  const answer = await pending;
  assert.deepEqual(JSON.parse(res.state.body).answers, [{ id: 'q1', selected: ['три'] }]);
});

test('мультивыбор: отметить два и нажать «Готово»', async () => {
  calls.length = 0;
  bind(42, 10, 'session-multi');
  const res = fakeResponse();
  const pending = questions.handleQuestionRequest(fakeRequest({
    sessionId: 'session-multi',
    questions: [{ id: 'q1', question: 'Что делаем?', multiSelect: true, options: [{ label: 'git' }, { label: 'tests' }, { label: 'docs' }] }],
  }), res);
  await tick();
  const id = questionIdFrom(sent()[0]);
  const cb = (data) => questions.handleQuestionCallback({
    id: 'cb', data, message: { chat: { id: 42 }, message_thread_id: 10 },
  });
  await cb(`q:${id}:0:t0`);
  await cb(`q:${id}:0:t2`);
  const markup = calls.filter((call) => call.method === 'editMessageReplyMarkup').pop().body.reply_markup;
  assert.match(markup.inline_keyboard[0][0].text, /^✅ git/);
  assert.match(markup.inline_keyboard[1][0].text, /^▫️ tests/);
  await cb(`q:${id}:0:d`);
  const answer = await pending;
  assert.deepEqual(JSON.parse(res.state.body).answers, [{ id: 'q1', selected: ['git', 'docs'] }]);
});

test('ответили в вебе — вопрос снимается и в DSH уходит unavailable', async () => {
  calls.length = 0;
  bind(42, 11, 'session-web');
  const res = fakeResponse();
  const pending = questions.handleQuestionRequest(fakeRequest({
    sessionId: 'session-web',
    questions: [{ id: 'q1', question: 'Вопрос', options: [{ label: 'a' }, { label: 'b' }] }],
  }), res);
  await tick();
  res.emit('close');   // плагин отменил соединение: человек ответил в браузере
  const answer = await pending;
  assert.equal(answer, undefined);
  assert.deepEqual(JSON.parse(res.state.body), { unavailable: true });
  assert.match(callbacks().pop().text, /Ответ дан в вебе/);
  assert.equal(questions.questionStats().open, 0);
});

test('тема без привязки — unavailable, сообщений нет', async () => {
  calls.length = 0;
  const res = fakeResponse();
  await questions.handleQuestionRequest(fakeRequest({
    sessionId: 'session-unknown',
    questions: [{ id: 'q1', question: 'Вопрос' }],
  }), res);
  assert.deepEqual(JSON.parse(res.state.body), { unavailable: true });
  assert.equal(sent().length, 0);
});

test('hasSessionQuestion видит висящий вопрос и забывает после ответа', async () => {
  calls.length = 0;
  bind(42, 12, 'session-has');
  const res = fakeResponse();
  const pending = questions.handleQuestionRequest(fakeRequest({
    sessionId: 'session-has',
    questions: [{ id: 'q1', question: 'Вопрос' }],
  }), res);
  await tick();
  assert.equal(questions.hasSessionQuestion('session-has'), true);
  assert.equal(questions.hasSessionQuestion('session-other'), false);
  assert.equal(questions.takeQuestionText(42, 12, 'пропустить'), true);
  await pending;
  assert.equal(questions.hasSessionQuestion('session-has'), false);
});
