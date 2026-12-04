/**
 * @file src/lib/deeplink.js
 * @role Ссылки в веб-интерфейс DSH: сессия и рабочая область (параметры ?session= / ?workspace=).
 * @exports sessionUrl, workspaceUrl, sessionsKeyboard
 * @uses config
 * @invariants Только сборка URL и клавиатуры; сеть не трогает, секретов не читает.
 */
const { MINIAPP } = require('../config');

/** База веб-интерфейса без хвостового слеша. */
function webBase() {
  return String(MINIAPP || 'https://agents.offlinenet.io/').replace(/\/+$/, '');
}

/** Ссылка на сессию: плагин dsh-deeplink открывает её в текущем вебе. */
function sessionUrl(sessionId) {
  return `${webBase()}/?session=${encodeURIComponent(String(sessionId || ''))}`;
}

/** Ссылка на рабочую область (новый или переиспользуемый пустой разговор). */
function workspaceUrl(workspaceId) {
  return `${webBase()}/?workspace=${encodeURIComponent(String(workspaceId || ''))}`;
}

/**
 * Кнопки «открыть в вебе» для списка сессий.
 * Номера совпадают с нумерацией строк в тексте /sessions.
 * @param {Array<{id:string}>} list
 * @param {{limit?:number, perRow?:number}} [options]
 * @returns {{inline_keyboard: Array<Array<{text:string,url:string}>>}|undefined}
 */
function sessionsKeyboard(list, options = {}) {
  const limit = Number(options.limit) || 12;
  const perRow = Number(options.perRow) || 6;
  const buttons = (Array.isArray(list) ? list : [])
    .slice(0, limit)
    .filter((s) => s && s.id)
    .map((s, i) => ({ text: `🔗 ${i + 1}`, url: sessionUrl(s.id) }));
  if (!buttons.length) return undefined;
  const rows = [];
  for (let i = 0; i < buttons.length; i += perRow) rows.push(buttons.slice(i, i + perRow));
  return { inline_keyboard: rows };
}

module.exports = { sessionUrl, workspaceUrl, sessionsKeyboard };
