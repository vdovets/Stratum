/**
 * @file src/features/questions.js
 * @role Вопросы агента (`ask_user_question`) из DSH в теме Telegram: шаги 1…N, варианты
 *   кнопками, мультивыбор, ответ номером, кнопкой или текстом; карточка снимается,
 *   если человек ответил в вебе.
 * @exports handleQuestionRequest, handleQuestionCallback, takeQuestionText,
 *          hasSessionQuestion, questionStats, MAX_WAIT_MS
 * @uses lib/telegram, features/bindings
 * @invariants Ответ в DSH уходит ровно один раз; вопрос без ответа гасится и освобождает
 *             тему; тема без активной привязки получает `unavailable`; состояние — в
 *             памяти, после рестарта моста висящий вопрос просто переспросится агентом.
 */
const { tg } = require('../lib/telegram');
const bindingModel = require('./bindings');
const { clip } = require('../lib/text');
const { readJson } = require('../lib/http-json');
const topicNotice = require('./topic-notice');

/** Сколько ждём ответа, прежде чем сказать агенту «не дождались». Час. */
const MAX_WAIT_MS = 60 * 60 * 1000;
/** Сколько вариантов показываем кнопками: дальше текст и номер надёжнее. */
const MAX_BUTTONS = 12;
/** Предел тела запроса от плагина: вопросы бывают длинными, но не бесконечными. */
const MAX_BODY_BYTES = 262144;

const pending = new Map();   // id -> вопрос
const byTopic = new Map();   // 'chat:thread' -> [id]

function topicKey(chatId, threadId) {
  return `${Number(chatId)}:${Number(threadId) || 0}`;
}


function optionsOf(question) {
  return question && Array.isArray(question.options) ? question.options.filter((o) => o && typeof o === 'object') : [];
}

function labelOf(option, index) {
  const label = option && option.label !== undefined ? String(option.label) : '';
  return label.trim() === '' ? `вариант ${index + 1}` : label;
}

function activeQuestionFor(chatId, threadId) {
  const ids = byTopic.get(topicKey(chatId, threadId)) || [];
  for (const id of ids) {
    const question = pending.get(id);
    if (question && !question.finished) return question;
  }
  return null;
}

function selectedLabels(question) {
  const options = optionsOf(question.questions[question.index]);
  return [...question.selected].sort((a, b) => a - b).map((index) => labelOf(options[index], index));
}

function stepView(question) {
  const item = question.questions[question.index] || {};
  const total = question.questions.length;
  const head = total > 1 ? `❓ Шаг ${question.index + 1} из ${total}` : '❓ Вопрос агента';
  const lines = [item.header ? `${head} · ${clip(item.header, 80)}` : head, ''];
  lines.push(clip(item.question, 1500));
  if (item.detail) lines.push('', clip(item.detail, 1200));
  const options = optionsOf(item);
  if (options.length) {
    lines.push('');
    options.forEach((option, index) => {
      const description = option.description ? ' — ' + clip(option.description, 160) : '';
      lines.push(`${index + 1}. ${labelOf(option, index)}${description}`);
    });
    lines.push('');
    lines.push(item.multiSelect
      ? 'Отметьте варианты кнопками и нажмите «Готово». Свой вариант — сообщением.'
      : 'Можно нажать кнопку, написать номер или свой ответ сообщением.');
  } else {
    lines.push('', 'Ответьте сообщением.');
  }
  return lines.join('\n');
}

function stepKeyboard(question) {
  const item = question.questions[question.index] || {};
  const options = optionsOf(item);
  const rows = [];
  if (options.length && options.length <= MAX_BUTTONS) {
    if (item.multiSelect) {
      options.forEach((option, index) => rows.push([{
        text: (question.selected.has(index) ? '✅ ' : '▫️ ') + clip(labelOf(option, index), 56),
        callback_data: `q:${question.id}:${question.index}:t${index}`,
      }]));
      rows.push([{ text: '✔️ Готово', callback_data: `q:${question.id}:${question.index}:d` }]);
    } else {
      options.forEach((option, index) => rows.push([{
        text: clip(`${index + 1}. ${labelOf(option, index)}`, 62),
        callback_data: `q:${question.id}:${question.index}:${index}`,
      }]));
    }
  }
  rows.push([{ text: '⏭ Пропустить', callback_data: `q:${question.id}:${question.index}:s` }]);
  return { inline_keyboard: rows };
}

function index(question) {
  const ids = byTopic.get(topicKey(question.chatId, question.threadId)) || [];
  if (!ids.includes(question.id)) ids.push(question.id);
  byTopic.set(topicKey(question.chatId, question.threadId), ids);
}

function unindex(question) {
  const key = topicKey(question.chatId, question.threadId);
  const ids = (byTopic.get(key) || []).filter((id) => id !== question.id);
  if (ids.length) byTopic.set(key, ids);
  else byTopic.delete(key);
  pending.delete(question.id);
  try { require('./waiting').defaultWaiting.refresh().catch(() => {}); } catch {}
}

function close(question, note) {
  question.finished = true;
  clearTimeout(question.timer);
  unindex(question);
  if (!question.msgId) return;
  const text = note ? question.lastText + '\n\n' + note : question.lastText;
  tg('editMessageText', {
    chat_id: question.chatId,
    message_id: question.msgId,
    text: clip(text, 4000),
    reply_markup: { inline_keyboard: [] },
    disable_web_page_preview: true,
  }).catch(() => {});
}

async function showStep(question) {
  question.lastText = stepView(question);
  const payload = {
    chat_id: question.chatId,
    message_thread_id: question.threadId || undefined,
    text: question.lastText,
    reply_markup: stepKeyboard(question),
    disable_web_page_preview: true,
  };
  if (question.msgId) {
    const edited = await tg('editMessageText', { ...payload, message_id: question.msgId });
    if (edited.ok) return;
    question.msgId = null;
  }
  const sent = await tg('sendMessage', payload);
  question.msgId = sent.ok && sent.result ? sent.result.message_id : null;
  if (question.msgId && !question.notified) {
    question.notified = true;
    topicNotice.postCardNotice({
      chatId: question.chatId, threadId: question.threadId,
      text: `🔔 Вопрос ждёт ответа в теме «${question.title || '#' + question.threadId}».`,
      messageId: question.msgId,
    }).catch((e) => console.error('question notice:', e.message));
  }
}

function record(question, item) {
  question.answers[question.index] = item;
}

async function advance(question, note) {
  const edited = question.lastText + '\n\n✅ ' + note;
  if (question.msgId) {
    await tg('editMessageText', {
      chat_id: question.chatId,
      message_id: question.msgId,
      text: clip(edited, 4000),
      reply_markup: { inline_keyboard: [] },
      disable_web_page_preview: true,
    });
  }
  question.index += 1;
  question.selected = new Set();
  question.msgId = null;
  if (question.index >= question.questions.length) return finish(question);
  return showStep(question);
}

function finish(question) {
  question.finished = true;
  clearTimeout(question.timer);
  unindex(question);
  // Пропущенные шаги (если такие остались) — пустой ответ: это и значит «пропуск».
  const answers = question.questions.map((item, position) => (
    question.answers[position] || { id: item.id, selected: [] }
  ));
  question.resolve({ answers });
}

async function cancel(question, note) {
  if (question.finished) return;
  close(question, note || '⚠️ Вопрос снят.');
  question.resolve(null);
}

/**
 * Начать вопрос: найти тему, отправить первый шаг, дождаться ответа.
 * @param {{ sessionId?: string, callId?: string, questions?: object[] }} payload
 * @param {{ chatId: number, threadId: number }} binding
 */
function startQuestion(payload, binding) {
  const questions = (payload.questions || []).map((item, position) => ({
    id: item && item.id !== undefined ? String(item.id) : `q${position + 1}`,
    question: item && item.question !== undefined ? String(item.question) : '',
    header: item && item.header !== undefined ? String(item.header) : undefined,
    detail: item && item.detail !== undefined ? String(item.detail) : undefined,
    options: item && Array.isArray(item.options)
      ? item.options.map((option, index) => ({ ...option, label: labelOf(option, index) }))
      : undefined,
    multiSelect: Boolean(item && item.multiSelect),
  }));
  let resolve;
  const result = new Promise((done) => { resolve = done; });
  const question = {
    id: Math.random().toString(36).slice(2, 10),
    sessionId: payload.sessionId,
    callId: payload.callId,
    chatId: Number(binding.chatId),
    threadId: Number(binding.threadId) || 0,
    questions,
    answers: [],
    index: 0,
    selected: new Set(),
    msgId: null,
    notified: false,
    title: binding.title,
    lastText: '',
    finished: false,
    resolve,
    result,
  };
  question.timer = setTimeout(() => {
    void cancel(question, '⏳ Время на ответ вышло — передал вопрос в веб.');
  }, MAX_WAIT_MS);
  pending.set(question.id, question);
  index(question);
  try { require('./waiting').defaultWaiting.refresh().catch(() => {}); } catch {}
  void showStep(question);
  return question;
}

function bindingBySession(sessionId) {
  if (!sessionId) return null;
  return bindingModel.list().find((entry) => entry.sessionId === sessionId && entry.status === 'active') || null;
}


function reply(res, status, body) {
  if (res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * Приёмник `POST /question` от плагина `@stratum/question-telegram`.
 * Держит соединение, пока человек не ответит в теме, и отвечает батчем ответов.
 */
async function handleQuestionRequest(req, res) {
  let payload;
  try {
    payload = await readJson(req, MAX_BODY_BYTES);
  } catch (error) {
    return reply(res, 400, { error: error.message || 'bad json' });
  }
  const questions = payload && Array.isArray(payload.questions) ? payload.questions : [];
  let binding = questions.length ? bindingBySession(payload.sessionId) : null;
  if (!binding && questions.length) {
    // Сессия могла стартовать только что: авто-привязка идёт раз в 2 минуты, и вопрос
    // успевает прийти раньше темы. Создаём её сейчас, а не отвечаем «unavailable».
    try {
      const { autoSyncOnce } = require('./sessions');
      await autoSyncOnce();
    } catch (error) {
      console.error('question-binding:', error.message);
    }
    binding = bindingBySession(payload.sessionId);
  }
  if (!binding) {
    console.log('question-request: тема не привязана', String(payload && payload.sessionId).slice(0, 16));
    return reply(res, 200, { unavailable: true });
  }
  const question = startQuestion(payload, binding);
  console.log('question-request:', question.id, 'шагов', questions.length,
    'тема', topicKey(binding.chatId, binding.threadId));
  const onGone = () => { if (!res.writableEnded) void cancel(question, '⚠️ Ответ дан в вебе — вопрос снят.'); };
  res.on('close', onGone);
  const answers = await question.result;
  res.removeListener('close', onGone);
  if (!answers) {
    console.log('question-cancelled:', question.id);
    return reply(res, 200, { unavailable: true });
  }
  console.log('question-answered:', question.id, JSON.stringify(answers.answers.map((item) => item.id)));
  return reply(res, 200, answers);
}

/**
 * Нажатие кнопки вопроса. Возвращает true, если это была кнопка вопроса.
 * @param {any} cb callback_query
 */
async function handleQuestionCallback(cb) {
  const data = String((cb && cb.data) || '');
  if (!data.startsWith('q:')) return false;
  const [, id, step, action] = data.split(':');
  const question = pending.get(id);
  const chatId = cb.message.chat.id;
  const threadId = cb.message.message_thread_id || 0;
  if (!question || question.finished) {
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Вопрос уже неактуален' });
    return true;
  }
  if (Number(step) !== question.index) {
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Этот шаг уже пройден' });
    return true;
  }
  await tg('answerCallbackQuery', { callback_query_id: cb.id });
  const item = question.questions[question.index] || {};
  const options = optionsOf(item);
  if (action === 's') {
    record(question, { id: item.id, selected: [] });
    await advance(question, 'пропущено');
    return true;
  }
  if (action === 'd') {
    const labels = selectedLabels(question);
    record(question, { id: item.id, selected: labels });
    await advance(question, labels.length ? labels.join(', ') : 'пропущено');
    return true;
  }
  if (action.startsWith('t')) {
    const position = Number(action.slice(1));
    if (!Number.isInteger(position) || position < 0 || position >= options.length) return true;
    if (question.selected.has(position)) question.selected.delete(position);
    else question.selected.add(position);
    await tg('editMessageReplyMarkup', {
      chat_id: chatId, message_id: question.msgId, reply_markup: stepKeyboard(question),
    });
    return true;
  }
  const position = Number(action);
  if (!Number.isInteger(position) || position < 0 || position >= options.length) return true;
  record(question, { id: item.id, selected: [labelOf(options[position], position)] });
  await advance(question, labelOf(options[position], position));
  return true;
}

/**
 * Сообщение в теме, где висит вопрос, считается ответом на текущий шаг.
 * @returns {boolean} true — сообщение поглощено вопросом, задача не запускается.
 */
function takeQuestionText(chatId, threadId, text) {
  const question = activeQuestionFor(chatId, threadId);
  if (!question) return false;
  const value = String(text || '').trim();
  if (value === '') return false;
  const item = question.questions[question.index] || {};
  const options = optionsOf(item);
  if (options.length && /^\d+$/.test(value)) {
    const position = Number(value) - 1;
    if (position >= 0 && position < options.length) {
      record(question, { id: item.id, selected: [labelOf(options[position], position)] });
      void advance(question, labelOf(options[position], position));
      return true;
    }
  }
  const exact = options.findIndex((option, position) => labelOf(option, position) === value);
  if (exact >= 0) {
    record(question, { id: item.id, selected: [labelOf(options[exact], exact)] });
    void advance(question, labelOf(options[exact], exact));
    return true;
  }
  if (item.multiSelect) {
    record(question, { id: item.id, selected: selectedLabels(question), custom: value });
    void advance(question, value);
    return true;
  }
  record(question, { id: item.id, selected: [], custom: value });
  void advance(question, clip(value, 200));
  return true;
}

/** Есть ли висящий вопрос этой сессии: по нему решается, дублировать ли событие из потока. */
function hasSessionQuestion(sessionId) {
  if (!sessionId) return false;
  for (const question of pending.values()) {
    if (!question.finished && question.sessionId === sessionId) return true;
  }
  return false;
}

/** Открытые вопросы для сводки «Ждут ответа» (без сети). */
function openQuestions() {
  return [...pending.values()].filter((q) => !q.finished).map((q) => ({
    sessionId: q.sessionId || '', title: q.title || '',
    chatId: q.chatId, threadId: q.threadId, messageId: q.msgId || 0,
    step: q.index + 1, steps: q.questions.length,
  }));
}

/** Счётчики для `/health`: сколько вопросов ждёт ответа и какие темы заняты. */
function questionStats() {
  const open = [...pending.values()].filter((question) => !question.finished);
  return {
    open: open.length,
    topics: open.map((question) => ({
      topic: topicKey(question.chatId, question.threadId),
      step: question.index + 1,
      steps: question.questions.length,
    })),
  };
}

module.exports = {
  handleQuestionRequest, handleQuestionCallback, takeQuestionText,
  hasSessionQuestion, openQuestions, questionStats, MAX_WAIT_MS,
};
