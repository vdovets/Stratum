/**
 * @file test/secret-guard.test.mjs
 * @role Страж секретов в выводе инструментов (`docs/control-and-safety.md` §24):
 *       каждый шаблон маскируется, обычный вывод не портится, строка-предупреждение
 *       добавляется, событие `secret-redacted` пишется в аудит без значений.
 * @uses index.js (host-половина бандла)
 * @run node --test infra/dsh-control/test/*.test.mjs
 *
 * Значения-образцы собираются конкатенацией и повтором: в исходнике нет строки,
 * которая целиком совпадает с шаблоном секрета, поэтому `scripts/check-secrets.sh`
 * не блокирует коммит и фикстура не похожа на живой токен.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MODULE = new URL('../index.js', import.meta.url)
const NOTE = 'в выводе был секрет, значение скрыто'

/** Одинаковые символы нужной длины — форма секрета без секрета. */
const fill = (length = 24) => 'a'.repeat(length)

/** Минимальный Cordis-контекст: только то, что трогает плагин. */
function fakeCtx(overrides = {}) {
  const handlers = new Map()
  const warnings = []
  const ctx = {
    on(event, handler) {
      handlers.set(event, handler)
    },
    logger: { warn: (message) => warnings.push(message) },
    setInterval: () => 1,
    approval: { request: async () => 'allowed-once' },
    permissionPresets: { current: () => 'workspace-write', set: () => {} },
    ...overrides,
  }
  return { ctx, handlers, warnings }
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-control-secret-'))
}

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

/** Монтирует плагин и отдаёт обработчик `tools/post-execute`. */
async function guard() {
  const { apply } = await import(MODULE)
  const dir = tempDir()
  const { ctx, handlers } = fakeCtx()
  apply(ctx, { dir })
  return { dir, run: handlers.get('tools/post-execute') }
}

/** Один вызов стража с текстовым результатом; `next` по умолчанию принимает. */
function call(run, text, { next, exec } = {}) {
  const decision = next ?? (async () => ({ kind: 'accept' }))
  return run(
    exec ?? { name: 'bash', agent: { session: { header: { id: 'session-1' } } } },
    { isError: false, content: [{ type: 'text', text }] },
    decision,
  )
}

test('шаблоны: каждый тип секрета маскируется, значение в вывод не попадает', async () => {
  const { run } = await guard()
  const cases = [
    {
      name: 'yandex-oauth',
      text: `есть токен ${'y0' + '__' + fill(40)} в выводе`,
      masked: 'есть токен <redacted:y0__…:yandex-oauth> в выводе',
      secret: 'y0' + '__' + fill(40),
    },
    {
      name: 'api-key',
      text: `ключ ${'sk' + '-' + fill(32)}`,
      masked: 'ключ <redacted:sk-a…:api-key>',
      secret: 'sk' + '-' + fill(32),
    },
    {
      name: 'github',
      text: `токен ${'ghp' + '_' + fill(36)}`,
      masked: 'токен <redacted:ghp_…:github>',
      secret: 'ghp' + '_' + fill(36),
    },
    {
      name: 'slack',
      text: `в экспорте ${'xoxb' + '-' + fill(24)}`,
      masked: 'в экспорте <redacted:xoxb…:slack>',
      secret: 'xoxb' + '-' + fill(24),
    },
    {
      name: 'url-token',
      text: `https://agents.example/?token=${fill(32)}&page=2`,
      masked: 'https://agents.example/?token=<redacted:aaaa…:url-token>&page=2',
      secret: fill(32),
    },
    {
      name: 'authorization',
      text: `Authorization: OAuth ${fill(32)}`,
      masked: 'Authorization: OAuth <redacted:aaaa…:authorization>',
      secret: fill(32),
    },
  ]

  for (const item of cases) {
    const decision = await call(run, item.text)
    const text = decision.content[0].text
    assert.ok(!text.includes(item.secret), `${item.name}: значение осталось в тексте`)
    assert.equal(text, item.masked, `${item.name}: маска и окружение`)
    assert.equal(decision.content.at(-1).text, NOTE, `${item.name}: строка-предупреждение`)
    assert.equal(decision.kind, 'accept')
  }
})

test('шаблон PRIVATE KEY: маскируется весь блок, а не только заголовок', async () => {
  const { run } = await guard()
  const header = '-----BEGIN ' + 'RSA PRIVATE ' + 'KEY-----'
  const footer = '-----END ' + 'RSA PRIVATE ' + 'KEY-----'
  const body = 'MIIEow' + fill(40)
  const decision = await call(run, `${header}\n${body}\n${footer}`)
  const text = decision.content[0].text
  assert.equal(text, '<redacted:----…:private-key>')
  assert.ok(!text.includes('MIIEow'))
  assert.ok(!text.includes('END'))
})

test('несколько секретов в одном результате: одна строка, все значения скрыты', async () => {
  const { run } = await guard()
  const decision = await call(run, `${'y0' + '__' + fill(24)} и ${'sk' + '-' + fill(24)}`)
  const texts = decision.content.map((block) => block.text)
  assert.equal(texts.filter((text) => text === NOTE).length, 1)
  assert.equal(texts[0], '<redacted:y0__…:yandex-oauth> и <redacted:sk-a…:api-key>')
})

test('обычный вывод не ломается: ни маски, ни строки, ни события', async () => {
  const { dir, run } = await guard()
  const plain = 'total 24\n-rw-r--r-- 1 root root 4096 Dec  5 20:00 docs/\nвсё в порядке'
  const decision = await call(run, plain)
  assert.deepEqual(decision, { kind: 'accept' })
  assert.ok(!records(dir).some((row) => row.kind === 'secret-redacted'))
})

test('примеры шаблонов из документации не считаются секретом', async () => {
  const { run } = await guard()
  const examples = [
    'маска: y0__[A-Za-z0-9_-]{16,}',
    'маска: sk-[A-Za-z0-9_-]{16,}',
    'маска: ghp_[A-Za-z0-9]{20,}',
    'маска: xox[baprs]-[A-Za-z0-9-]{10,}',
    'маска: -----BEGIN [A-Z ]*PRIVATE KEY-----',
    'маска: [?&]token=[A-Za-z0-9_-]{16,}',
  ]
  const decision = await call(run, examples.join('\n'))
  assert.deepEqual(decision, { kind: 'accept' })
})

test('событие secret-redacted пишется в аудит без значений', async () => {
  const { dir, run } = await guard()
  const secret = 'y0' + '__' + fill(40)
  await call(run, `Authorization: OAuth ${secret}`, {
    exec: { name: 'bash', agent: { session: { header: { id: 'session-42' } } } },
  })
  const event = records(dir).find((row) => row.kind === 'secret-redacted')
  assert.ok(event, 'событие secret-redacted отсутствует')
  assert.equal(event.session, 'session-42')
  assert.equal(event.tool, 'bash')
  assert.equal(event.count, 1)
  assert.deepEqual(event.patterns, ['yandex-oauth'])
  assert.ok(!JSON.stringify(event).includes(secret), 'значение попало в аудит')
})

test('замена содержимого другим слушателем тоже маскируется', async () => {
  const { run } = await guard()
  const secret = 'ghp' + '_' + fill(36)
  const decision = await call(run, 'нетронуто', {
    next: async () => ({ kind: 'accept', content: [{ type: 'text', text: `готово ${secret}` }] }),
  })
  assert.equal(decision.content[0].text, 'готово <redacted:ghp_…:github>')
})

test('решение по значению и блокировка не трогаются', async () => {
  const { run } = await guard()
  const value = { kind: 'accept', value: { ok: true } }
  assert.deepEqual(await call(run, 'x', { next: async () => value }), value)
  const blocked = { kind: 'block', feedback: [{ type: 'text', text: 'нет' }] }
  assert.deepEqual(await call(run, 'x', { next: async () => blocked }), blocked)
})

test('нестроковые блоки остаются как были, причина ошибки тоже маскируется', async () => {
  const { run } = await guard()
  const secret = 'sk' + '-' + fill(24)
  const image = { type: 'image', attachment: { id: 'a1' } }
  const decision = await run(
    { name: 'read', agent: { session: { header: { id: 'session-1' } } } },
    { isError: true, error: { message: 'boom' }, content: [image, { type: 'text', text: secret }] },
    async () => ({ kind: 'accept' }),
  )
  assert.deepEqual(decision.content[0], image)
  assert.equal(decision.content[1].text, '<redacted:sk-a…:api-key>')
})
