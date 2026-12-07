/**
 * @file src/features/metrics.js
 * @role Метрики моста: доставка и задержка зеркала, watcher'ы и реконнекты, привязки, очередь.
 * @exports queueEnqueued, queueStarted, queueStopped, queueDropped, turnStarted, turnFailed,
 *          snapshot, text, reset
 * @uses watchers, bindings, runtime, lib/text
 * @invariants Только память процесса; инкременты не бросают и не ходят в сеть;
 *             snapshot/text читают состояние, но ничего не меняют.
 */
const watchers = require('./watchers');
const bindingModel = require('./bindings');
const runtime = require('../runtime');
const { human } = require('../lib/text');


const startedAt = Date.now();
const counters = { enqueued: 0, queueStarted: 0, stopped: 0, dropped: 0, turns: 0, errors: 0 };

function queueEnqueued() { counters.enqueued += 1; }
function queueStarted() { counters.queueStarted += 1; }
function queueStopped() { counters.stopped += 1; }
function queueDropped(n = 0) { counters.dropped += Number(n) || 0; }
function turnStarted() { counters.turns += 1; }
function turnFailed() { counters.errors += 1; }

/** Задержка доставки зеркала: последняя, максимальная, средняя (мс). */
function lagOf(stats) {
  const count = Number(stats.mirrorLagCount) || 0;
  return {
    lastMs: Number(stats.mirrorLagLast) || 0,
    maxMs: Number(stats.mirrorLagMax) || 0,
    avgMs: count ? Math.round((Number(stats.mirrorLagSum) || 0) / count) : 0,
  };
}

/** Снимок метрик для /health и /metrics: только числа и простые поля. */
function snapshot() {
  const w = (typeof watchers.stats === 'function' && watchers.stats()) || {};
  const b = bindingModel.counts();
  return {
    since: startedAt,
    uptimeSec: Math.round(process.uptime()),
    mirror: { delivered: w.mirrorSent || 0, failed: w.mirrorFailed || 0, gaps: w.gaps || 0, lag: lagOf(w) },
    watchers: {
      running: w.watchers || 0, targets: w.targets || 0,
      reconnects: w.reconnects || 0, wsDrops: w.wsDrops || 0, started: w.started || 0, stopped: w.stopped || 0,
    },
    bindings: { total: b.total, active: b.active, stale: b.stale },
    // Шина уведомлений (этап 4): доставка, дубли и ошибки.
    notifications: require('./notifications').stats(),
    queue: {
      now: runtime.queue.length, active: runtime.counters.active,
      enqueued: counters.enqueued, started: counters.queueStarted,
      stopped: counters.stopped, dropped: counters.dropped,
      turns: counters.turns, errors: counters.errors,
    },
  };
}

/** Человеческий экран /metrics (владельцу и viewer'у). */
function text(snap = snapshot()) {
  const since = new Date(snap.since).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const lag = snap.mirror.lag;
  return [
    `📊 Метрики моста с ${since}`,
    `🪞 Зеркало: доставлено ${snap.mirror.delivered}, ошибок ${snap.mirror.failed}, догонов ${snap.mirror.gaps}`,
    `   задержка: средняя ${human(lag.avgMs)}, последняя ${human(lag.lastMs)}, макс ${human(lag.maxMs)}`,
    `📡 Watcher'ы: работают ${snap.watchers.running}, целей ${snap.watchers.targets}, реконнектов ${snap.watchers.reconnects} (обрывов ${snap.watchers.wsDrops})`,
    `🔗 Привязки: активных ${snap.bindings.active}, stale ${snap.bindings.stale}, всего ${snap.bindings.total}`,
    `🔔 Уведомления: доставлено ${snap.notifications.delivered}, пропущено дублей ${snap.notifications.skipped}, ошибок ${snap.notifications.failed}`,
    `🧵 Очередь: сейчас ${snap.queue.now}, выполняется ${snap.queue.active} · постановок ${snap.queue.enqueued}, стартов ${snap.queue.started}`,
    `   отмен ${snap.queue.stopped}, снято ${snap.queue.dropped} · ходов ${snap.queue.turns}, ошибок ${snap.queue.errors}`,
    `⏱ Аптайм: ${human(snap.uptimeSec * 1000)}`,
  ].join('\n');
}

/** Сброс счётчиков (тесты). */
function reset() {
  for (const key of Object.keys(counters)) counters[key] = 0;
}

module.exports = {
  queueEnqueued, queueStarted, queueStopped, queueDropped, turnStarted, turnFailed,
  snapshot, text, reset,
};
