/**
 * @file test/host-audit.test.mjs
 * @role Host-половина бандла: аудит обязан писать, а его отказ — быть видимым.
 *       Проверяем три вещи: запись `plugin-ready` при монтировании (доказательство,
 *       что host-часть жива), поля события подтверждения и то, что сбой записи
 *       не молчит, а уходит в `logger.warn` один раз.
 * @uses index.js (host-половина бандла)
 * @run node --test infra/dsh-control/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MODULE = new URL('../index.js', import.meta.url)

/** Минимальный Cordis-контекст: только то, что трогает плагин. */
function fakeCtx(overrides = {}) {
  const handlers = new Map()
  const options = new Map()
  const warnings = []
  const ctx = {
    on(event, handler, opts) {
      handlers.set(event, handler)
      options.set(event, opts)
    },
    logger: { warn: (message) => warnings.push(message) },
    setInterval: () => 1,
    approval: { request: async () => 'allowed-once' },
    permissionPresets: { current: () => 'workspace-write', set: () => {} },
    ...overrides,
  }
  return { ctx, handlers, options, warnings }
}

/** Свежий каталог аудита на один тест. */
function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-control-audit-'))
}

/** Прочитать все записи каталога аудита. */
function records(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .flatMap((name) =>
      fs
        .readFileSync(path.join(dir, name), 'utf8')
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line)),
    )
}

test('монтирование пишет plugin-ready — доказательство живой host-части', async () => {
  const { apply } = await import(MODULE)
  const dir = tempDir()
  const { ctx } = fakeCtx()
  apply(ctx, { dir })

  const [first] = records(dir)
  assert.equal(first.kind, 'plugin-ready')
  assert.equal(first.dir, dir)
  assert.equal(first.callBudget, 150)
  assert.equal(first.subagentFree, 3)
})

test('подтверждение пишется из session/event с режимом прав и обрезанной причиной', async () => {
  const { apply } = await import(MODULE)
  const dir = tempDir()
  const { ctx, handlers } = fakeCtx()
  apply(ctx, { dir })

  const handler = handlers.get('session/event')
  assert.equal(typeof handler, 'function')
  const session = { header: { id: 'session-1' } }
  handler(session, {
    type: 'approval/asked',
    data: { id: 'approval-1', toolName: 'bash', callId: 'call-1', reason: '  слишком\nдлинная   причина ' },
  })
  const asked = records(dir).find((record) => record.kind === 'approval-asked')
  assert.equal(asked.session, 'session-1')
  assert.equal(asked.tool, 'bash')
  assert.equal(asked.callId, 'call-1')
  assert.equal(asked.preset, 'workspace-write')
  assert.equal(asked.reason, 'слишком длинная причина')

  handler(session, { type: 'approval/decided', data: { id: 'approval-1', outcome: 'rejected' } })
  handler(session, { type: 'tool/call', data: {} })
  const all = records(dir)
  assert.equal(all.filter((record) => record.kind === 'approval-asked').length, 1)
  const decided = all.filter((record) => record.kind === 'approval-decided')
  assert.equal(decided.length, 1)
  assert.equal(decided[0].outcome, 'rejected')
  assert.equal(decided[0].id, 'approval-1')
})

test('фоновое задание и субагент попадают в аудит', async () => {
  const { apply } = await import(MODULE)
  const dir = tempDir()
  const { ctx, handlers } = fakeCtx()
  apply(ctx, { dir })

  handlers.get('job/registered')({ owner: 'session-1', jobId: 'job-1', kind: 'background', label: 'sleep 1' })
  handlers.get('subagent/start')({ parentSessionId: 'session-1', id: 'child-1', provider: 'spawn' })

  const kinds = records(dir).map((record) => record.kind)
  assert.ok(kinds.includes('job/registered'))
  assert.ok(kinds.includes('subagent-start'))
})

test('сбой записи аудита виден: одна жалоба в лог, работа не падает', async () => {
  const { apply } = await import(MODULE)
  const { ctx, warnings } = fakeCtx()
  // Каталог, который нельзя создать: родитель — обычный файл.
  const blocker = path.join(tempDir(), 'not-a-dir')
  fs.writeFileSync(blocker, 'x')
  apply(ctx, { dir: path.join(blocker, 'audit') })

  assert.equal(warnings.length, 1, 'о сбое надо сказать ровно один раз')
  assert.match(warnings[0], /audit write failed/)
})

test('инжект содержит timer — иначе ctx.setInterval роняет apply и плагин не монтируется', async () => {
  const mod = await import(MODULE)
  assert.ok(mod.inject.includes('timer'), 'timer обязателен: без него плагин вообще не активируется')
  assert.ok(mod.inject.includes('approval'))
  assert.ok(mod.inject.includes('permissionPresets'))
})

