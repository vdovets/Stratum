/**
 * @file test/policy.test.mjs
 * @role Правила сторожа связи без браузера: когда плагин будит соединение и
 *   что показывает человеку. Эти правила иначе проверяются только руками —
 *   на телефоне в PWA и во вкладке после рестарта `dsh`.
 * @exports —
 * @uses node:test, node:assert/strict, ../client.js (регистрация + policy)
 * @invariants
 * - Офлайн ничего не форсируется: пока сети нет, `reconnect()` бессмысленен.
 * - «Свежий взгляд после сна» сильнее состояния: сокет мог умереть без `close`.
 * - До первого исхода состояния чип молчит (иначе «нет связи» на каждом старте).
 * - Плагин не перезагружает страницу: восстановление — это новая генерация.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

let loadSeq = 0

async function loadPolicy() {
  const loads = []
  globalThis.window = { __ModuleLoader__: { load: (definition) => loads.push(definition) } }
  await import('../client.js?v=' + (++loadSeq))
  assert.equal(loads.length, 1, 'плагин должен объявить себя один раз')
  assert.ok(loads[0].policy, 'без policy тест не сможет проверить правила')
  return loads[0].policy
}

/** Минимальный EventTarget: подписчики по типу и `fire` для теста. */
function fakeTarget(extra = {}) {
  const handlers = new Map()
  return {
    ...extra,
    addEventListener(type, fn) {
      if (!handlers.has(type)) handlers.set(type, new Set())
      handlers.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      handlers.get(type)?.delete(fn)
    },
    fire(type, event = {}) {
      for (const fn of handlers.get(type) || []) fn(event)
    },
  }
}

test('офлайн — не будим: сети нет, reconnect бессмысленен', async () => {
  const { decideRecovery } = await loadPolicy()
  assert.equal(decideRecovery({ state: 'disconnected', now: 1e6, downSince: 0, hiddenFor: null, lastForced: null, online: false }), 'wait')
  assert.equal(decideRecovery({ state: 'connected', now: 1e6, downSince: null, hiddenFor: 999999, lastForced: null, online: false }), 'wait')
})

test('свежий взгляд после сна сильнее состояния «connected»', async () => {
  const { decideRecovery } = await loadPolicy()
  const base = { now: 1e6, downSince: null, lastForced: null, online: true }
  assert.equal(decideRecovery({ ...base, state: 'connected', hiddenFor: null }), 'wait', 'обычная работа — не трогаем')
  assert.equal(decideRecovery({ ...base, state: 'connected', hiddenFor: 5000 }), 'wait', 'короткое сворачивание — не трогаем')
  assert.equal(decideRecovery({ ...base, state: 'connected', hiddenFor: 60000 }), 'reconnect', 'долгий сон — новая генерация')
})

test('застрявший повтор будится не раньше 45 с и не чаще раза в 30 с', async () => {
  const { decideRecovery } = await loadPolicy()
  const down = 1000000
  assert.equal(decideRecovery({ state: 'connecting', now: down + 10000, downSince: down, hiddenFor: null, lastForced: null, online: true }), 'wait')
  assert.equal(decideRecovery({ state: 'connecting', now: down + 46000, downSince: down, hiddenFor: null, lastForced: null, online: true }), 'reconnect')
  assert.equal(decideRecovery({ state: 'connecting', now: down + 46000, downSince: down, hiddenFor: null, lastForced: down + 40000, online: true }), 'wait', 'только что форсировали — ждём')
  assert.equal(decideRecovery({ state: 'connecting', now: down + 80000, downSince: down, hiddenFor: null, lastForced: down + 40000, online: true }), 'reconnect')
})

test('пробуждение тоже уважает «не чаще раза в 30 с» и офлайн', async () => {
  const { decideRecovery } = await loadPolicy()
  const now = 1000000
  assert.equal(decideRecovery({ state: 'connected', now, downSince: null, hiddenFor: null, lastForced: null, online: true, wake: true }), 'reconnect')
  assert.equal(decideRecovery({ state: 'connected', now, downSince: null, hiddenFor: null, lastForced: now - 5000, online: true, wake: true }), 'wait', 'только что форсировали — ждём')
  assert.equal(decideRecovery({ state: 'connected', now, downSince: null, hiddenFor: null, lastForced: null, online: false, wake: true }), 'wait', 'офлайн — не будим')
})

test('нет исхода состояния — ждём, а не будим', async () => {
  const { decideRecovery } = await loadPolicy()
  assert.equal(decideRecovery({ state: undefined, now: 5, downSince: null, hiddenFor: null, lastForced: null, online: true }), 'wait')
  assert.equal(decideRecovery({ state: 'disconnected', now: 5, downSince: null, hiddenFor: null, lastForced: null, online: true }), 'wait')
})

test('чип: тишина, «переподключаюсь» и «восстановлена»', async () => {
  const { phaseOf } = await loadPolicy()
  assert.equal(phaseOf({ state: undefined, now: 0, recoveredAt: null }), 'quiet', 'на старте молчим')
  assert.equal(phaseOf({ state: 'connected', now: 0, recoveredAt: null }), 'quiet')
  assert.equal(phaseOf({ state: 'connected', now: 3000, recoveredAt: 0 }), 'restored')
  assert.equal(phaseOf({ state: 'connected', now: 60000, recoveredAt: 0 }), 'quiet', 'через 8 с — снова тишина')
  assert.equal(phaseOf({ state: 'connecting', now: 0, recoveredAt: null }), 'reconnecting')
  assert.equal(phaseOf({ state: 'disconnected', now: 0, recoveredAt: null }), 'reconnecting')
})

test('сторож будит на пробуждении вкладки и на возврате из bfcache', async () => {
  const { startWatch, createStore } = await loadPolicy()
  let clock = 1000000
  let reconnectCalls = 0
  const connection = {
    state: { getSnapshot: () => 'connected', subscribe: () => () => {} },
    reconnect: () => { reconnectCalls += 1 },
  }
  const doc = fakeTarget({ hidden: false })
  const win = fakeTarget({ navigator: { onLine: true } })
  const stop = startWatch({ connection, store: createStore(), doc, win, now: () => clock })
  try {
    assert.equal(reconnectCalls, 0, 'на старте соединение не трогаем')

    // Вкладка проспала минуту: даже «connected» ничего не доказывает.
    doc.hidden = true
    doc.fire('visibilitychange')
    clock += 60000
    doc.hidden = false
    doc.fire('visibilitychange')
    assert.equal(reconnectCalls, 1, 'после долгого сна — свежая генерация')

    // Короткое сворачивание — тишина.
    doc.hidden = true
    doc.fire('visibilitychange')
    clock += 1000
    doc.hidden = false
    doc.fire('visibilitychange')
    assert.equal(reconnectCalls, 1, 'короткий уход из вкладки не будит')

    // bfcache: сокета почти наверняка уже нет (и порог «не чаще 30 с» уже прошёл).
    clock += 31000
    win.fire('pageshow', { persisted: true })
    assert.equal(reconnectCalls, 2)

    // Обычная загрузка страницы — не пробуждение: генерацию не трогаем.
    win.fire('pageshow', {})
    assert.equal(reconnectCalls, 2, 'первая загрузка не форсирует генерацию')

    // Отписка снимает и таймер, и слушателей: повторный просмотр ничего не будит.
    stop()
    win.fire('pageshow', { persisted: true })
    assert.equal(reconnectCalls, 2, 'после dispose события игнорируются')
  } finally {
    stop()
  }
})

test('плагин не перезагружает страницу: восстановление — новая генерация', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  // Не только reload: любой переход по location — это та же перезагрузка страницы.
  const navigation = /\b(?:window|document|globalThis)?\s*\.?\s*location\s*(?:\.\s*(?:reload|replace|assign|href|hash|search|pathname)\b|\.\s*href\s*=)/
  assert.equal(navigation.test(source), false, 'навигация и перезагрузка страницы запрещены: владелец просил без неё')
})
