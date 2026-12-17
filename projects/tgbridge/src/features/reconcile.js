/**
 * @file src/features/reconcile.js
 * @role Сверка bindings с реальностью: session/list и архив; статусы, заголовки тем, архив сессии ↔ тема, watcher'ы
 * @exports createReconciler, reconcileOnce, startReconcileLoop, markStaleAndNotify, summarize
 * @uses bindings, watchers, client, sessions, telegram, areas, archive-sync, topics
 * @invariants Запуск: при старте, после /open, по таймеру 5 минут; stale-запись уведомляет один раз;
 *             переименование темы только при изменении названия; тема закрывается один раз,
 *             открывается только после гистерезиса ARCHIVE_GRACE_MS.
 */
'use strict';
const bindings = require('./bindings');
const { parseKey } = require('./bindings');
const { isServiceTopic } = require('../lib/topics');
const archiveSync = require('./archive-sync');
const { TOPIC_ALIASES } = require('../config');

const RECONCILE_INTERVAL_MS = 5 * 60 * 1000;
// Живость темы проверяется тем же editForumTopic, но не на каждой сверке:
// имена сверяем раз в 5 минут, а саму живость — раз в 30 (реже 429 и меньше шума).
const TOPIC_LIVENESS_MS = 30 * 60 * 1000;
const NET_WARN_MS = 30 * 60 * 1000;
// Telegram считает операции с темами как сообщения: закрыть 26 тем одним залпом — это 429
// и «retry after 41 с» (наблюдение 06.12). Поэтому: пауза между операциями, не больше
// TOPIC_BATCH_LIMIT тем за сверку, и повтор по 429 только если ждать недолго.
const TOPIC_PACE_MS = 1200;
const TOPIC_BATCH_LIMIT = 6;
const TOPIC_429_MAX_WAIT_MS = 10000;

/** Сводка для лога и /bindings. */
function summarize(items) {
  return {
    checked: items.checked || 0,
    active: items.active || 0,
    stale: items.stale || 0,
    revived: items.revived || 0,
    renamed: items.renamed || 0,
    orphan: items.orphan || 0,
    dropped: items.dropped || 0,
    closed: items.closed || 0,
    reopened: items.reopened || 0,
    waiting: items.waiting || 0,
    deferred: items.deferred || 0,
  };
}

/** Строка сводки для /reconcile и кнопки «🔄 Сверить» — одна и та же. */
function summaryText(items = {}) {
  const n = (v) => Number(v) || 0;
  return [
    `🔄 Сверка: проверено ${n(items.checked)}`,
    `активных ${n(items.active)}`,
    `stale ${n(items.stale)}`,
    `переименовано ${n(items.renamed)}`,
    `тем удалено ${n(items.dropped)}`,
    `закрыто ${n(items.closed)}`,
    `открыто ${n(items.reopened)}`,
    `отложено ${n(items.deferred)}`,
  ].join(', ');
}

/** «retry after N» из ответа Telegram 429 (в мс). */
function retryAfterMs(result) {
  const text = String((result && (result.description || result.error)) || '');
  const m = text.match(/retry after (\d+)/i);
  const fromText = m ? Number(m[1]) : 0;
  const fromField = result && result.parameters && Number(result.parameters.retry_after);
  return Math.max(fromText, fromField || 0) * 1000;
}

/** Ответ Telegram «слишком часто» (429). */
function isRateLimit(result) {
  return Boolean(result && result.ok === false
    && /Too Many Requests|429|retry after/i.test(String(result.description || result.error || '')));
}

/** Похоже ли на сетевой сбой, а не на ответ Telegram (нет кода и описания). */
function isNetworkFailure(result) {
  if (!result || result.ok !== false) return false;
  if (result.error_code || result.description) return false;
  return /fetch failed|timeout|таймаут|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket/i
    .test(String(result.error || ''));
}

/** Ответ Telegram, которым тема сообщает, что её больше нет. */
function isTopicGone(result) {
  return Boolean(result && result.ok === false
    && /TOPIC_ID_INVALID|message thread not found/i.test(String(result.description || '')));
}

/**
 * Пометить привязки сессии stale и один раз объяснить это в темы.
 * @returns {Promise<Array<{key:string, chatId:number, threadId:number}>>} изменившиеся привязки
 */
async function markStaleAndNotify(sessionId, error, deps = {}) {
  const sendImpl = deps.send || ((chatId, threadId, text, kb) => require('../lib/telegram').send(chatId, threadId, text, kb));
  const reason = String((error && (error.code || error.message)) || error || 'session-not-found');
  const changed = bindings.markSessionStale(sessionId, reason);
  for (const item of changed) {
    try {
      await sendImpl(item.chatId, item.threadId,
        `⚠️ Сессия этой темы недоступна (${reason}). Зеркало остановлено, привязка помечена как stale.\nЕсли сессия вернётся — /rebind, иначе /unbind.`,
        false);
    } catch (e) { console.error('reconcile: уведомление stale:', e.message); }
  }
  return changed;
}

/**
 * Создать reconciler с инжектируемыми зависимостями (тесты — без сети).
 * @param {{getApi?:Function, listSessions?:Function, archived?:Function, watchers?:object,
 *          send?:Function, editTopic?:Function, closeTopic?:Function, reopenTopic?:Function,
 *          topicName?:Function, log?:object, now?:Function, sync?:boolean}} options
 */
function createReconciler(options = {}) {
  const getApiImpl = options.getApi || (() => require('../dsh/client').getApi());
  const listSessionsImpl = options.listSessions || (async (api) => (await api.listSessions()).items || []);
  const archivedImpl = options.archived || (() => require('./sessions').archivedSessionIds());
  const watchers = options.watchers || require('./watchers');
  const sendImpl = options.send || ((chatId, threadId, text, kb) => require('../lib/telegram').send(chatId, threadId, text, kb));
  const editTopic = options.editTopic || ((payload) => require('../lib/telegram').tg('editForumTopic', payload));
  const topicNameOf = options.topicName || require('../lib/areas').topicName;
  const closeTopic = options.closeTopic || ((payload) =>
    require('../lib/telegram').closeForumTopic(payload.chat_id, payload.message_thread_id));
  const reopenTopic = options.reopenTopic || ((payload) =>
    require('../lib/telegram').reopenForumTopic(payload.chat_id, payload.message_thread_id));
  const deleteTopic = options.deleteTopic || ((payload) =>
    require('../lib/telegram').tg('deleteForumTopic', payload));
  const createTopic = options.createTopic || ((session) =>
    require('./sessions').createTopicForSession(session));
  const log = options.log || console;
  const now = options.now || (() => Date.now());
  const delay = options.delay || ((ms) => new Promise((resolve) => { setTimeout(resolve, ms); }));
  // Троттлинг сетевых предупреждений: одна строка на 30 минут вместо строки на тему.
  let netWarnAt = 0;
  let netWarnCount = 0;
  function noteNetworkFailure(result) {
    netWarnCount += 1;
    const at = now();
    if (at - netWarnAt < NET_WARN_MS) return;
    netWarnAt = at;
    const warn = (typeof log.warn === 'function' ? log.warn : log.error).bind(log);
    warn(`сверка: ${netWarnCount} тем(ы) не проверено из-за сети (${(result && result.error) || 'fetch failed'})`);
    netWarnCount = 0;
  }
  // Отказ закрыть/открыть тему: в лог — всегда, в General — одна строка на 30 минут.
  let topicWarnAt = 0;
  function noteTopicFailure(b, verb, result) {
    const detail = String((result && (result.description || result.error)) || 'нет ответа');
    log.error(`reconcile: не смог ${verb} тему`, b.key, detail);
    const at = now();
    if (at - topicWarnAt < NET_WARN_MS) return;
    topicWarnAt = at;
    sendImpl(b.chatId, 0, archiveSync.topicFailedText(verb, b.threadId, detail), false)
      .catch((e) => log.error('reconcile: уведомление о теме:', e.message));
  }

  // Лимит Telegram в сверке: одна строка на 5 минут вместо строки на тему.
  let rateWarnAt = 0;
  let rateWarnCount = 0;
  function noteRateLimit(result) {
    rateWarnCount += 1;
    const at = now();
    if (at - rateWarnAt < 5 * 60 * 1000) return;
    rateWarnAt = at;
    const wait = Math.round(retryAfterMs(result) / 1000);
    const warn = (typeof log.warn === 'function' ? log.warn : log.error).bind(log);
    warn(`сверка: лимит Telegram — ${rateWarnCount} тем отложено до следующей сверки${wait ? ` (retry after ${wait} с)` : ''}`);
    rateWarnCount = 0;
  }

  // Пауза между операциями с темами и счётчик операций за сверку.
  let topicOpsInPass = 0;
  async function paceTopicOp() {
    if (topicOpsInPass > 0) await delay(TOPIC_PACE_MS);
    topicOpsInPass += 1;
  }

  /**
   * closeForumTopic/reopenForumTopic с защитой от 429 и сетевых сбоев.
   * Короткий «retry after» пережидаем и повторяем один раз; длинный — откладываем
   * на следующую сверку (возвращаем rateLimited, чтобы не писать про ошибку в тему).
   */
  async function topicWithRetry(fn, payload) {
    const first = await fn(payload);
    if (isNetworkFailure(first)) {
      await delay(1500);
      return fn(payload);
    }
    if (!isRateLimit(first)) return first;
    const wait = retryAfterMs(first);
    if (!wait || wait > TOPIC_429_MAX_WAIT_MS) return { ...first, rateLimited: true, retryAfterMs: wait };
    await delay(wait);
    return fn(payload);
  }
  async function closeTopicWithRetry(payload) {
    await paceTopicOp();
    return topicWithRetry(closeTopic, payload);
  }
  async function reopenTopicWithRetry(payload) {
    await paceTopicOp();
    return topicWithRetry(reopenTopic, payload);
  }

  /** editForumTopic с одним повтором на сетевой сбой и на короткий 429. */
  async function editTopicWithRetry(payload) {
    let result = await editTopic(payload);
    if (isNetworkFailure(result)) {
      await delay(1500);
      return editTopic(payload);
    }
    if (!isRateLimit(result)) return result;
    const wait = retryAfterMs(result);
    if (!wait || wait > TOPIC_429_MAX_WAIT_MS) return { ...result, rateLimited: true, retryAfterMs: wait };
    await delay(wait);
    return editTopic(payload);
  }
  function viewOf(session) {
    const pv = (session.projections && session.projections.values) || {};
    return {
      id: session.sessionId || session.id || '',
      title: String(pv.title || session.title || '').trim(),
      cwd: String(session.cwd || pv.workingDirectory || ''),
      parent: Boolean(session.parentSessionId) || Boolean(pv.subagent),
    };
  }

  /**
   * Одна сверка. Ничего не удаляет: stale/orphan помечаются, запись остаётся до /unbind или /cleanup.
   * @returns {Promise<{checked:number, active:number, stale:number, revived:number, renamed:number, orphan:number}>}
   */
  async function reconcileOnce() {
    const summary = {
      checked: 0, active: 0, stale: 0, revived: 0, renamed: 0, orphan: 0, dropped: 0,
      closed: 0, reopened: 0, waiting: 0, deferred: 0,
    };
    topicOpsInPass = 0;
    let items = [];
    let archived = new Set();
    try {
      const api = await getApiImpl();
      items = await listSessionsImpl(api);
      archived = new Set(await archivedImpl(api));
    } catch (e) {
      log.error('reconcile: список сессий недоступен:', e.message);
      return summary;
    }

    const byId = new Map();
    for (const session of items) {
      const view = viewOf(session);
      if (view.id) byId.set(view.id, view);
    }

    for (const b of bindings.list()) {
      if (!b.sessionId) continue;            // pending: сессии ещё нет
      if (b.status === 'orphan') { summary.orphan += 1; continue; }
      summary.checked += 1;
      const live = byId.get(b.sessionId);
      const isArchived = archived.has(b.sessionId);

      if (!live || isArchived) {
        const reason = isArchived ? 'archived' : 'session-not-found';
        const fresh = b.status !== 'stale';
        if (fresh) {
          bindings.setStatus(b.key, 'stale', {
            lastError: reason, checkedAt: now(), notifiedAt: now(),
            ...(isArchived ? { cameBackAt: 0 } : {}),
          });
          summary.stale += 1;
        } else {
          bindings.touch(b.key, { checkedAt: now() });
          // Снова в архиве — гистерезис начинается заново (T-126).
          if (isArchived && Number(b.cameBackAt) > 0) bindings.touch(b.key, { cameBackAt: 0 });
        }

        const rec = bindings.getByKey(b.key) || b;
        // Закрываем/удаляем тему только при включённой автоматике: General (threadId 0) и
        // служебные темы не трогаем — у них нет своего закрытого состояния.
        const baseEligible = isArchived && archiveSync.enabled()
          && Boolean(b.threadId) && !isServiceTopic(b, null, null, TOPIC_ALIASES);
        const delMode = baseEligible && archiveSync.mode() === 'delete';
        if (baseEligible && archiveSync.mode() === 'close' && rec.topicClosed !== true) {
          // Пакет: за одну сверку не больше TOPIC_BATCH_LIMIT тем — остальное самим
          // следующим проходом (без ошибок и без 429).
          if (summary.closed >= TOPIC_BATCH_LIMIT) {
            summary.deferred += 1;
          } else {
            const closed = await closeTopicWithRetry({ chat_id: b.chatId, message_thread_id: b.threadId });
            if (closed && closed.ok) {
              bindings.touch(b.key, { topicClosed: true, closedAt: now() });
              summary.closed += 1;
              try { await sendImpl(b.chatId, b.threadId, archiveSync.ARCHIVED_CLOSED_TEXT, false); }
              catch (e) { log.error('reconcile: строка о закрытии темы:', e.message); }
            } else if (closed && closed.rateLimited) {
              summary.deferred += 1;
              noteRateLimit(closed);
            } else {
              noteTopicFailure(b, 'закрыть', closed);
            }
          }
        } else if (delMode) {
          const archAt = Number(rec.archivedAt) || 0;
          if (!archAt) {
            bindings.touch(b.key, { archivedAt: now() });
            summary.waiting = (summary.waiting || 0) + 1;
          } else if (archAt >= archiveSync.deleteSince() && now() - archAt >= archiveSync.ARCHIVE_GRACE_MS) {
            if ((summary.deleted || 0) >= TOPIC_BATCH_LIMIT) {
              summary.deferred += 1;
            } else {
              const rm = await deleteTopic({ chat_id: b.chatId, message_thread_id: b.threadId });
              if (rm && rm.ok) {
                bindings.touch(b.key, { topicDeleted: true, topicClosed: true, closedAt: now() });
                summary.deleted = (summary.deleted || 0) + 1;
                summary.closed += 1;
              } else if (rm && rm.rateLimited) {
                summary.deferred += 1;
                noteRateLimit(rm);
              } else {
                noteTopicFailure(b, 'удалить', rm);
              }
            }
          }
        } else if (fresh) {
          try {
            await sendImpl(b.chatId, b.threadId,
              `⚠️ ${isArchived ? 'Сессия ушла в архив' : 'Сессия не найдена'}. Привязка помечена как stale, зеркало остановлено.\nПоявится снова — /rebind, иначе /unbind.`,
              false);
          } catch (e) { log.error('reconcile: уведомление stale:', e.message); }
        }
        continue;
      }

      if (live.parent) {
        // Тема subagent-сессии не работает: у неё нет адреса для follow.
        bindings.unbind(b.chatId, b.threadId);
        summary.dropped += 1;
        log.error('reconcile: снял привязку subagent-сессии', String(live.id).slice(0, 8));
        continue;
      }

      if (b.topicDeleted) {
        // Тема удалена в режиме delete; сессия вернулась — создаём новую тему и
        // привязываем тот же разговор (старого thread id больше не существует).
        const s = { sessionId: live.id || b.sessionId, title: live.title || b.title, cwd: live.cwd || b.area };
        bindings.unbind(b.chatId, b.threadId);
        const made = await createTopic(s);
        if (made && made.ok) {
          summary.recreated = (summary.recreated || 0) + 1;
          try { await sendImpl(made.chatId, made.threadId, archiveSync.RECREATED_TOPIC_TEXT, false); } catch {}
        } else {
          log.error('reconcile: новая тема после архива не создана:', made && made.error);
        }
        continue;
      }

      if (b.status === 'stale') {
        // Сессия в архиве + автоматика: тему открываем только после гистерезиса,
        // иначе быстрый «посмотрел и вернул» мигал бы темой (T-125, T-126).
        const wasArchived = b.lastError === 'archived';
        const mayReopen = wasArchived && archiveSync.enabled()
          && Boolean(b.threadId) && !isServiceTopic(b, null, null, TOPIC_ALIASES) && b.topicClosed === true;
        if (mayReopen) {
          const cameBackAt = Number(b.cameBackAt) || 0;
          if (!cameBackAt) {
            bindings.touch(b.key, { cameBackAt: now() });
            summary.waiting += 1;
            continue;                                  // тему не дёргаем, привязка пока stale
          }
          if (now() - cameBackAt < archiveSync.ARCHIVE_GRACE_MS) {
            summary.waiting += 1;
            continue;
          }
          const opened = await reopenTopicWithRetry({ chat_id: b.chatId, message_thread_id: b.threadId });
          if (opened && opened.rateLimited) {
            summary.deferred += 1;
            noteRateLimit(opened);
            continue;
          }
          if (!opened || !opened.ok) {
            noteTopicFailure(b, 'открыть', opened);
            continue;
          }
          bindings.touch(b.key, { topicClosed: false, closedAt: 0, cameBackAt: 0 });
          bindings.setStatus(b.key, 'active', { lastError: '', checkedAt: now(), notifiedAt: 0 });
          summary.revived += 1;
          summary.reopened += 1;
          try { await sendImpl(b.chatId, b.threadId, archiveSync.REOPENED_TEXT, false); }
          catch (e) { log.error('reconcile: строка об открытии темы:', e.message); }
        } else {
          bindings.setStatus(b.key, 'active', { lastError: '', checkedAt: now(), notifiedAt: 0 });
          bindings.touch(b.key, { cameBackAt: 0 });
          summary.revived += 1;
        }
      }

      const title = live.title || b.title;
      const area = live.cwd || b.area;
      const metaChanged = title !== b.title || area !== b.area;
      if (metaChanged) bindings.touch(b.key, { title, area });

      let topicSynced = false;
      if (b.threadId && title && !isServiceTopic(b, null, null, TOPIC_ALIASES)) {
        const want = topicNameOf(area, title, b.sessionId || b.key);
        // Имена сверяем на каждой сверке; живость темы (тот же editForumTopic)
        // проверяем реже — раз в TOPIC_LIVENESS_MS, если имя не менялось.
        const mustRename = want !== b.topicName;
        const due = !b.topicCheckedAt || (now() - Number(b.topicCheckedAt)) >= TOPIC_LIVENESS_MS;
        if (!mustRename && !due) {
          topicSynced = true;
        } else {
        // Один вызов делает обе работы: переименовывает (если название изменилось)
        // и проверяет, жива ли тема. Удалённая тема отвечает TOPIC_ID_INVALID;
        // живая с тем же именем — TOPIC_NOT_MODIFIED (это не ошибка).
        const result = await editTopicWithRetry({ chat_id: b.chatId, message_thread_id: b.threadId, name: want });
        const notModified = result && result.ok === false
          && /TOPIC_NOT_MODIFIED|not modified/i.test(String(result.description || ''));
        if ((result && result.ok) || notModified) {
          if (want !== b.topicName) {
            bindings.touch(b.key, { topicName: want });
            summary.renamed += 1;
          }
          bindings.touch(b.key, { topicCheckedAt: now() });
          topicSynced = true;
        } else if (isTopicGone(result)) {
          // Тему удалили в Telegram: снимаем привязку, сессию не трогаем (она живёт в вебе).
          bindings.unbind(b.chatId, b.threadId);
          summary.dropped += 1;
          try {
            await sendImpl(b.chatId, 0,
              `⚠️ Тема #${b.threadId} удалена в Telegram — привязка снята. Сессия «${b.title || 'без названия'}» осталась в вебе.`,
              false);
          } catch (e) { log.error('reconcile: уведомление об удалённой теме:', e.message); }
          log.log('reconcile: тема удалена, привязка снята:', b.key);
          continue;
        } else {
          if (isNetworkFailure(result)) noteNetworkFailure(result);
          else log.error('reconcile: не смог проверить тему', b.key, (result && (result.description || result.error)) || 'нет ответа');
        }
        }
      }
      // checkedAt — «когда последний раз сверяли»: обновляем и без других изменений.
      if (metaChanged || topicSynced || !b.checkedAt) bindings.touch(b.key, { checkedAt: now() });
      summary.active += 1;
    }

    if (options.sync !== false) watchers.sync();
    return summary;
  }

  function startReconcileLoop(ms = RECONCILE_INTERVAL_MS) {
    const timer = setInterval(() => {
      reconcileOnce().catch((e) => log.error('reconcile:', e.message));
    }, ms);
    if (timer.unref) timer.unref();
    return timer;
  }

  return { reconcileOnce, startReconcileLoop, markStaleAndNotify: (sid, err) => markStaleAndNotify(sid, err, { send: sendImpl }) };
}

const defaultReconciler = createReconciler();

module.exports = {
  ...defaultReconciler,
  createReconciler,
  markStaleAndNotify,
  summarize,
  summaryText,
  RECONCILE_INTERVAL_MS,
  TOPIC_PACE_MS,
  TOPIC_BATCH_LIMIT,
  TOPIC_429_MAX_WAIT_MS,
  // parseKey реэкспортируется для удобства обработчиков
  parseKey,
};
