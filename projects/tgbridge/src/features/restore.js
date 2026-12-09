/**
 * @file src/features/restore.js
 * @role После рестарта моста: найти сессии, которые ждут человека (подтверждение или
 *       ответ на вопрос), и сказать об этом в их темы — карточки жили в памяти и сброшены.
 * @exports restorePendingInputs, restoreText
 * @uses lib/telegram, store, bindings
 * @invariants Сессию не меняет и за человека не отвечает; пишет строку в тему и
 *             помнит в state.restore, что уже сказал (не чаще раза в 30 минут).
 *             Ошибка одной темы не мешает остальным.
 */

/** Не повторять одну и ту же строку чаще, чем раз в 30 минут. */
const RESTORE_REPEAT_MS = 30 * 60 * 1000;

/** Сколько последних сообщений журнала смотреть при сверке исхода. */
const JOURNAL_WINDOW = 200;

/**
 * Что журнал говорит об исходе ждущего ввода — по паре событий.
 * `session/state.pendingInput` — живое состояние, но на гонке «ответили в вебе
 * сразу после старта» оно может отстать; журнал — уже свершившийся факт.
 * @param {Array<object>} events записи журнала (любой порядок)
 * @returns {{approvalDecided:boolean, questionAnswered:boolean}}
 */
function journalOutcome(events) {
  const list = (events || []).filter((ev) => ev && Number.isFinite(Number(ev.seq)))
    .sort((a, b) => Number(a.seq) - Number(b.seq));
  const lastAsk = [...list].reverse().find((ev) => ev.type === 'approval/asked' && ev.data && ev.data.id);
  const approvalDecided = !!lastAsk && list.some((ev) => ev.type === 'approval/decided'
    && ev.data && ev.data.id === lastAsk.data.id && Number(ev.seq) > Number(lastAsk.seq));
  const lastQuestion = [...list].reverse().find((ev) => ev.type === 'tool/call'
    && ev.data && ev.data.name === 'ask_user_question' && ev.data.callId);
  const questionAnswered = !!lastQuestion && list.some((ev) => ev.type === 'tool/result'
    && ev.data && ev.data.toolCallId === lastQuestion.data.callId
    && Number(ev.seq) > Number(lastQuestion.seq));
  return { approvalDecided, questionAnswered };
}

/** Прочитать журнал сессии и свернуть исход; без клиента/сбоя — пустой итог. */
async function readJournalOutcome(api, sessionId, log) {
  if (!api || typeof api.call !== 'function' || typeof api.address !== 'function') return {};
  try {
    const page = await api.call('session/page', {
      request: { address: api.address(sessionId), maxMessages: JOURNAL_WINDOW },
    });
    const events = ((page && page.records) || []).map((record) => record && record.event).filter(Boolean);
    return journalOutcome(events);
  } catch (e) {
    log.error('restore: журнал', String(sessionId).slice(0, 16), e.message);
    return {};
  }
}

/** Что именно ждёт человек — по списку `pendingInput` из `session/state`. */
function restoreText(kinds) {
  const list = Array.isArray(kinds) ? kinds : [];
  const approval = list.includes('approval');
  const question = list.includes('question');
  const what = approval && question
    ? 'подтверждения и ответа на вопрос'
    : approval ? 'подтверждения' : question ? 'ответа на вопрос' : 'ответа';
  return [
    `⏳ Ход в этой сессии ждёт ${what}.`,
    'Карточка жила в памяти моста и сброшена его рестартом — сама не вернётся.',
    'Откройте сессию в вебе (кнопка «🔗 Открыть в вебе» ниже) или ответьте здесь новой репликой.',
  ].join('\n');
}

/**
 * Пройти по активным привязкам и сказать в темы о ждущих ходах.
 * @param {{api:object, list?:Function, send:Function, log?:object}} deps
 * @returns {Promise<{checked:number, told:number, waiting:number}>}
 */
async function restorePendingInputs({ api, list, send, log = console } = {}) {
  const telegram = require('../lib/telegram');
  // Инжектированный send (тесты) получает разметку 4-м аргументом, как telegram.sendWith.
  const sendWith = send || telegram.sendWith;
  const keyboard = telegram.keyboard;
  // state в этом модуле занят снимком с хоста — хранилище моста берём отдельным именем.
  const store = require('../store');
  const bridgeState = store.state;
  bridgeState.restore = bridgeState.restore || {};
  const rows = (typeof list === 'function' ? list() : require('./bindings').list())
    .filter((b) => b && b.status === 'active' && b.sessionId && b.chatId);
  const sessions = [...new Set(rows.map((b) => b.sessionId))];
  let told = 0;
  let waiting = 0;
  for (const sessionId of sessions) {
    let state;
    try { state = await api.state(sessionId); }
    catch (e) { log.error('restore: состояние', String(sessionId).slice(0, 16), e.message); continue; }
    const kinds = state && Array.isArray(state.pendingInput) ? state.pendingInput : [];
    if (!kinds.length) continue;
    // Сверка с журналом (долг этапа 5): ответ могли дать в вебе между стартом
    // моста и этой строкой — `pendingInput` тогда устарел, и «ждёт» было бы ложью.
    const outcome = await readJournalOutcome(api, sessionId, log);
    const left = kinds.filter((kind) => !(kind === 'approval' && outcome.approvalDecided)
      && !(kind === 'question' && outcome.questionAnswered));
    if (!left.length) {
      log.log('restore: решение уже принято в вебе', String(sessionId).slice(0, 16));
      continue;
    }
    waiting += 1;
    // N рестартов подряд не должны повторять одну и ту же строку: помним, что сказали.
    const signature = left.slice().sort().join(',');
    const said = bridgeState.restore[sessionId];
    if (said && said.kinds === signature && Date.now() - said.at < RESTORE_REPEAT_MS) continue;
    const text = restoreText(left);
    let saidForSession = false;
    for (const b of rows.filter((r) => r.sessionId === sessionId)) {
      try {
        // Кнопку «🔗 Открыть в вебе» строим сами: в ней нужен sessionId,
        // а обычный send() клавиатуру без ссылки на сессию.
        await sendWith(b.chatId, Number(b.threadId) || 0, text, keyboard(b.chatId, sessionId));
        told += 1;
        saidForSession = true;
      } catch (e) { log.error('restore: тема', `${b.chatId}:${b.threadId}`, e.message); }
    }
    if (saidForSession) bridgeState.restore[sessionId] = { kinds: signature, at: Date.now() };
  }
  if (told) {
    const keys = Object.keys(bridgeState.restore);
    if (keys.length > 200) for (const key of keys.slice(0, keys.length - 200)) delete bridgeState.restore[key];
    store.save();
  }
  return { checked: sessions.length, told, waiting };
}

module.exports = { restorePendingInputs, restoreText, journalOutcome };
