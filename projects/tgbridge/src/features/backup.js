/**
 * @file src/features/backup.js
 * @role Ежедневный отчёт о бэкапах в выделенную тему Telegram («Бекап») и привязка этой темы.
 * @exports createBackupReporter, bindBackupTopic, clearBackupTopic, backupTarget, sendBackupReport,
 *          startBackupReports, mskParts, REPORT_HOUR_MSK
 * @uses store, telegram, ops, bindings
 * @invariants Отчёт уходит не раньше 06:00 МСК и не чаще одного раза в сутки; без привязанной темы — тишина.
 */
'use strict';
const { state, save } = require('../store');
const { parseKey } = require('./bindings');

// Бэкап на сервере идёт в 03:30 CET (05:30 МСК) и занимает ~15 минут.
// Отчёт — после него, по московскому времени, независимо от TZ контейнера.
const REPORT_HOUR_MSK = 6;
const CHECK_INTERVAL_MS = 10 * 60 * 1000;

function mskParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date)
    .filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}

/** Создать репортёр с инжектируемыми зависимостями (тесты без сети). */
function createBackupReporter(options = {}) {
  const getOpsRun = options.opsRun || ((action) => require('./ops').opsRun(action));
  const sendImpl = options.send || ((chatId, threadId, text, kb) => require('../lib/telegram').send(chatId, threadId, text, kb));
  const now = options.now || (() => new Date());
  const log = options.log || console;

  function backupTarget() {
    if (!state.backupTopic) return null;
    const { chatId, threadId } = parseKey(state.backupTopic);
    return chatId ? { chatId, threadId, key: state.backupTopic } : null;
  }

  function bindBackupTopic(chatId, threadId) {
    const key = `${chatId}:${Number(threadId) || 0}`;
    state.backupTopic = key;
    state.backupReportDate = '';
    save();
    return key;
  }

  function clearBackupTopic() {
    delete state.backupTopic;
    delete state.backupReportDate;
    save();
  }

  /** Пора ли отчитываться: после REPORT_HOUR_MSK и ещё не отчитывались сегодня. */
  function shouldReport(at = now()) {
    const p = mskParts(at);
    if (p.hour < REPORT_HOUR_MSK) return false;
    return state.backupReportDate !== p.date;
  }

  async function sendBackupReport({ force = false, at = now() } = {}) {
    const target = backupTarget();
    if (!target) return { ok: false, error: 'no-target' };
    if (!force && !shouldReport(at)) return { ok: false, error: 'not-due' };
    const text = await getOpsRun('backup_status');
    const day = mskParts(at).date;
    const result = await sendImpl(target.chatId, target.threadId,
      `🗄 Бэкапы за ${day}\n\n${text}`, false);
    if (!result || result.ok !== false) {
      state.backupReportDate = day;
      save();
    } else {
      log.error('backup report: доставка не удалась', result.error || result.description || '');
    }
    return result;
  }

  function startBackupReports(intervalMs = CHECK_INTERVAL_MS) {
    const timer = setInterval(() => {
      if (!shouldReport()) return;
      sendBackupReport().catch((e) => log.error('backup report:', e.message));
    }, intervalMs);
    if (timer.unref) timer.unref();
    return timer;
  }

  return { backupTarget, bindBackupTopic, clearBackupTopic, shouldReport, sendBackupReport, startBackupReports };
}

const reporter = createBackupReporter();

module.exports = {
  ...reporter,
  createBackupReporter,
  mskParts,
  REPORT_HOUR_MSK,
};
