/**
 * @file scripts/check-branch.test.mjs
 * @role Тесты проверки ветки: фикстура 2026-12-07 (регресс версии, занятые T-ID,
 *       разошедшиеся числа), корректная ветка, свежесть базы и дубли в ветках/PR.
 *
 * Фикстура собирается во временном git-репозитории: main — «сегодняшнее» состояние,
 * ветка — «как было» в день коллизии. GitHub API подменяется локальным сервером
 * (переменная GITHUB_API_URL), сети и токена нет.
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

import { countDocCommands, extractIds, nextPatch, semverCompare } from './check-branch.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-branch.mjs')

// --- сборка фикстуры -------------------------------------------------------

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

function commands(count) {
  return Array.from({ length: count }, (_, i) => 'cmd' + (i + 1))
}

function plan(ids) {
  // Как в настоящем плане: справочная таблица «Опасные тесты» стоит в середине,
  // а разделы с новыми ID идут и до неё, и после.
  const middle = Math.ceil(ids.length / 2)
  const row = (id) => `| ${id} | шаг | ok |`
  return [
    '# План тестов', '',
    '| ID | Шаги | Ожидаемо |', '|---|---|---|',
    ...ids.slice(0, middle).map(row),
    '',
    '## Опасные тесты (только по согласованию)', '',
    '| ID | Почему опасно |', '|---|---|',
    `| ${ids[0]} | справочная строка на уже занятый ID |`,
    '| T-900 | ещё одна ссылка, не тест |',
    '',
    '## Последние разделы', '',
    '| ID | Шаги | Ожидаемо |', '|---|---|---|',
    ...ids.slice(middle).map(row),
    '',
  ].join('\n')
}

function registry(total) {
  return [
    '# Реестр', '', '| ID | Группа | Команд | Статус |', '|---|---|---|---|',
    `| BT-01 | Проект | ${total} | ✅ |`,
    '| BT-02 | ИИ | 0 | ✅ |',
    '| BT-03 | Сервер | 0 | ✅ |',
    '| BT-04 | 360 | 0 | ✅ |',
    '| BT-05 | Справка | 0 | ✅ |',
    '| BT-06 | Прочее | 0 | ✅ |',
    `| **итого** | | **${total} команд** | ✅ |`, '',
  ].join('\n')
}

function bridgeDoc(list) {
  return [
    '# Мост', '', '## Команды', '', '| Команда | Что делает |', '|---|---|',
    ...list.map((name) => `| \`/${name}\` | ${name} |`),
    '', '## Другое', '', '| `/new <имя>` | упоминание команды вне таблицы |', '',
  ].join('\n')
}

function state({ version, codeCount, registryCount, matrixCount, docCount, ids, tests }) {
  const code = commands(codeCount)
  const docs = commands(docCount)
  return {
    'projects/tgbridge/package.json': JSON.stringify({ name: '@stratum/tgbridge', version }, null, 2) + '\n',
    'projects/tgbridge/src/ui.js':
      'const BOT_COMMANDS = [\n' +
      code.map((name) => `  ['${name}', 'Проект · ${name}'],`).join('\n') +
      '\n];\n\nmodule.exports = { BOT_COMMANDS };\n',
    'projects/tgbridge/CHANGELOG.md': `# Changelog\n\n## [${version}] — 2026-12-07\n\nТестов ${tests}.\n`,
    'projects/tgbridge/test/smoke.test.js': "const test = require('node:test');\ntest('ok', () => {});\n",
    'docs/tgbridge-test-plan.md': plan(ids),
    'docs/recon/registry.md': registry(registryCount),
    'docs/recon/matrix.md': `Сходится всё: \`BOT_COMMANDS\` = матрица = ${matrixCount} команд\n`,
    'docs/telegram-bridge.md': bridgeDoc(docs),
  }
}

function initRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'branch-guard-'))
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'branch-guard test')
  writeFiles(dir, files)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'main')
  // Тег релиза: без него checkReleaseTags предупреждает, и «чистая» ветка перестаёт быть чистой.
  const pkg = JSON.parse(files['projects/tgbridge/package.json'] || '{}')
  if (pkg.version) git(dir, 'tag', `tgbridge-v${pkg.version}`)
  return dir
}

function commitOn(dir, branch, files, message) {
  git(dir, 'checkout', '-q', branch)
  writeFiles(dir, files)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', message)
}

function run(dir, args = [], env = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, '--repo', dir, '--base', 'main', ...args], {
    encoding: 'utf8',
    env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '', ...env },
  })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

// Асинхронный запуск нужен там, где в этом же процессе работает подменённый
// GitHub API: spawnSync заблокировал бы цикл событий и сервер не ответил бы.
const execFileAsync = promisify(execFile)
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

const TODAY = {
  version: '1.13.0',
  codeCount: 58,
  registryCount: 58,
  matrixCount: 58,
  docCount: 58,
  ids: ['T-120', 'T-128', 'T-143'],
  tests: 400,
}

// --- юнит-проверки разбора ------------------------------------------------

test('semver: сравнение и следующий патч', () => {
  assert.equal(semverCompare('1.12.0', '1.13.0'), -1)
  assert.equal(semverCompare('1.13.0', '1.13.0'), 0)
  assert.equal(semverCompare('1.14.0', '1.13.0'), 1)
  assert.equal(semverCompare('1.13.0', '1.13.0-rc.1'), 1)
  // Долг 2026-12-08: prerelease — числами, а не лексикографически (rc.10 > rc.9).
  assert.equal(semverCompare('1.13.0-rc.9', '1.13.0-rc.10'), -1)
  assert.equal(semverCompare('1.13.0-rc.10', '1.13.0-rc.9'), 1)
  assert.equal(semverCompare('1.13.0-alpha', '1.13.0-alpha.1'), -1)
  assert.equal(semverCompare('1.13.0-alpha.1', '1.13.0-alpha.beta'), -1)
  assert.equal(semverCompare('1.13.0-beta.11', '1.13.0-rc.1'), -1)
  assert.equal(nextPatch('1.13.0'), '1.13.1')
})

test('T-ID: справочные таблицы не считаются, разделы после них видны', () => {
  const text = plan(['T-1', 'T-2', 'T-3'])
  assert.deepEqual(extractIds(text), ['T-1', 'T-2', 'T-3'])
})

test('число команд: только таблица в разделе «Команды»', () => {
  const text = bridgeDoc(['a', 'b'])
  assert.equal(countDocCommands(text), 2)
})

// --- сегодняшний случай ----------------------------------------------------

test('случай 2026-12-07 падает: версия ниже main, занятые T-ID, разошедшиеся числа', (t) => {
  const dir = initRepo({ ...state(TODAY), 'src/other.js': 'module.exports = 1\n' })
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'feat/topics')
  commitOn(dir, 'feat/topics', {
    ...state({
      version: '1.12.0', codeCount: 58, registryCount: 57, matrixCount: 57,
      docCount: 57, ids: ['T-120', 'T-128', 'T-130', 'T-135', 'T-143'], tests: 402,
    }),
    'projects/tgbridge/src/other.js': 'module.exports = 2\n',
  }, 'feat')

  const { code, out } = run(dir)
  assert.equal(code, 1, 'проверка должна падать на сегодняшнем состоянии')
  assert.match(out, /версия 1\.12\.0 ниже main \(1\.13\.0\)/)
  assert.match(out, /renumber на 1\.13\.1/)
  assert.match(out, /T-130, T-135/)
  assert.match(out, /максимум T-143/)
  assert.match(out, /T-144…T-145/)
  assert.match(out, /команды расходятся/)
})

test('после renumber ветка проходит', (t) => {
  const dir = initRepo(state(TODAY))
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'feat/topics')
  commitOn(dir, 'feat/topics', {
    ...state({
      version: '1.14.0', codeCount: 58, registryCount: 58, matrixCount: 58,
      docCount: 58, ids: ['T-120', 'T-128', 'T-143', 'T-160', 'T-165'], tests: 408,
    }),
    'projects/tgbridge/src/topics.js': 'module.exports = 1\n',
  }, 'feat')

  const { code, out } = run(dir)
  assert.equal(code, 0, out)
  assert.match(out, /версии: tgbridge 1\.14\.0 > 1\.13\.0/)
  assert.match(out, /T-ID: 2 новых, свободны/)
  assert.match(out, /числа: команды 58/)
})

test('тихий режим чист на корректной ветке', (t) => {
  const dir = initRepo(state(TODAY))
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'docs/notes')
  commitOn(dir, 'docs/notes', { 'docs/notes.md': '# заметки\n' }, 'docs')

  const { code, out } = run(dir, ['--quiet'])
  assert.equal(code, 0)
  assert.equal(out.trim(), '', 'без ошибок и предупреждений вывод пуст')
})

test('ветка отстала и правит те же файлы — ошибка со списком пересечений', (t) => {
  const dir = initRepo(state({ ...TODAY, version: '1.11.0' }))
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'feat/late')
  commitOn(dir, 'feat/late', {
    ...state({ ...TODAY, version: '1.12.0' }),
    'projects/tgbridge/src/ui.js': '// feat\n' + state(TODAY)['projects/tgbridge/src/ui.js'],
  }, 'feat')
  git(dir, 'checkout', '-q', 'main')
  commitOn(dir, 'main', {
    ...state(TODAY),
    'projects/tgbridge/src/ui.js': '// main\n' + state(TODAY)['projects/tgbridge/src/ui.js'],
  }, 'main moved')
  git(dir, 'checkout', '-q', 'feat/late')

  const { code, out } = run(dir)
  assert.equal(code, 1, out)
  assert.match(out, /ветка отстала от main на 1 комм\./)
  assert.match(out, /projects\/tgbridge\/src\/ui\.js/)
  assert.match(out, /git rebase main/)
})

test('дубль версии в незапушенной ветке — ошибка с именем ветки', (t) => {
  const dir = initRepo(state(TODAY))
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'feat/other')
  commitOn(dir, 'feat/other', {
    ...state({ ...TODAY, version: '1.14.0' }),
    'projects/tgbridge/src/other.js': 'module.exports = 1\n',
  }, 'other')
  git(dir, 'checkout', '-q', '-b', 'feat/mine', 'main')
  commitOn(dir, 'feat/mine', {
    ...state({ ...TODAY, version: '1.14.0' }),
    'projects/tgbridge/src/mine.js': 'module.exports = 1\n',
  }, 'mine')

  const { code, out } = run(dir)
  assert.equal(code, 1, out)
  assert.match(out, /версия tgbridge 1\.14\.0 уже занята: ветка `feat\/other`/)
})

test('дубль версии в открытом PR — ошибка с номером PR (GitHub API подменён)', async (t) => {
  const dir = initRepo(state(TODAY))
  cleanup(t, dir)
  git(dir, 'remote', 'add', 'origin', 'https://github.com/test/stratum.git')
  git(dir, 'checkout', '-q', '-b', 'feat/mine')
  commitOn(dir, 'feat/mine', {
    ...state({ ...TODAY, version: '1.14.0' }),
    'projects/tgbridge/src/mine.js': 'module.exports = 1\n',
  }, 'mine')

  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/repos/test/stratum/pulls')) {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify([{ number: 7, head: { ref: 'feat/other', sha: 'abc123' } }]))
      return
    }
    if (req.url.startsWith('/repos/test/stratum/contents/')) {
      res.setHeader('content-type', 'application/vnd.github.raw')
      res.end(JSON.stringify({ version: '1.14.0' }))
      return
    }
    res.statusCode = 404
    res.end('')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const api = 'http://127.0.0.1:' + server.address().port

  const { code, out } = await runAsync(dir, ['--network'], { GH_TOKEN: 'test-token', GITHUB_API_URL: api })
  assert.equal(code, 1, out)
  assert.match(out, /PR #7/)
  assert.match(out, /уже занята/)
})

test('detached HEAD (как в CI): имя ветки берётся из --branch', (t) => {
  const dir = initRepo(state(TODAY))
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'feat/mine')
  commitOn(dir, 'feat/mine', {
    ...state({ ...TODAY, version: '1.14.0', tests: 402 }),
    'projects/tgbridge/src/mine.js': 'module.exports = 1\n',
  }, 'mine')
  git(dir, 'checkout', '-q', '--detach', 'HEAD')

  const { code, out } = run(dir, ['--branch', 'feat/mine'])
  assert.equal(code, 0, out)
  assert.match(out, /проверка ветки: feat\/mine против main/)
})

test('--json отдаёт машиночитаемый отчёт', (t) => {
  const dir = initRepo(state(TODAY))
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'feat/mine')
  commitOn(dir, 'feat/mine', {
    ...state({ ...TODAY, version: '1.14.0' }),
    'projects/tgbridge/src/mine.js': 'module.exports = 1\n',
  }, 'mine')

  const { code, out } = run(dir, ['--json'])
  assert.equal(code, 0, out)
  const report = JSON.parse(out)
  assert.equal(report.ok, true)
  assert.equal(report.errors.length, 0)
  assert.ok(report.facts.some((fact) => fact.label === 'числа'))
})

test('пропавший итог матрицы — ошибка, а не тихая строчка', (t) => {
  const dir = initRepo(state(TODAY))
  cleanup(t, dir)
  git(dir, 'checkout', '-q', '-b', 'feat/mine')
  commitOn(dir, 'feat/mine', {
    ...state({ ...TODAY, version: '1.14.0' }),
    'docs/recon/matrix.md': '# Матрица\n\nСтрока с итогом потерялась.\n',
    'projects/tgbridge/src/mine.js': 'module.exports = 1\n',
  }, 'mine')

  const { code, out } = run(dir)
  assert.equal(code, 1, out)
  assert.match(out, /не нашёл матрица/)
})
