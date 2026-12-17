/**
 * @file src/features/archive-sync.js
 * @role Автоматика «архив сессии ↔ тема бота»: порог гистерезиса, переключатель, тексты, проверка закрытой темы.
 * @exports ARCHIVE_GRACE_MS, enabled, setEnabled, statusText, isClosedRecord,
 *          CLOSED_TOPIC_TEXT, ARCHIVED_CLOSED_TEXT, REOPENED_TEXT, topicFailedText
 * @uses store
 * @invariants По умолчанию выключено (правило «сначала картина»); переключатель живёт в state.archiveSync;
 *             модуль ничего не решает про сеть и не трогает bindings.
 */
'use strict';
const { state, save } = require('../store');

// Гистерезис: сессия считается вернувшейся, если её видели вне архива не меньше
// периода сверки. Владелец иногда снимает архив, чтобы посмотреть пару сообщений,
// и сразу возвращает — мгновенное переоткрытие давало бы мигание темы и лишние строки.
const ARCHIVE_GRACE_MS = 5 * 60 * 1000;

const CLOSED_TOPIC_TEXT = 'Эта тема закрыта: сессия в архиве. Вернуть — `/open` или снимите архив в вебе.';
const ARCHIVED_CLOSED_TEXT = 'Сессия в архиве — тема закрыта. Вернуть: `/open` или снимите архив в вебе.';
const REOPENED_TEXT = 'Сессия вернулась из архива — тема открыта заново.';
const DELETED_TOPIC_TEXT = 'Сессия в архиве — тема удалена (вернуть из архива: создастся новая тема).';
const RECREATED_TOPIC_TEXT = 'Сессия вернулась из архива — тема создана заново.';

/** Режим архива: close (по умолчанию) или delete (удалять тему после 5 минут в архиве). */
function mode() {
  return state.archiveMode === 'delete' ? 'delete' : 'close';
}

/** С какого момента включён режим delete: старые архивные темы автоматически не удаляем. */
function deleteSince() {
  return Number(state.archiveDeleteSince) || 0;
}

function setMode(next) {
  const m = String(next || '').trim().toLowerCase();
  if (m !== 'close' && m !== 'delete') return null;
  if (m === 'delete' && state.archiveMode !== 'delete') state.archiveDeleteSince = Date.now();
  state.archiveMode = m;
  save();
  return m;
}

/** Включена ли автоматика. По умолчанию — нет: поведение меняется, решает владелец. */
function enabled() {
  return state.archiveSync === true;
}

function setEnabled(on) {
  state.archiveSync = Boolean(on);
  save();
  return state.archiveSync;
}

/** Тема закрыта автоматикой (в привязке стоит topicClosed). */
function isClosedRecord(rec) {
  return Boolean(rec && rec.topicClosed === true);
}

function statusText() {
  const on = enabled();
  return [
    '🗄 Архив сессии ↔ тема',
    on ? '🟢 вкл' : '⚪ выкл',
    on
      ? 'Сессия ушла в архив — тема закрывается (одна строка в тему). Вернулась и продержалась\nвне архива 5 минут — открывается заново. General и служебные темы не трогаю.'
      : 'Автоматика выключена: тема остаётся открытой, привязка просто помечается stale.\nСессии не архивируются и темы не удаляются — только закрываются.',
    `Режим: ${mode() === 'delete' ? 'delete — тема удаляется через 5 минут в архиве (новая тема при возврате)' : 'close — тема закрывается и открывается'}`,
    'Включить: /archive_sync on · выключить: /archive_sync off · режим: /archive_sync mode=close|delete',
  ].join('\n');
}

function which(threadId) {
  return threadId ? '#' + threadId : 'General';
}

/** Одно уведомление в General, когда Telegram не дал закрыть/открыть тему. */
function topicFailedText(verb, threadId, detail) {
  const tail = detail ? ` (${detail})` : '';
  return `⚠️ Не смог ${verb} тему ${which(threadId)}: у бота нет прав «Управление темами» или тема уже не та${tail}. Привязка осталась как была.`;
}

module.exports = {
  ARCHIVE_GRACE_MS,
  CLOSED_TOPIC_TEXT, ARCHIVED_CLOSED_TEXT, REOPENED_TEXT, DELETED_TOPIC_TEXT, RECREATED_TOPIC_TEXT,
  enabled, setEnabled, mode, setMode, deleteSince, isClosedRecord, statusText, topicFailedText,
};
