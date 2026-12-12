/**
 * @file src/tasks.js
 * @role Очередь и выполнение хода: занятость темы, позиция в очереди, прогресс, вопрос агента, финальный ответ.
 * @exports schedule, execute, drain, stopTurn, setTurnRunner
 * @uses transport-api, transport-headless, queue, metrics, sessions, telegram, store, bindings, runtime, areas, text
 * @invariants active уменьшается ровно один раз; в теме идёт один ход; ответ всегда доходит до темы;
 *             очередь добирает следующую задачу только по свободной теме.
 */
const { runViaApi, apiStops } = require('./dsh/transport-api');
const { runAgent } = require('./dsh/transport-headless');
const { sessionTitle } = require('./features/sessions');
const questions = require('./features/questions');
const { topicName } = require('./lib/areas');
const { freeName, isServiceTopic, SERVICE_TOPIC_HINT } = require('./lib/topics');
const { chunks, mdToHtml, human } = require('./lib/text');
const { send, tg, keyboard } = require('./lib/telegram');
const { state, save } = require('./store');
const bindingModel = require('./features/bindings');
const watchers = require('./features/watchers');
const queue = require('./features/queue');
const metrics = require('./features/metrics');
const runtime = require('./runtime');
const { MAX_PARALLEL, TOPIC_ALIASES, TRANSPORT, WORKDIR } = require('./config');
const { setTaskReaction } = require('./features/telegram-tools');


// Тестовый шов: подмена транспорта без сети. В бою не задаётся.
let turnRunner = null;
function setTurnRunner(fn) { turnRunner = typeof fn === 'function' ? fn : null; }

/**
 * Вход для сообщения из Telegram: свободная тема и свободный слот — выполняем сразу,
 * иначе ставим в очередь и говорим позицию. Один ход на тему — всегда.
 */
async function schedule(chatId, threadId, text, msg) {
  // Служебная тема («Входящие», любой поток из TOPIC_ALIASES) — не тема сессии:
  // задача в ней не заводит сессию и не привязывает её (P2, 12.12). Сюда же
  // приходят /mail, /calendar и прочие команды, которые запускают ход.
  // Повторно — в `execute`: очередь не должна обходить страж.
  if (isServiceTopic(bindingModel.get(chatId, threadId), chatId, threadId, TOPIC_ALIASES)) {
    return send(chatId, threadId, SERVICE_TOPIC_HINT, true);
  }
  const key = queue.keyOf(chatId, threadId);
  const msgId = msg && msg.message_id ? Number(msg.message_id) : 0;
  if (queue.busy(key)) {
    const entry = queue.enqueue({ chatId, threadId, text, msgId });
    metrics.queueEnqueued();
    void setTaskReaction(chatId, msgId, 'queued');
    return send(chatId, threadId, queue.enqueuedText(queue.positionOf(entry), { topicBusy: true }), true);
  }
  if (runtime.counters.active >= MAX_PARALLEL) {
    const entry = queue.enqueue({ chatId, threadId, text, msgId });
    metrics.queueEnqueued();
    void setTaskReaction(chatId, msgId, 'queued');
    return send(chatId, threadId, queue.enqueuedText(queue.positionOf(entry)), true);
  }
  return execute(chatId, threadId, text, { msgId });
}

/**
 * Выполнить ход. Занятость темы отмечается синхронно, до первого await:
 * иначе два сообщения одной темы успели бы стартовать вместе.
 */
async function execute(chatId, threadId, text, { fromQueue = false, msgId = 0 } = {}) {
  const key = queue.keyOf(chatId, threadId);
  // Последний рубеж: служебная тема не заводит сессию ни из очереди, ни из
  // восстановленных входов (main.js зовёт execute напрямую).
  if (isServiceTopic(bindingModel.get(chatId, threadId), chatId, threadId, TOPIC_ALIASES)) {
    return send(chatId, threadId, SERVICE_TOPIC_HINT, true);
  }
  // 👀 — «взято»: автор видит, что сообщение не потеряно (реакция не ошибка).
  void setTaskReaction(chatId, msgId, 'started');
  const started = Date.now();
  runtime.counters.active += 1;
  queue.beginTurn(key, { chatId, threadId, text });
  metrics.turnStarted();
  if (fromQueue) metrics.queueStarted();
  // Отметка «в работе»: если бот перезапустится, он скажет об этом в тему,
  // а не потеряет сообщение молча.
  state.inflight = state.inflight || {};
  state.inflight[key] = String(text).slice(0, 200);
  save();

  try {
    if (fromQueue) await send(chatId, threadId, queue.startedText(text));
    const placeholder = await tg('sendMessage', { chat_id: chatId, message_thread_id: threadId || undefined, text: '⏳ Думаю…' });
    const placeholderId = placeholder.ok ? placeholder.result.message_id : null;

    const known = bindingModel.get(chatId, threadId);
    let lastEdit = 0, shown = '';
    const onProgress = (streamed) => {
      if (!placeholderId) return;
      const now = Date.now();
      if (now - lastEdit < 3000) return;   // не чаще раза в 3 с: лимиты Telegram
      const body = (streamed.trim() + '\n\n✍️ пишу…').slice(0, 4000);
      if (!body || body === shown) return;
      shown = body; lastEdit = now;
      tg('editMessageText', { chat_id: chatId, message_id: placeholderId, text: body, disable_web_page_preview: true });
    };

    // Внимание: параметр `asked` — это массив вопросов из события; модуль
    // вопросов остаётся в переменной `questions` (иначе затенение и падение).
    const onQuestion = async ({ callId, questions: asked }, sid) => {
      // Запасной путь: карточку вопроса обычно показывает плагин
      // @stratum/question-telegram (он работает и в вебе, и в боте одинаково).
      // Если плагина нет, событие из потока всё ещё показывается здесь — с одной
      // оговоркой: ждём немного, чтобы не продублировать вопрос из плагина.
      if (questions.hasSessionQuestion(sid)) {
        console.log('question: уже показан плагином, событие потока пропускаю', String(sid).slice(0, 16));
        return;
      }
      await new Promise((r) => setTimeout(r, 1200));
      if (questions.hasSessionQuestion(sid)) {
        console.log('question: плагин успел раньше, событие потока пропускаю', String(sid).slice(0, 16));
        return;
      }
      state.pendingQuestion = state.pendingQuestion || {};
      state.pendingQuestion[key] = { sessionId: sid, callId, questions: asked };
      save();
      const q = asked[0] || {};
      const lines = [];
      if (q.header) lines.push('❓ ' + q.header);
      if (q.question) lines.push(q.question);
      if (asked.length > 1) lines.push('(вопросов: ' + asked.length + ' — отвечу по первому, остальные пропущу)');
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
    if (turnRunner) {
      res = await turnRunner({ text, key, chatId, threadId, sessionId: (known && known.sessionId) || null });
    } else if (TRANSPORT === 'headless') {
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
        // Чужую сессию не подменяем: раньше здесь стоял runAgent(text, null), и тема
        // молча перепривязывалась к новому чату — контекст терялся (долг 05.12).
        // Пробуем ту же сессию; если headless её не примет (создана профилем web),
        // честно говорим об этом и НЕ создаём новый чат.
        const existing = (known && known.sessionId) || null;
        res = await runAgent(text, existing, key, onProgress);
        if (existing && res.error && /runs under agent|preset/i.test(res.error)) {
          res = {
            sid: null,
            text: '',
            error: 'API недоступен, а сессия этой темы создана другим профилем. ' +
              'Новый чат создавать не буду — иначе потеряется контекст темы. Повторите, когда API вернётся.',
          };
        } else {
          res.error = res.error || 'API недоступен — ответ из отдельной сессии';
        }
      }
    }
    res = res || {};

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
    // Переименование темы по названию сессии — только по разрешению владельца:
    // TOPIC_AUTORENAME=1. По умолчанию имя темы задаёт человек, бот его не трогает
    // (инцидент 12.12: служебная тема «Входящие» стала «workspace · Greeting»).
    const autoRename = String(process.env.TOPIC_AUTORENAME || '0') === '1';
    if (threadId && autoRename && !isServiceTopic(rec, chatId, threadId, TOPIC_ALIASES)) {
      const raw = (title || text.split('\n')[0]).trim().replace(/\s+/g, ' ').slice(0, 100);
      const wanted = raw.length > 3 ? topicName(rec.area || WORKDIR, raw) : rec.topicName;
      const name = wanted ? freeName(bindingModel.list(), Number(chatId), wanted, key) : wanted;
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
    // «Ещё что-нибудь?» + кнопка «Открыть в вебе» на ту же сессию (паритет ссылок).
    await tg('sendMessage', { chat_id: chatId, message_thread_id: threadId || undefined, text: 'Ещё что-нибудь?', reply_markup: keyboard(chatId, res.sid || (known && known.sessionId)) });
    void setTaskReaction(chatId, msgId, res.error ? 'failed' : 'done');
  } catch (e) {
    metrics.turnFailed();
    console.error('execute:', e.message);
    void setTaskReaction(chatId, msgId, 'failed');
  } finally {
    // Ход закончился в любом случае: тема свободна, слот освобождён, очередь двигается.
    if (state.inflight && state.inflight[key]) { delete state.inflight[key]; save(); }
    if (state.pendingQuestion && state.pendingQuestion[key]) { delete state.pendingQuestion[key]; save(); }
    queue.endTurn(key);
    runtime.counters.active -= 1;
    drain();
  }
}

/**
 * Добрать очередь до лимита: следующая задача только из свободной темы.
 * Возвращает запущенные обещания (нужно тестам; в бою результат не важен).
 */
function drain() {
  const started = [];
  while (runtime.counters.active < MAX_PARALLEL) {
    const next = queue.takeNext();
    if (!next) break;
    started.push(execute(next.chatId, next.threadId, next.text, { fromQueue: true, msgId: next.msgId }));
  }
  return started;
}

/**
 * /stop: отменить текущий ход темы и снять её задачи из очереди.
 * Сначала чистим очередь, потом отменяем ход — иначе освободившийся слот
 * успел бы поднять отменённую задачу.
 */
async function stopTurn(chatId, threadId) {
  const key = queue.keyOf(chatId, threadId);
  const dropped = queue.dropTopic(chatId, threadId).length;
  if (dropped) metrics.queueDropped(dropped);
  const apiStop = apiStops.get(key);
  const child = runtime.running.get(key);
  const starting = queue.busy(key) && !apiStop && !child;
  let stopped = false;
  if (apiStop) {
    stopped = true;
    try { await apiStop(); } catch (e) { console.error('stop api:', e.message); }
  } else if (child) {
    stopped = true;
    try { child.kill('SIGTERM'); } catch (e) { console.error('stop child:', e.message); }
  }
  if (stopped) metrics.queueStopped();
  return { stopped, dropped, starting, text: queue.stoppedText({ stopped, dropped, starting }) };
}

module.exports = { schedule, execute, drain, stopTurn, setTurnRunner };
