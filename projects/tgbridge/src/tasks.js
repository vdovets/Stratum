/**
 * @file src/tasks.js
 * @role Очередь и выполнение хода: параллелизм, прогресс, вопрос агента, финальный ответ.
 * @exports schedule, execute
 * @uses transport-api, transport-headless, sessions, telegram, store, bindings, runtime, areas, text
 * @invariants active уменьшается ровно один раз; ответ всегда доходит до темы; очередь добирает следующую задачу.
 */
const { runViaApi } = require('./dsh/transport-api');
const { runAgent } = require('./dsh/transport-headless');
const { sessionTitle } = require('./features/sessions');
const { topicName } = require('./lib/areas');
const { chunks, mdToHtml, human } = require('./lib/text');
const { send, tg, keyboard } = require('./lib/telegram');
const { state, save } = require('./store');
const bindingModel = require('./features/bindings');
const watchers = require('./features/watchers');
const runtime = require('./runtime');
const { MAX_PARALLEL, TRANSPORT, WORKDIR } = require('./config');


async function schedule(chatId, threadId, text, msg) {
  const key = `${chatId}:${threadId || 0}`;
  if (runtime.running.has(key)) { return send(chatId, threadId, 'Предыдущая задача ещё выполняется. Дождись ответа или /stop.', true); }
  if (runtime.counters.active >= MAX_PARALLEL) {
    runtime.queue.push({ chatId, threadId, text });
    return send(chatId, threadId, `Сейчас занято ${runtime.counters.active} задач(и), поставил в очередь.`, true);
  }
  await execute(chatId, threadId, text);
}

async function execute(chatId, threadId, text) {
  const key = `${chatId}:${threadId || 0}`;
  const started = Date.now();
  runtime.counters.active += 1;
  const placeholder = await tg('sendMessage', { chat_id: chatId, message_thread_id: threadId || undefined, text: '⏳ Думаю…' });
  const placeholderId = placeholder.ok ? placeholder.result.message_id : null;

  const known = bindingModel.get(chatId, threadId);
  // Отметка «в работе»: если бот перезапустится, он скажет об этом в тему,
  // а не потеряет сообщение молча.
  state.inflight = state.inflight || {};
  state.inflight[key] = String(text).slice(0, 200);
  save();
  let lastEdit = 0, shown = '';
  const clearInflight = () => { if (state.inflight && state.inflight[key]) { delete state.inflight[key]; save(); } };
  const onProgress = (streamed) => {
    if (!placeholderId) return;
    const now = Date.now();
    if (now - lastEdit < 3000) return;   // не чаще раза в 3 с: лимиты Telegram
    const body = (streamed.trim() + '\n\n✍️ пишу…').slice(0, 4000);
    if (!body || body === shown) return;
    shown = body; lastEdit = now;
    tg('editMessageText', { chat_id: chatId, message_id: placeholderId, text: body, disable_web_page_preview: true });
  };

  const onQuestion = async ({ callId, questions }, sid) => {
    state.pendingQuestion = state.pendingQuestion || {};
    state.pendingQuestion[key] = { sessionId: sid, callId, questions };
    save();
    const q = questions[0] || {};
    const lines = [];
    if (q.header) lines.push('❓ ' + q.header);
    if (q.question) lines.push(q.question);
    if (questions.length > 1) lines.push('(вопросов: ' + questions.length + ' — отвечу по первому, остальные пропущу)');
    const buttons = (q.options || []).slice(0, 8).map((o, idx) => ([{
      text: String(o.label || ('вариант ' + (idx + 1))).slice(0, 60),
      callback_data: 'qa:' + idx,
    }]));
    buttons.push([{ text: '⏭ Пропустить', callback_data: 'qa:skip' }]);
    await tg('sendMessage', {
      chat_id: chatId, message_thread_id: threadId || undefined,
      text: (lines.join('\n\n') || '❓ Вопрос') + '\n\nМожно выбрать кнопкой или ответить текстом.',
      reply_markup: { inline_keyboard: buttons },
      disable_web_page_preview: true,
    });
  };

  let res;
  if (TRANSPORT === 'headless') {
    res = await runAgent(text, known && known.sessionId, key, onProgress);
    if (res.error && /runs under agent|preset/i.test(res.error)) {
      res = await runAgent(text, null, key, onProgress);
      res.error = res.error || 'сессия была от другого профиля — начал новую';
    }
  } else {
    try {
      const onStatus = ({ step, tool }) => {
        if (!placeholderId) return;
        const now = Date.now();
        if (now - lastEdit < 3000) return;
        lastEdit = now;
        const line = `⚙️ ${tool ? tool + ' · ' : ''}шаг ${step || '?'} · ${human(now - started)}`;
        if (line === shown) return;
        shown = line;
        tg('editMessageText', { chat_id: chatId, message_id: placeholderId, text: line, disable_web_page_preview: true });
      };
      res = await runViaApi(text, known && known.sessionId, key, onProgress, onQuestion, onStatus);
    } catch (e) {
      console.error('api: сбой транспорта, откат на headless:', e.message);
      res = await runAgent(text, null, key, onProgress);
      res.error = res.error || 'API недоступен — ответ из отдельной сессии';
    }
  }
  runtime.running.delete(key);
  runtime.counters.active -= 1;

  const title = sessionTitle(res.sid);
  // Тема — pending до первого хода; после него привязка становится active.
  if (res.sid) {
    const bound = bindingModel.bind({
      chatId, threadId, sessionId: res.sid,
      title: title || (known && known.title) || '',
      area: (known && known.area) || WORKDIR,
    });
    if (!bound.ok) console.error('bind после хода:', bound.error, bound.conflicts || '');
    else watchers.sync();
  }
  if (title) bindingModel.touch(key, { title });
  const rec = bindingModel.get(chatId, threadId) || {};

  // Тема в Telegram называется как сессия в DSH: сначала по первой фразе,
  // после первого ответа — по настоящему названию сессии из её журнала.
  if (threadId) {
    const raw = (title || text.split('\n')[0]).trim().replace(/\s+/g, ' ').slice(0, 100);
    const name = raw.length > 3 ? topicName(rec.area || WORKDIR, raw) : rec.topicName;
    if (name && name !== rec.topicName) {
      const rr = await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name });
      if (rr.ok) bindingModel.touch(key, { topicName: name });
    }
  }

  let answer = (res.text || '').trim();
  if (!answer) answer = res.error ? `Ошибка: ${res.error}` : 'Задача завершена без текстового ответа.';
  answer += `\n\n⏱ ${human(Date.now() - started)}`;

  const parts = chunks(answer);
  let edited = false;
  if (placeholderId) {
    const rich = await tg('editMessageText', {
      chat_id: chatId, message_id: placeholderId, text: mdToHtml(parts[0]),
      parse_mode: 'HTML', disable_web_page_preview: true,
    });
    edited = rich.ok;
    if (!edited) {
      const plain = await tg('editMessageText', { chat_id: chatId, message_id: placeholderId, text: parts[0], disable_web_page_preview: true });
      edited = plain.ok;
    }
  }
  if (!edited) await send(chatId, threadId, parts[0]);
  for (const part of parts.slice(1)) await send(chatId, threadId, part);
  await tg('sendMessage', { chat_id: chatId, message_thread_id: threadId || undefined, text: 'Ещё что-нибудь?', reply_markup: keyboard(chatId) });
  if (state.pendingQuestion && state.pendingQuestion[key]) { delete state.pendingQuestion[key]; save(); }
  clearInflight();

  const next = runtime.queue.shift();
  if (next) execute(next.chatId, next.threadId, next.text);
}

module.exports = { schedule, execute };
