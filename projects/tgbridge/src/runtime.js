/**
 * @file src/runtime.js
 * @role Разделяемые изменяемые структуры процесса: задачи, очередь, счётчик занятости.
 * @exports running, queue, counters
 * @uses —
 * @invariants Живут столько же, сколько процесс; counters.active меняется только в tasks.
 */


const running = new Map();   // key -> child (headless)
const queue = [];            // ожидающие задачи
const counters = { active: 0 };  // сколько задач выполняется сейчас

module.exports = { running, queue, counters };
