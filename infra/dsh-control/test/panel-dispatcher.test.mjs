/**
 * @file test/panel-dispatcher.test.mjs
 * @role Защита панели «Диспетчерская»: слот шапки с уникальным `id` и числовым
 *       порядком (у слотов-списков нет `priority` — он роняет boot веба так же,
 *       как два равных приоритета у single-слота), плюс деловая часть, которую
 *       панель получает через `inject`: фильтры живых строк, «стоп» и провал
 *       в чат субагента. Проверяется то, что видно в браузере, но без браузера.
 * @uses client.js (клиентская половина бандла)
 * @run node --test infra/dsh-control/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

/** Слот шапки сессии; в нём же живут штатные действия. */
const SLOT = 'conversation.session.header.actions'
/** Идентификатор панели: по нему видно, кто занял место в шапке. */
const PANEL_ID = 'control-dispatcher'
/** Штатные соседи: пресет −10, каталог субагентов 10, список заданий 20. */
const SIBLING_ORDERS = [-10, 10, 20]

let loadSeq = 0

/**
 * Загрузить клиентскую половину с подставными сервисами и собрать одну
 * регистрацию панели.
 * @param {object} [config] что подменить: `holdInject` — не отдавать сервисы,
 *   `sidebar` — false, чтобы не было правой панели, `killResult` — ответ задания.
 */
async function loadPanel(config = {}) {
  const loads = []
  globalThis.window = { __ModuleLoader__: { load: (definition) => loads.push(definition) } }
  // Уникальный query — иначе ESM-кеш вернёт уже выполненный модуль и load не вызовется.
  await import('../client.js?v=' + (++loadSeq))
  assert.equal(loads.length, 1, 'плагин должен объявить себя один раз')

  const registrations = []
  const slots = {
    inject(name, register) { register() },
    register(options) {
      registrations.push(options)
      return () => {}
    },
  }
  const calls = { watch: [], observe: [], kill: [], cancel: [], open: [], openSession: [] }
  const jobs = {
    state: { getSnapshot: () => ({ rows: {}, observed: {} }), subscribe: () => () => {} },
    watchRows: (id) => { calls.watch.push(id); return () => {} },
    observe: (sessionId, id) => { calls.observe.push([sessionId, id]); return () => {} },
    kill: async (sessionId, jobId) => {
      calls.kill.push([sessionId, jobId])
      return config.killResult ?? { ok: true }
    },
  }
  const sessions = {
    list: { getSnapshot: () => ({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }), subscribe: () => () => {} },
    subagentAddress: (id) => (config.noAddress === true
      ? undefined
      : { parentSessionId: 'root', childSessionId: id, mode: 'continuable' }),
    scope: (id) => {
      if (config.noScope === true) return undefined
      return {
        get: () => ({
          cancel: async () => {
            calls.cancel.push(id)
            return { ok: true }
          },
        }),
      }
    },
  }
  const ctx = {
    slots,
    inject(services, callback) {
      if (config.holdInject === true) return
      callback(this)
    },
    jobs,
    sessions,
  }
  if (config.sidebar !== false) ctx.sidebarRight = { openResource: (...args) => calls.open.push(args) }
  if (config.workspace === true) ctx.uiWorkspace = { openSession: (...args) => calls.openSession.push(args) }

  const plugin = loads[0].factory((id) => {
    if (id === 'react') return { createElement: () => null, useState: () => [undefined, () => {}], useEffect: () => {} }
    if (id === 'react-dom') return { createPortal: (node) => node }
    throw new Error('неожиданный require: ' + id)
  })
  plugin.apply(ctx)

  const options = registrations.find((item) => item.name === SLOT && item.id === PANEL_ID)
  return { registrations, options, calls, ctx }
}

test('панель занимает слот шапки с уникальным id', async () => {
  const { registrations, options } = await loadPanel()
  assert.ok(options, 'нет регистрации ' + PANEL_ID + ' в ' + SLOT)
  const inSlot = registrations.filter((item) => item.name === SLOT)
  assert.equal(inSlot.length, 1, 'в шапку встаёт ровно одна кнопка диспетчерской')
  const seen = new Set()
  for (const item of registrations) {
    const key = item.name + '|' + String(item.id ?? '')
    assert.ok(!seen.has(key), 'повторная регистрация ' + key)
    seen.add(key)
  }
})

test('порядок в шапке числовой и не совпадает с соседями', async () => {
  const { options } = await loadPanel()
  assert.equal(typeof options.order, 'number', 'order обязан быть числом: иначе кнопка встанет в случайное место')
  assert.ok(
    !SIBLING_ORDERS.includes(options.order),
    'order ' + options.order + ' совпадает со штатным соседом: шапка сортируется нестабильно',
  )
})

test('у слота-списка нет priority: два равных приоритета роняют boot веба', async () => {
  const { options } = await loadPanel()
  assert.equal(options.priority, undefined, 'priority придуман для single-слотов; в списке он только путает')
})

test('без сервисов jobs и sessions панель не регистрируется', async () => {
  const { registrations } = await loadPanel({ holdInject: true })
  assert.equal(registrations.some((item) => item.name === SLOT), false, 'без данных панель показывала бы вечный ноль')
})

test('хуки панели смотрят в настоящие ростеры', async () => {
  const { options, calls, ctx } = await loadPanel()
  const face = options.inject('root')
  assert.equal(face.hooks.jobs, ctx.jobs.state)
  assert.equal(face.hooks.sessions, ctx.sessions.list)
  face.watchRows('s1')
  face.observe('job-1')
  assert.deepEqual(calls.watch, ['s1'], 'ростер открывается на сессии, в которой встала кнопка')
  assert.deepEqual(calls.observe, [['root', 'job-1']], 'наблюдение открывается на нём же')
  assert.deepEqual(face.read.liveJobs({ rows: { root: [] }, observed: {} }), [], 'пустой ростер — пустой массив')
})


test('в живых заданиях остаются только running и stopping', () => {
  return loadPanel().then(({ options }) => {
    const face = options.inject('root')
    const rows = [
      { id: 'a', status: 'running' },
      { id: 'b', status: 'stopping' },
      { id: 'c', status: 'completed' },
      { id: 'd', status: 'killed' },
      { id: 'e', status: 'failed' },
    ]
    assert.deepEqual(face.read.liveJobs({ rows: { root: rows }, observed: {} }).map((job) => job.id), ['a', 'b'])
    assert.deepEqual(face.read.liveJobs({ rows: {}, observed: {} }), [], 'чужая сессия не даёт строк')
  })
})

test('в живых субагентах — только работающие потомки этой сессии', () => {
  return loadPanel().then(({ options }) => {
    const face = options.inject('root')
    const byId = {
      root: { id: 'root', displayTitle: 'корень', running: true },
      child: { id: 'child', displayTitle: 'ребёнок', parentId: 'root', origin: 'subagent', running: true },
      grandchild: { id: 'grandchild', displayTitle: 'внук', parentId: 'child', origin: 'subagent', running: true },
      settled: { id: 'settled', displayTitle: 'отработал', parentId: 'root', origin: 'subagent', running: false },
      other: { id: 'other', displayTitle: 'чужая сессия', parentId: 'somewhere', origin: 'subagent', running: true },
      loop: { id: 'loop', displayTitle: 'цикл', parentId: 'loop2', origin: 'subagent', running: true },
      loop2: { id: 'loop2', displayTitle: 'цикл 2', parentId: 'loop', origin: 'subagent', running: true },
    }
    const live = face.read.liveSubagents({ byId }).map((row) => row.id)
    assert.deepEqual(live.sort(), ['child', 'grandchild'], 'внук тоже в фоне, цикл и чужая ветка — нет')
    assert.deepEqual(face.read.liveSubagents({ byId: {} }), [], 'пустой список — пустой массив')
  })
})

test('«стоп» задания спрашивает реестр и не врёт про отказ', async () => {
  const ok = await loadPanel()
  const okFace = ok.options.inject('root')
  assert.equal(await okFace.stopJob('job-1'), true)
  assert.deepEqual(ok.calls.kill, [['root', 'job-1']])

  const refused = await loadPanel({ killResult: { ok: false } })
  assert.equal(await refused.options.inject('root').stopJob('job-2'), false, 'отказ реестра должен быть виден')
})

test('«стоп» субагента гасит его разговор, а не чужой', async () => {
  const { options, calls } = await loadPanel()
  const face = options.inject('root')
  assert.equal(await face.stopSubagent('child'), true)
  assert.deepEqual(calls.cancel, ['child'])
  face.observe('job-1')
  assert.deepEqual(calls.observe, [['root', 'job-1']], 'наблюдение привязано к сессии панели')
})

test('провал в субагента открывает штатный таб правой панели', async () => {
  const { options, calls } = await loadPanel()
  const face = options.inject('root')
  assert.equal(face.openSubagent('child'), true)
  assert.equal(calls.open.length, 1)
  const [address, openOptions] = calls.open[0]
  assert.equal(address, 'dsh-resource://subagentchat/session/child?parent=root&mode=continuable')
  assert.equal(openOptions.kind, 'subagentchat', 'тип таба открывает штатная половина ui-subagent')
  assert.equal(openOptions.preferNewPane, true)
})

test('без адреса субагента панель открывает его как дочернюю сессию', async () => {
  const { options, calls } = await loadPanel({ noAddress: true })
  options.inject('root').openSubagent('child')
  assert.equal(calls.open[0][0], 'dsh-resource://subagentchat/session/child?parent=root&mode=unknown')
})

test('без правой панели провал уходит в рабочую область, без всего — просто false', async () => {
  const withWorkspace = await loadPanel({ sidebar: false, workspace: true })
  assert.equal(withWorkspace.options.inject('root').openSubagent('child'), true)
  assert.equal(withWorkspace.calls.openSession.length, 1)

  const bare = await loadPanel({ sidebar: false })
  assert.equal(bare.options.inject('root').openSubagent('child'), false, 'молчаливого успеха быть не должно')
})

test('«стоп» субагента без доступа к разговору честно возвращает false', async () => {
  const { options } = await loadPanel({ noScope: true })
  assert.equal(await options.inject('root').stopSubagent('child'), false)
})
