/**
 * @file scripts/control-audit-report.test.mjs
 * @role Тесты суточной сводки аудита: `plugin-ready` старше окна не означает,
 *       что host-часть мертва; записи аудита в окне — признак живой host-части.
 *
 * Фикстура — временный каталог с `*.jsonl`, время считается от `Date.now()`.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'control-audit-report.mjs')

function fixture(t, events) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-report-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  if (events) {
    writeFileSync(join(dir, '2026-12.jsonl'), events.map((event) => JSON.stringify(event)).join('\n') + '\n')
  }
  return dir
}

function report(dir, args = ['--days', '1']) {
  const result = spawnSync(process.execPath, [SCRIPT, '--dir', dir, ...args], { encoding: 'utf8' })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

const ago = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()

test('plugin-ready старше окна не объявляет host-часть мёртвой', (t) => {
  const dir = fixture(t, [
    { ts: ago(72), kind: 'plugin-ready', version: '1.2.3', dir: '/opt/dsh' },
    { ts: ago(1), kind: 'approval-asked', tool: 'bash' },
  ])
  const { code, out } = report(dir)
  assert.equal(code, 0, out)
  assert.doesNotMatch(out, /не отметилась/)
  assert.match(out, /Host-часть пишет аудит: последняя запись \d{4}-\d{2}-\d{2}/)
  assert.match(out, /plugin-ready v1\.2\.3/)
})

test('без plugin-ready версия неизвестна, но паники нет', (t) => {
  const dir = fixture(t, [{ ts: ago(1), kind: 'approval-asked', tool: 'bash' }])
  const { code, out } = report(dir)
  assert.equal(code, 0, out)
  assert.doesNotMatch(out, /не отметилась/)
  assert.match(out, /Host-часть пишет аудит/)
  assert.match(out, /`plugin-ready` нет — версия неизвестна/)
})

test('пустой каталог — событий нет', (t) => {
  const dir = fixture(t, null)
  const { code, out } = report(dir)
  assert.equal(code, 0, out)
  assert.match(out, /Событий нет\./)
})
