/**
 * @file src/runtime.js
 * @role Разделяемые изменяемые структуры процесса: текущие ходы, очередь, счётчик занятости.
 * @exports running, turns, queue, counters
 * @uses —
 * @invariants Живут столько же, сколько процесс; counters.active меняется только в tasks;
 *             на одну тему — не больше одного хода (turns); очередь — простой массив задач.
 */


const running = new Map();   // key -> child (headless)
const turns = new Map();     // key -> { chatId, threadId, text, at } — ход, идущий в теме
const queue = [];            // ожидающие задачи (модель — src/features/queue.js)
const counters = { active: 0 };  // сколько задач выполняется сейчас

module.exports = { running, turns, queue, counters };
