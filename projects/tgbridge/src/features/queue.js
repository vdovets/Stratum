/**
 * @file src/features/queue.js
 * @role Модель очереди бота и занятости тем: позиции, разбор очереди, снятие, тексты статуса.
 * @exports keyOf, busy, beginTurn, endTurn, turnOf, enqueue, positionOf, dropTopic, takeNext,
 *          queuedCount, activeCount, enqueuedText, startedText, stoppedText, statusText, preview
 * @uses runtime, config, lib/text
 * @invariants В теме одновременно идёт не больше одного хода; очередь не теряет и не дублирует
 *             задачи; статус строится из модели, а состояние агента DSH приходит снаружи.
 */
const runtime = require('../runtime');
const { MAX_PARALLEL } = require('../config');
const { human } = require('../lib/text');


/** Ключ темы: чат и ветка; General — threadId 0. */
function keyOf(chatId, threadId) {
  return `${chatId}:${Number(threadId) || 0}`;
}

/** Идёт ли в теме ход прямо сейчас (любой транспорт). */
function busy(key) {
  return runtime.turns.has(key);
}

/** Начать ход в теме: с этого момента новые сообщения этой темы встают в очередь. */
function beginTurn(key, { chatId, threadId, text } = {}) {
  runtime.turns.set(key, {
    chatId: Number(chatId), threadId: Number(threadId) || 0, text: String(text || ''), at: Date.now(),
  });
}

/** Ход в теме закончился (успешно, ошибкой или отменой). */
function endTurn(key) {
  runtime.turns.delete(key);
}

/** Ход в теме или null. */
function turnOf(key) {
  return runtime.turns.get(key) || null;
}

/** Поставить задачу в очередь; возвращает запись, у которой есть позиция. */
function enqueue({ chatId, threadId, text, msgId = 0 }) {
  const entry = {
    chatId: Number(chatId), threadId: Number(threadId) || 0, text: String(text || ''), at: Date.now(),
    // id сообщения-задачи: на нём бот ставит реакции-статусы (👀/✅/❌)
    msgId: Number(msgId) || 0,
  };
  runtime.queue.push(entry);
  return entry;
}

/** Позиция в очереди, начиная с 1 (0 — задачи уже нет). */
function positionOf(entry) {
  return runtime.queue.indexOf(entry) + 1;
}

/** Убрать из очереди все задачи темы; возвращает снятые записи. */
function dropTopic(chatId, threadId) {
  const key = keyOf(chatId, threadId);
  const dropped = runtime.queue.filter((e) => keyOf(e.chatId, e.threadId) === key);
  const kept = runtime.queue.filter((e) => keyOf(e.chatId, e.threadId) !== key);
  runtime.queue.length = 0;
  runtime.queue.push(...kept);
  return dropped;
}

/**
 * Взять следующую задачу, чья тема свободна: порядок очереди сохраняется,
 * но занятая тема не блокирует остальные. Возвращает запись или null.
 */
function takeNext() {
  for (let i = 0; i < runtime.queue.length; i++) {
    const entry = runtime.queue[i];
    if (busy(keyOf(entry.chatId, entry.threadId))) continue;
    runtime.queue.splice(i, 1);
    return entry;
  }
  return null;
}

function queuedCount() { return runtime.queue.length; }
function activeCount() { return runtime.counters.active; }

/** Короткая выжимка задачи для статуса. */
function preview(text, limit = 80) {
  const one = String(text || '').replace(/\s+/g, ' ').trim();
  if (one.length <= limit) return one;
  return one.slice(0, Math.max(1, limit - 1)) + '…';
}

/** Ответ на постановку в очередь: позиция и почему ждём. */
function enqueuedText(position, { topicBusy = false } = {}) {
  const head = `🕒 В очереди: ${position}`;
  if (topicBusy) return `${head}\nАгент занят текущим ходом этой темы — возьму задачу сразу после него.`;
  return `${head}\nАгент занят: выполняется ${runtime.counters.active} из ${MAX_PARALLEL}. Начну, как освободится слот.`;
}

/** Задача вышла из очереди и пошла в работу. */
function startedText(text) {
  return `▶️ Начинаю: «${preview(text, 60)}»`;
}

/** Ответ на /stop: что отменили и что сняли из очереди. */
function stoppedText({ stopped = false, dropped = 0, starting = false } = {}) {
  if (stopped) {
    return dropped
      ? `⏹ Отменил текущий ход и убрал из очереди: ${dropped}.`
      : '⏹ Отменил текущий ход.';
  }
  if (starting) {
    return dropped
      ? `⏹ Ход ещё запускается — повторите /stop через пару секунд. Из очереди убрал: ${dropped}.`
      : '⏹ Ход ещё запускается — повторите /stop через пару секунд.';
  }
  if (dropped) return `⏹ Сейчас ничего не выполняется, но убрал из очереди: ${dropped}.`;
  return 'Сейчас ничего не выполняется.';
}

/**
 * Экран /queue: занятость этой темы, очередь агента DSH (если известно) и очередь бота.
 * @param {{chatId:number, threadId:number, agent:object|null, agentError:string, hasSession:boolean}} ctx
 */
function statusText({ chatId, threadId, agent = null, agentError = '', hasSession = false } = {}) {
  const key = keyOf(chatId, threadId);
  const turn = turnOf(key);
  const lines = [];

  if (turn) lines.push(`🧵 Эта тема: ▶️ агент занят (${human(Date.now() - turn.at)}) — «${preview(turn.text, 60)}»`);
  else if (agent && agent.running) lines.push('🧵 Эта тема: ▶️ агент занят — ход идёт из веба');
  else lines.push('🧵 Эта тема: свободна — можно писать задачу');

  if (agent) {
    const items = Array.isArray(agent.queue) ? agent.queue : [];
    lines.push(`🧠 Очередь агента DSH: ${items.length}${agent.running ? ' · агент работает' : ' · агент свободен'}`);
    for (const item of items.slice(0, 5)) {
      const text = ((item && item.content) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join(' ');
      lines.push(`   • ${preview(text, 70)}${item && item.placement ? ` (${item.placement})` : ''}`);
    }
    if (items.length > 5) lines.push(`   … и ещё ${items.length - 5}`);
    const pending = Array.isArray(agent.pendingInput) ? agent.pendingInput : [];
    if (pending.length) lines.push('⏳ ждёт ответа: ' + pending.join(', '));
  } else if (hasSession) {
    lines.push('🧠 Очередь агента DSH: недоступна' + (agentError ? ` (${preview(agentError, 80)})` : ''));
  } else {
    lines.push('🧠 Очередь агента DSH: в этой теме ещё нет сессии');
  }

  lines.push('');
  lines.push(`🕒 Очередь бота: ${runtime.queue.length} · выполняется: ${runtime.counters.active} из ${MAX_PARALLEL}`);
  if (runtime.queue.length) {
    const shown = runtime.queue.slice(0, 10);
    shown.forEach((entry, i) => {
      const where = entry.threadId ? '#' + entry.threadId : 'General';
      lines.push(`${i + 1}. ${where} — «${preview(entry.text, 60)}» — ждёт ${human(Date.now() - entry.at)}`);
    });
    if (runtime.queue.length > shown.length) lines.push(`… и ещё ${runtime.queue.length - shown.length}`);
  }
  lines.push('', 'Отменить текущий ход в этой теме — /stop.');
  return lines.join('\n');
}

module.exports = {
  keyOf, busy, beginTurn, endTurn, turnOf, enqueue, positionOf, dropTopic, takeNext,
  queuedCount, activeCount, enqueuedText, startedText, stoppedText, statusText, preview,
};
