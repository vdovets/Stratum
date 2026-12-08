/**
 * @file scripts/claim.test.mjs
 * @role Тесты претензии на числа: фикстура 2026-12-07 (1.14.0, а не 1.12.0),
 *       три сессии получают разные версии, --check, T-ID, JSON и открытые PR.
 *
 * Фикстура — временный git-репозиторий: main — «что выложено», ветки — «что уже
 * занято». GitHub API подменяется локальным сервером (GITHUB_API_URL), сети нет.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { claimTestIds, claimVersions, parseArgs } from './claim.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'claim.mjs')
const execFileAsync = promisify(execFile)

function git(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function writeFiles(dir, files) {
  for (const [path, content] of Object.entries(files)) {
    const full = join(dir, path)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
}

function plan(ids) {
  return ['# План тестов', '', '| ID | Шаги | Ожидаемо |', '|---|---|---|',
    ...ids.map((id) => `| ${id} | шаг | ok |`), ''].join('\n')
}

function state({ version = '1.13.0', ids = ['T-128', 'T-143'] } = {}) {
  return {
    'projects/tgbridge/package.json': JSON.stringify({ name: '@stratum/tgbridge', version }, null, 2) + '\n',
    'docs/tgbridge-test-plan.md': plan(ids),
    'README.md': '# fixture\n',
  }
}

function initRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'claim-'))
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'claim test')
  writeFiles(dir, files)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'main')
  return dir
}

function branchWith(dir, name, files) {
  git(dir, 'checkout', '-q', '-b', name, 'main')
  writeFiles(dir, files)
  git(dir, 'add', '-A')
  git(dir, 'commit', '--allow-empty', '-qm', name)
}

function toMain(dir) {
  git(dir, 'checkout', '-q', 'main')
}

function run(dir, args = [], env = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, '--repo', dir, '--base', 'main', ...args], {
    encoding: 'utf8',
    env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '', ...env },
  })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

async function runAsync(dir, args = [], env = {}) {
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [SCRIPT, '--repo', dir, '--base', 'main', ...args],
      { encoding: 'utf8', env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '', ...env } },
    )
    return { code: 0, out: stdout, err: '' }
  } catch (error) {
    return { code: error.code ?? 1, out: error.stdout || '', err: error.stderr || '' }
  }
}

function cleanup(t, dir) {
  t.after(() => rmSync(dir, { recursive: true, force: true }))
}

// --- юнит-проверки ---------------------------------------------------------

test('аргументы: команда, проект, --count, --check', () => {
  const opts = parseArgs(['next-version', 'tgbridge', '--network', '--count', '3'])
  assert.equal(opts.command, 'next-version')
  assert.equal(opts.project, 'tgbridge')
  assert.equal(opts.network, true)
  assert.equal(opts.count, 3)
  assert.equal(parseArgs(['--check', '1.14.0']).check, '1.14.0')
})

test('claimVersions: занятость выше main, своя ветка не мешает', () => {
  const target = claimVersions({
    projects: {
      tgbridge: {
        baseVersion: '1.13.0',
        ownVersion: '1.12.0',
        occupied: [{ version: '1.14.0', owner: 'ветка `feat/other`' }],
      },
    },
  })
  assert.equal(target.tgbridge.nextVersion, '1.15.0')
})

test('claimTestIds: диапазон начинается после максимума', () => {
  const ids = claimTestIds({ testIds: { baseMax: 143, ownMax: 150, occupied: [{ max: 147 }] } }, 3)
  assert.equal(ids.range, 'T-151…T-153')
  assert.deepEqual(ids.ids, ['T-151', 'T-152', 'T-153'])
})

// --- фикстура 2026-12-07 ---------------------------------------------------

test('случай 2026-12-07: 1.13.0 в main и PR → 1.14.0, а не 1.12.0', (t) => {
  const dir = initRepo(state())
  cleanup(t, dir)
  // PR того дня держал ту же 1.13.0, что и main (коллизия номера).
  branchWith(dir, 'feat/topics', state({ version: '1.13.0', ids: ['T-128', 'T-143', 'T-160'] }))
  // Наша ветка ошибочно ушла назад в 1.12.0 — претендовать на 1.12.0 нельзя.
  branchWith(dir, 'feat/mine', state({ version: '1.12.0' }))

  const { code, out } = run(dir, ['next-version', 'tgbridge'])
  assert.equal(code, 0, out)
  assert.match(out, /в main: 1\.13\.0/)
  assert.match(out, /свободна: 1\.14\.0/)
  assert.doesNotMatch(out, /свободна: 1\.12\.0/)
  assert.doesNotMatch(out, /свободна: 1\.13\.0/)
})

test('три сессии одновременно получают разные версии', (t) => {
  const dir = initRepo(state())
  cleanup(t, dir)
  const claimed = []

  // Первая: спрашивает и занимает (как «претензия» — свой коммит).
  const first = run(dir, ['next-version', 'tgbridge'])
  claimed.push(/свободна: (\d+\.\d+\.\d+)/.exec(first.out)[1])
  branchWith(dir, 'feat/s1', state({ version: claimed[0] }))

  // Вторая: видит незалитую ветку первой.
  toMain(dir)
  const second = run(dir, ['next-version', 'tgbridge'])
  claimed.push(/свободна: (\d+\.\d+\.\d+)/.exec(second.out)[1])
  branchWith(dir, 'feat/s2', state({ version: claimed[1] }))

  // Третья: обе ветки заняты.
  toMain(dir)
  const third = run(dir, ['next-version', 'tgbridge'])
  claimed.push(/свободна: (\d+\.\d+\.\d+)/.exec(third.out)[1])

  assert.deepEqual(claimed, ['1.14.0', '1.15.0', '1.16.0'])
})

test('--check: занята, свободна и регресс дают разные коды', (t) => {
  const dir = initRepo(state())
  cleanup(t, dir)
  branchWith(dir, 'feat/other', state({ version: '1.14.0' }))
  branchWith(dir, 'feat/mine', state({ version: '1.12.0' }))

  const busy = run(dir, ['--check', '1.14.0', 'tgbridge'])
  assert.equal(busy.code, 1, busy.out)
  assert.match(busy.out, /занята/)
  assert.match(busy.out, /ветка `feat\/other`/)

  const free = run(dir, ['--check', '1.16.0', 'tgbridge'])
  assert.equal(free.code, 0, free.out)
  assert.match(free.out, /свободна/)

  const regression = run(dir, ['--check', '1.13.0', 'tgbridge'])
  assert.equal(regression.code, 1, regression.out)
  assert.match(regression.out, /уже в main/)
})

test('T-ID: главный максимум из main и веток, диапазон свободен', (t) => {
  const dir = initRepo(state({ ids: ['T-128', 'T-183'] }))
  cleanup(t, dir)
  branchWith(dir, 'feat/other', state({ ids: ['T-128', 'T-183', 'T-186'] }))

  const { code, out } = run(dir, ['next-test-ids', '--count', '3'])
  assert.equal(code, 0, out)
  assert.match(out, /максимум занятых: T-186/)
  assert.match(out, /T-187…T-189/)
})

test('--json отдаёт версию и предупреждения', (t) => {
  const dir = initRepo(state())
  cleanup(t, dir)
  branchWith(dir, 'feat/other', state({ version: '1.14.0' }))
  branchWith(dir, 'feat/mine', state())

  const { code, out } = run(dir, ['next-version', 'tgbridge', '--json'])
  assert.equal(code, 0, out)
  const report = JSON.parse(out)
  assert.equal(report.ok, true)
  assert.equal(report.projects.tgbridge.nextVersion, '1.15.0')
  assert.equal(report.projects.tgbridge.occupied[0].owner, 'ветка `feat/other`')
})

test('открытый PR занимает версию (GitHub API подменён)', async (t) => {
  const dir = initRepo(state())
  cleanup(t, dir)
  git(dir, 'remote', 'add', 'origin', 'https://github.com/test/stratum.git')
  branchWith(dir, 'feat/mine', state())

  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/repos/test/stratum/pulls')) {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify([{ number: 7, head: { ref: 'feat/other', sha: 'abc123' } }]))
      return
    }
    if (req.url.startsWith('/repos/test/stratum/contents/projects/tgbridge/package.json')) {
      res.setHeader('content-type', 'application/vnd.github.raw')
      res.end(JSON.stringify({ version: '1.15.0' }))
      return
    }
    if (req.url.startsWith('/repos/test/stratum/contents/docs/tgbridge-test-plan.md')) {
      res.setHeader('content-type', 'application/vnd.github.raw')
      res.end(plan(['T-128', 'T-143']))
      return
    }
    res.statusCode = 404
    res.end('')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const api = 'http://127.0.0.1:' + server.address().port

  const { code, out } = await runAsync(dir, ['next-version', 'tgbridge', '--network'], {
    GH_TOKEN: 'test-token', GITHUB_API_URL: api,
  })
  assert.equal(code, 0, out)
  assert.match(out, /PR #7 \(`feat\/other`\) 1\.15\.0/)
  assert.match(out, /свободна: 1\.16\.0/)
})
