/**
 * @file src/lib/log-throttle.js
 * @role Приглушение повторяющихся сетевых строк лога: первая строка сразу, дальше — сборка раз в окно.
 * @exports createNoiseGate
 * @uses —
 * @invariants Факт сбоя не теряется: каждая запись несёт число повторов; состояние только в памяти.
 */
'use strict';

// Окно по умолчанию: пятиминутный шаг — совпадает с периодом сверки привязок.
const DEFAULT_WINDOW_MS = 5 * 60 * 1000;

/**
 * Гейт для шумных сетевых ошибок (поллер, догон, сверка).
 *
 * Зачем: при обрыве сети один и тот же сбой повторяется каждые 3 секунды,
 * и лог превращается в простыню из «fetch failed», по которой не видно
 * остального. Гейт пишет первую строку сразу, следующие — не чаще раза
 * в windowMs, каждый раз с числом повторов, а восстановление — одной строкой.
 *
 * @param {{now?: () => number, windowMs?: number, log?: object}} [options]
 */
function createNoiseGate(options = {}) {
  const now = options.now || (() => Date.now());
  const windowMs = Number(options.windowMs) || DEFAULT_WINDOW_MS;
  const log = options.log || console;
  const write = (typeof log.warn === 'function' ? log.warn : log.error).bind(log);

  let lastAt = null;
  let failures = 0;

  return {
    /**
     * Сбой: пишет строку, если окно истекло.
     * @returns {boolean} true — строка написана сейчас
     */
    fail(text) {
      failures += 1;
      const at = now();
      if (lastAt !== null && at - lastAt < windowMs) return false;
      lastAt = at;
      write(failures > 1 ? `${text} (повторов подряд: ${failures})` : String(text));
      return true;
    },

    /**
     * Успех после сбоев: одна строка «связь восстановлена».
     * @returns {boolean} true — строка написана сейчас
     */
    recovered(text) {
      if (!failures) return false;
      write(`${text} (сбоев подряд: ${failures})`);
      failures = 0;
      lastAt = null;
      return true;
    },

    /** Сколько сбоев накопилось с последнего восстановления (для тестов и /health). */
    get failures() { return failures; },
  };
}

module.exports = { createNoiseGate };
