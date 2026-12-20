/**
 * @file test/read-guard.test.mjs
 * @role Граница на ЧТЕНИЕ файлов с токенами: `read`/`grep`/`glob` спрашивают
 *       владельца, если путь ведёт в профиль DSH, каталог секретов, `.env`,
 *       SSH-ключи или файлы с учётными данными. Повод — вторая часть присланного
 *       PDF (2026-12-12): совет «заблокировать хранилища ключей» у нас держался
 *       только правилом в `AGENTS.md`, а песочница ограничивает лишь правки.
 * @uses index.js (host-половина бандла)
 * @run node --test infra/dsh-control/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MODULE = new URL('../index.js', import.meta.url)

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-control-read-'))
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

/** Один вызов инструмента через `tools/pre-execute`. */
async function run({ name, args, preset = 'workspace-write', answer = 'allowed-once' }) {
  const { apply } = await import(MODULE)
  const dir = tempDir()
  const asked = []
  const handlers = new Map()
  const ctx = {
    on(event, handler) {
      handlers.set(event, handler)
    },
    logger: { warn: () => {} },
    setInterval: () => 1,
    approval: {
      request: async (req) => {
        asked.push(req.reason)
        return answer
      },
    },
    permissionPresets: { current: () => preset, set: () => {} },
  }
  apply(ctx, { dir, callBudget: 0, maxLiveSubagents: 0 })
  const decision = await handlers.get('tools/pre-execute')(
    {
      name,
      arguments: args,
      callId: 'call-1',
      signal: new AbortController().signal,
      agent: { session: { header: { id: 'session-1' } } },
    },
    async () => ({ kind: 'allow' }),
  )
  return { decision, asked, dir }
}

test('чтение профиля DSH спрашивает даже в рабочей области', async () => {
  for (const target of [
    '/root/.dsh/profiles/web/cordis.patch.yml',
    '/root/.dsh/profiles/web/cordis.patch.yml.bak-2026-12-12-compaction-06',
  ]) {
    const { asked } = await run({ name: 'read', args: { path: target } })
    assert.equal(asked.length, 1, `не спросили про: ${target}`)
    assert.match(asked[0], /профил\S* DSH/)
  }
})

test('каталоги секретов, .env, ключи и учётные данные спрашивают', async () => {
  const cases = [
    ['/workspace/secrets/gh-token', /секрет/],
    ['/run/secrets/tgbridge.env', /секрет/],
    ['/workspace/infra/dsh/.env', /секрет/],
    ['/workspace/ops/ssh/id_ed25519', /SSH/],
    ['/root/.ssh/config', /SSH/],
    ['/root/.netrc', /учётн/],
  ]
  for (const [target, reason] of cases) {
    const { asked } = await run({ name: 'read', args: { path: target } })
    assert.equal(asked.length, 1, `не спросили про: ${target}`)
    assert.match(asked[0], reason)
  }
})

test('grep и glob спрашивают по тому же каталогу', async () => {
  const grep = await run({ name: 'grep', args: { pattern: 'token', path: '/workspace/secrets' } })
  assert.equal(grep.asked.length, 1)
  assert.match(grep.asked[0], /protected read/)

  const glob = await run({ name: 'glob', args: { pattern: '**/*.yml', path: '/root/.dsh/profiles' } })
  assert.equal(glob.asked.length, 1)
  assert.match(glob.asked[0], /профил\S* DSH/)
})

test('обычные файлы, примеры и вложения вопросов не задают', async () => {
  const quiet = [
    ['read', { path: '/workspace/docs/dsh-plugins.md' }],
    ['read', { path: '/workspace/.env.example' }],
    ['read', { path: '/root/.dsh/attachments/v1/files/ab/file.pdf' }],
    ['grep', { pattern: 'token', path: '/workspace/docs' }],
    ['glob', { pattern: '**/*.md', path: '/workspace/docs' }],
    ['bash', { command: 'ls -la /workspace' }],
  ]
  for (const [name, args] of quiet) {
    const { asked } = await run({ name, args })
    assert.equal(asked.length, 0, `лишний вопрос: ${name} ${JSON.stringify(args)}`)
  }
})

test('отказ владельца останавливает вызов и пишется в аудит', async () => {
  const { decision, dir, asked } = await run({
    name: 'read',
    args: { path: '/root/.dsh/profiles/web/cordis.patch.yml' },
    answer: 'denied',
  })
  assert.equal(asked.length, 1)
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /protected read refused/)
  const denied = records(dir).filter((line) => line.kind === 'protected-read-denied')
  assert.equal(denied.length, 1)
  assert.equal(denied[0].path, '/root/.dsh/profiles/web/cordis.patch.yml')
  assert.equal(denied[0].tool, 'read')
})

test('разрешённое чтение тоже оставляет след', async () => {
  const { decision, dir } = await run({ name: 'read', args: { path: '/workspace/secrets/gh-token' } })
  assert.equal(decision.kind, 'allow')
  const allowed = records(dir).filter((line) => line.kind === 'protected-read-allowed')
  assert.equal(allowed.length, 1)
  assert.equal(allowed[0].path, '/workspace/secrets/gh-token')
})

test('шелл: чтение профиля и ключей спрашивает даже в рабочей области', async () => {
  const cases = [
    ['cat /root/.dsh/profiles/web/cordis.patch.yml', /профиля DSH/],
    ['sudo grep -c token /root/.dsh/profiles/web/cordis.patch.yml', /профиля DSH/],
    ['base64 -w0 ~/.ssh/id_ed25519', /приватный ключ/],
    ['cp /workspace/ops/ssh/id_ed25519 /tmp/x', /приватный ключ/],
  ]
  for (const [command, reason] of cases) {
    const { asked } = await run({ name: 'bash', args: { command } })
    assert.equal(asked.length, 1, `не спросили про: ${command}`)
    assert.match(asked[0], reason)
  }
})

test('шелл: ночные регламенты не ломаются — /run/secrets и .env не спрашивают', async () => {
  const quiet = [
    'curl -fsS -H "Authorization: Bearer $(cat /run/secrets/ops-token)" http://172.20.0.1:8099/run/resources',
    'cat /workspace/infra/dsh/.env.example',
    'ls -la /root/.dsh/profiles/web',
    'node scripts/host-pulse.mjs --tg',
  ]
  for (const command of quiet) {
    const { asked } = await run({ name: 'bash', args: { command } })
    assert.equal(asked.length, 0, `лишний вопрос: ${command}`)
  }
})

test('профиль: несекретные package.json/pnpm-lock.yaml читаются без вопроса, cordis.patch.yml — с вопросом', async () => {
  const quiet = [
    ['read', { path: '/root/.dsh/profiles/web/package.json' }],
    ['grep', { pattern: 'stratum', path: '/root/.dsh/profiles/web/package.json' }],
    ['bash', { command: 'cat /root/.dsh/profiles/web/package.json' }],
    ['bash', { command: "node -e \"console.log(require('/root/.dsh/profiles/web/package.json').name)\"" }],
  ]
  for (const [name, args] of quiet) {
    const { asked } = await run({ name, args })
    assert.equal(asked.length, 0, `лишний вопрос: ${name} ${JSON.stringify(args)}`)
  }
  const cordis = await run({ name: 'read', args: { path: '/root/.dsh/profiles/web/cordis.patch.yml' } })
  assert.equal(cordis.asked.length, 1)
})

test('шелл: отказ останавливает команду и пишется в аудит', async () => {
  const { decision, dir, asked } = await run({
    name: 'bash',
    args: { command: 'cat /root/.dsh/profiles/web/cordis.patch.yml' },
    answer: 'rejected',
  })
  assert.equal(asked.length, 1)
  assert.equal(decision.kind, 'deny')
  const denied = records(dir).filter((line) => line.kind === 'protected-read-denied' && line.tool === 'bash')
  assert.equal(denied.length, 1)
})

test('аудит маскирует секрет в тексте команды', async () => {
  const token = 'sk-' + 'a'.repeat(30)
  const { dir } = await run({
    name: 'bash',
    args: { command: `cat /root/.dsh/profiles/web/cordis.patch.yml # ${token}` },
    answer: 'allowed-once',
  })
  const all = records(dir)
  const text = JSON.stringify(all)
  assert.ok(!text.includes(token), 'токен попал в аудит открытым текстом')
  assert.ok(all.some((line) => typeof line.masked === 'number' && line.masked > 0), 'нет отметки masked')
})

test('Windows: путь с обратными слэшами тоже спрашивает', async () => {
  const cases = [
    { name: 'read', args: { path: 'C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml' } },
    { name: 'grep', args: { pattern: 'token', path: 'C:\\Users\\vdove\\.dsh\\profiles\\desktop' } },
    { name: 'bash', args: { command: 'Get-Content C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml' } },
    { name: 'bash', args: { command: 'type C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml' } },
  ]
  for (const c of cases) {
    const { asked } = await run(c)
    assert.equal(asked.length, 1, `не спросили про: ${JSON.stringify(c)}`)
    assert.match(asked[0], /protected read/)
  }
})

test('Windows: запись в .ssh и .env спрашивает даже в рабочей области', async () => {
  for (const target of ['C:\\Users\\vdove\\.ssh\\authorized_keys', 'C:\\work\\.env']) {
    const { asked } = await run({ name: 'write', args: { file: target } })
    assert.equal(asked.length, 1, `не спросили про: ${target}`)
    assert.match(asked[0], /protected path/)
  }
})

test('Windows: регистр пути и двойные слэши не обходят границу', async () => {
  for (const target of [
    'C:\\Users\\vdove\\.DSH\\Profiles\\desktop\\cordis.patch.yml',
    'C:\\\\Users\\\\vdove\\\\.dsh\\\\profiles\\\\desktop\\\\cordis.patch.yml',
  ]) {
    const { asked } = await run({ name: 'read', args: { path: target } })
    assert.equal(asked.length, 1, `не спросили про: ${target}`)
  }
  const shell = await run({ name: 'bash', args: { command: 'Select-String -Path C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml -Pattern x' } })
  assert.equal(shell.asked.length, 1)
})

test('VERSION в коде совпадает с package.json', async () => {
  const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.ok(src.includes(`const VERSION = '${pkg.version}'`), 'VERSION разошёлся с package.json')
})

test('Windows: PowerShell-чтение через Import-Csv и [IO.File] тоже спрашивает', async () => {
  const cases = [
    'Import-Csv C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml',
    "$x = [IO.File]::ReadAllText('C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml')",
  ]
  for (const command of cases) {
    const { asked } = await run({ name: 'bash', args: { command } })
    assert.equal(asked.length, 1, `не спросили про: ${command}`)
    assert.match(asked[0], /protected read/)
  }
})

test('Windows: полное имя System.IO.File, ReadAllLines и алиас ipcsv тоже спрашивают', async () => {
  for (const command of [
    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe -NoProfile -Command \"[System.IO.File]::ReadAllText('C:/Users/vdove/.dsh/profiles/desktop/cordis.patch.yml')\"",
    "[System.IO.File]::ReadAllLines('C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml')",
    "[IO.File] :: ReadAllBytes('C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml')",
    'ipcsv C:\\Users\\vdove\\.dsh\\profiles\\desktop\\cordis.patch.yml',
  ]) {
    const { asked } = await run({ name: 'bash', args: { command } })
    assert.equal(asked.length, 1, `не спросили про: ${command}`)
    assert.match(asked[0], /protected read/)
  }
})
