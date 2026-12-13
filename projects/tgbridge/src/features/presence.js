/**
 * @file src/features/presence.js
 * @role «Человек здесь»: мост помнит, что вкладка веб/PWA видима и в фокусе.
 * @exports seen, hidden, quiet, status, reset, WINDOW_MS
 * @uses —
 * @invariants Окно — 90 с, это два с половиной удара клиентского heartbeat (30 с):
 *   пропущенный удар не делает человека «ушедшим», а закрытая вкладка — делает сразу.
 *
 * Зачем: ТЗ §5.8 — уведомление молчит, пока вкладка на экране. Видимость знает
 * только браузер; клиент `@stratum/push` уже шлёт `POST /push/hello {visible}`,
 * хост-плагин пересылает отметку в мост (`POST :8098/visibility`), а мост гасит
 * уведомления из `notifications.notify()`. Карточки вопросов и подтверждений
 * не гасим: их ждут ответа, а не взгляда.
 */
'use strict';

/** Сколько живёт отметка «видно», если heartbeat пропал. */
const WINDOW_MS = 90_000;

let visibleAt = 0;
let hiddenAt = 0;

/** Вкладка видима и в фокусе (heartbeat). */
function seen(now = Date.now()) {
  visibleAt = now;
}

/** Вкладка спрятана или окно потеряло фокус — тишина кончилась сразу. */
function hidden(now = Date.now()) {
  hiddenAt = now;
}

/** Молчать ли сейчас: отметка есть, она свежее и не отменена `hidden()`. */
function quiet(now = Date.now()) {
  if (!visibleAt) return false;
  if (hiddenAt >= visibleAt) return false;
  return now - visibleAt <= WINDOW_MS;
}

/** Для /health и /metrics: видно ли и сколько секунд назад был удар. */
function status(now = Date.now()) {
  return {
    visible: quiet(now),
    secondsAgo: visibleAt ? Math.max(0, Math.round((now - visibleAt) / 1000)) : null,
    windowSec: Math.round(WINDOW_MS / 1000),
  };
}

/** Сброс для тестов и рестарта логики. */
function reset() {
  visibleAt = 0;
  hiddenAt = 0;
}

module.exports = { seen, hidden, quiet, status, reset, WINDOW_MS };
