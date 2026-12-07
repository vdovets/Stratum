/**
 * @file src/features/inbox.js
 * @role Команда /inbox: ссылка из чата → заметка research inbox (текст/субтитры,
 *   экстрактивная выжимка, честный отказ) или понятный отказ.
 * @exports handleInbox, inboxHelp
 * @uses lib/research
 * @invariants Ничего не читает из приватных адресов и share-ссылок Perplexity;
 *   summary_source всегда stratum, verified всегда false.
 */
'use strict';
const research = require('../lib/research');

const HELP = 'Формат: /inbox <ссылка>\nПубличная статья или YouTube с субтитрами. '
  + 'Share-ссылки Perplexity и внутренние адреса не читаются.';

function inboxHelp() {
  return HELP;
}

/**
 * Обработать команду. Возвращает {ok, text} — отправку делает commands.js.
 * Сеть и каталог передаются параметрами, чтобы тесты не ходили в интернет.
 */
async function handleInbox({ arg, fetchImpl = globalThis.fetch, dir, now } = {}) {
  const raw = String(arg == null ? '' : arg).trim();
  if (!raw) return { ok: false, text: '❌ Нужна ссылка. ' + HELP };
  const res = await research.processInbox({ arg: raw, fetchImpl, dir: dir || research.defaultDir(), now });
  return { ok: res.ok, text: res.text, note: res.note, file: res.file };
}

module.exports = { handleInbox, inboxHelp };
