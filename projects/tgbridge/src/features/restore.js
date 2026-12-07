/**
 * @file src/features/restore.js
 * @role После рестарта моста: найти сессии, которые ждут человека (подтверждение или
 *       ответ на вопрос), и сказать об этом в их темы — карточки жили в памяти и сброшены.
 * @exports restorePendingInputs, restoreText
 * @uses —
 * @invariants Только читает состояние и пишет строку в тему; ничего не меняет
 *             в сессии и не отвечает за человека. Ошибка одной темы не мешает остальным.
 */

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
    waiting += 1;
    const text = restoreText(kinds);
    for (const b of rows.filter((r) => r.sessionId === sessionId)) {
      try {
        await send(b.chatId, Number(b.threadId) || 0, text, true);
        told += 1;
      } catch (e) { log.error('restore: тема', `${b.chatId}:${b.threadId}`, e.message); }
    }
  }
  return { checked: sessions.length, told, waiting };
}

module.exports = { restorePendingInputs, restoreText };
