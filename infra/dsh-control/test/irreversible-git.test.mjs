/**
 * @file test/irreversible-git.test.mjs
 * @role Узкий список необратимых шагов спрашивает подтверждение даже в полном
 *       доступе — и теперь включает git-команды, которые теряют коммиты.
 *       Повод: 2026-12-05 `git reset --hard origin/main` в общем `/workspace`
 *       стёр чужие незапушенные коммиты (`docs/incidents.md`).
 * @uses index.js (host-половина бандла)
 * @run node --test infra/dsh-control/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MODULE = new URL('../index.js', import.meta.url)

/** Контекст с записываемыми вопросами: видно, о чём спросили и чем ответили. */
function fakeCtx({ preset = 'danger-full-access', answer = 'allowed-once' } = {}) {
  const handlers = new Map()
  const asked = []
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
  return { ctx, handlers, asked }
}

/** Свежий каталог аудита на один тест. */
function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-control-git-'))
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

/** Прогоняет один вызов bash через `tools/pre-execute`. */
async function run({ command, preset, answer = 'allowed-once' }) {
  const { apply } = await import(MODULE)
  const dir = tempDir()
  const { ctx, handlers, asked } = fakeCtx({ preset, answer })
  apply(ctx, { dir })
  const decision = await handlers.get('tools/pre-execute')(
    {
      name: 'bash',
      arguments: { command },
      callId: 'call-1',
      signal: new AbortController().signal,
      agent: { session: { header: { id: 'session-1' } } },
    },
    async () => ({ kind: 'allow' }),
  )
  return { decision, asked, dir }
}

test('git reset --hard спрашивает даже в полном доступе', async () => {
  const { decision, asked, dir } = await run({ command: 'git reset --hard origin/main' })
  assert.equal(asked.length, 1)
  assert.match(asked[0], /сброс git с потерей локальных коммитов/)
  assert.deepEqual(decision, { kind: 'allow' })
  assert.ok(records(dir).some((row) => row.kind === 'irreversible-allowed'))
})

test('отказ на git reset --hard останавливает команду и пишется в аудит', async () => {
  const { decision, dir } = await run({ command: 'git reset --hard HEAD~3', answer: 'unavailable' })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /irreversible step refused/)
  const row = records(dir).find((item) => item.kind === 'irreversible-denied')
  assert.ok(row, 'нет записи irreversible-denied')
  assert.match(row.command, /git reset --hard/)
})

test('принудительная отправка и git clean тоже спрашивают', async () => {
  for (const command of [
    'git push --force origin main',
    'git push -f',
    'git push origin HEAD:main --force-with-lease',
    'git clean -fdx',
    'git clean -fd',
  ]) {
    const { asked } = await run({ command })
    assert.equal(asked.length, 1, `не спросили про: ${command}`)
  }
})

test('безопасные git-команды не спрашивают', async () => {
  for (const command of [
    'git status --short',
    'git pull --ff-only',
    'git merge --ff-only feat/secret-guard',
    'git push origin main',
    'git reset HEAD~1',
    'git reset --soft HEAD~1',
    'git clean -n',
    'git log --oneline -5',
  ]) {
    const { asked } = await run({ command })
    assert.equal(asked.length, 0, `зря спросили про: ${command}`)
  }
})

test('в рабочем режиме прав вопроса нет вовсе', async () => {
  const { asked } = await run({ command: 'git reset --hard origin/main', preset: 'workspace-write' })
  assert.equal(asked.length, 0)
})

test('Windows: рекурсивное удаление, формат диска и перезапуск службы спрашивают', async () => {
  const commands = [
    'Remove-Item -Recurse -Force C:\\Users\\vdove\\dsh',
    'rd /s /q C:\\Users\\vdove\\dsh',
    'del /s C:\\Users\\vdove\\dsh\\repo',
    'Format-Volume -DriveLetter D',
    'Restart-Computer -Force',
    'Stop-Service sshd',
  ]
  for (const command of commands) {
    const { asked } = await run({ command })
    assert.equal(asked.length, 1, `не спросили про: ${command}`)
    assert.match(asked[0], /irreversible step under full access/)
  }
})

test('Windows: сокращения и службы ловятся, безобидный shutdown /a — нет', async () => {
  for (const command of [
    'Remove-Item C:\\x -Recurse -Force',
    'Remove-Item -Rec C:\\x',
    'rd /s C:\\x',
    'del /q C:\\x',
    'shutdown /r /t 0',
    'net stop sshd',
    'sc stop sshd',
    'Set-Service sshd -Status Stopped',
  ]) {
    const { asked } = await run({ command })
    assert.equal(asked.length, 1, `не спросили про: ${command}`)
  }
  for (const command of ['echo del /q something', 'net start sshd', 'ls /workspace']) {
    const { asked } = await run({ command })
    assert.equal(asked.length, 0, `лишний вопрос: ${command}`)
  }
})
