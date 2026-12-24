/**
 * @file scripts/gh-pr.test.mjs
 * @role Тесты `gh-pr.mjs --update`: rebase на свежий origin/main с force-with-lease,
 *       отказ на конфликте (код 1, список файлов, без пуша), «база свежая».
 *
 * Фикстура — bare-репозиторий «origin» и два клона: рабочий (ветка) и соседний
 * (main ушёл вперёд). Сети и токена нет; пуши идут в локальный origin.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'gh-pr.mjs')

function sh(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commit(cwd, file, content, message) {
  mkdirSync(dirname(join(cwd, file)), { recursive: true })
  writeFileSync(join(cwd, file), content)
  sh(cwd, 'add', '-A')
  sh(cwd, 'commit', '-qm', message)
}

const CARD_X = '---\ntopic: t\nbranch: feat/x\nworktree: .worktrees/x\npr: —\nstatus: в работе\ndate: 2026-01-01\nguards: логик 1, навигатор 1, методист 1\n---\n# x\n## Цель и контракт\nЦель: t. Контракт: готово.\n## Проверки\n- ok\n## Сомнения\n- нет\n## Публикация\nabc1234\n## Дифф\n- a.txt\n- приёмка: 2 вопроса, написаны до кода.\nПростыми словами: готово.'

function clone(cwd, from, name) {
  sh(cwd, 'clone', '-q', from, name)
  const dir = join(cwd, name)
  sh(dir, 'config', 'user.email', 'test@example.com')
  sh(dir, 'config', 'user.name', 'gh-pr test')
  return dir
}

function run(cwd, args = [], env = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd, encoding: 'utf8',
    env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '', ...env },
  })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

function setGuards(cwd, value) {
  const file = join(cwd, 'docs/sessions/2026-01-01-x.md')
  const text = readFileSync(file, 'utf8').replace(/^guards:.*$/m, 'guards: ' + value)
  writeFileSync(file, text)
  sh(cwd, 'commit', '-qam', 'docs: guards ' + value)
}

async function runAsync(cwd, args = [], env = {}) {
  const { execFile } = await import('node:child_process')
  const res = await new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], {
      cwd, encoding: 'utf8',
      env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '', ...env },
    }, (error, stdout, stderr) => resolve({
      code: error ? (error.code ?? 1) : 0, out: stdout || '', err: stderr || '',
    }))
  })
  return res
}

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'gh-pr-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const bare = join(root, 'origin.git')
  sh(root, 'init', '-q', '--bare', bare)

  const seed = clone(root, bare, 'seed')
  sh(seed, 'checkout', '-q', '-b', 'main')
  commit(seed, 'README.md', '# base\n', 'main: base')
  sh(seed, 'push', '-q', '-u', 'origin', 'main')

  const work = clone(root, bare, 'work')
  sh(work, 'checkout', '-q', '-B', 'main', 'origin/main')
  sh(work, 'checkout', '-q', '-b', 'feat/x')
  commit(work, 'feat.txt', 'feature\n', 'feat: work')
  commit(work, 'docs/sessions/2026-01-01-x.md', CARD_X, 'docs: session card')
  sh(work, 'push', '-q', '-u', 'origin', 'feat/x')

  const other = clone(root, bare, 'other')
  sh(other, 'checkout', '-q', '-B', 'main', 'origin/main')
  return { root, bare, work, other }
}

test('--update: rebase на свежий origin/main и force-with-lease', (t) => {
  const { bare, work, other } = setup(t)
  commit(other, 'main.txt', 'main moved\n', 'main: move')
  sh(other, 'push', '-q', 'origin', 'main')

  const { code, out } = run(work, ['--update', '--no-auto'])
  assert.equal(code, 0, out)
  assert.match(out, /rebase прошёл/)
  assert.match(out, /push --force-with-lease: ok/)
  // Ветка теперь содержит main, а origin получил перебазированную голову.
  assert.equal(sh(work, 'merge-base', '--is-ancestor', 'origin/main', 'HEAD'), '')
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), sh(work, 'rev-parse', 'HEAD'))
})

test('--update: база свежая — rebase не нужен, push не делается', (t) => {
  const { bare, work } = setup(t)
  const head = sh(bare, 'rev-parse', 'feat/x')
  const { code, out } = run(work, ['--update', '--no-auto'])
  assert.equal(code, 0, out)
  assert.match(out, /база свежая — rebase не нужен/)
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), head)
})

test('--update: конфликт — код 1, список файлов, origin не тронут', (t) => {
  const { bare, work, other } = setup(t)
  // Обе стороны правят один файл.
  commit(other, 'README.md', '# main version\n', 'main: same file')
  sh(other, 'push', '-q', 'origin', 'main')
  commit(work, 'README.md', '# branch version\n', 'feat: same file')
  sh(work, 'push', '-q', 'origin', 'feat/x')
  const before = sh(bare, 'rev-parse', 'feat/x')

  const { code, out, err } = run(work, ['--update', '--no-auto'])
  assert.equal(code, 1, out + err)
  assert.match(err, /конфликт rebase/)
  assert.match(err, /README\.md/)
  // Ни пуша, ни мержа: origin на прежнем коммите, дерево чистое (rebase отменён).
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), before)
  assert.equal(sh(work, 'status', '--porcelain'), '')
})

test('--update: конфликт сгенерированного снимка разрешается автоматически', (t) => {
  const { work, other } = setup(t)
  commit(other, 'scripts/sessions-index.mjs', 'import { writeFileSync } from "node:fs"\nwriteFileSync("docs/sessions/active.md", "sessions: v1\\n")\n', 'main: snapshot script')
  commit(other, 'docs/sessions/active.md', 'sessions: v1\n', 'main: sessions snapshot')
  sh(other, 'push', '-q', 'origin', 'main')
  commit(work, 'docs/sessions/active.md', 'sessions: branch\n', 'feat: branch snapshot')
  sh(work, 'push', '-q', 'origin', 'feat/x')
  const { code, out, err } = run(work, ['--update', '--no-auto'])
  assert.equal(code, 0, out + err)
  assert.match(out, /конфликт снимков после rebase разрешён/)
  assert.match(out, /снимки после rebase свежие/)
  assert.equal(sh(work, 'status', '--porcelain'), '')
  assert.equal(readFileSync(join(work, 'docs/sessions/active.md'), 'utf8'), 'sessions: v1\n')
})

test('--update: после rebase пересобирает и коммитит снимки', (t) => {
  const { bare, work, other } = setup(t)
  const snapshotScripts = {
    'scripts/sessions-index.mjs': "import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'\nmkdirSync('docs/sessions', { recursive: true })\nwriteFileSync('docs/sessions/active.md', 'sessions: ' + readFileSync('sessions.txt', 'utf8').trim() + '\\n')\n",
    'scripts/releases.mjs': "import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'\nmkdirSync('docs/portal', { recursive: true })\nwriteFileSync('docs/portal/releases.json', JSON.stringify({ release: readFileSync('release.txt', 'utf8').trim() }, null, 2) + '\\n')\n",
    'scripts/inventory.mjs': "import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'\nmkdirSync('docs/recon', { recursive: true })\nconst value = readFileSync('inventory.txt', 'utf8').trim()\nwriteFileSync('docs/recon/inventory.json', JSON.stringify({ inventory: value }, null, 2) + '\\n')\nwriteFileSync('docs/recon/inventory-report.md', '# Inventory\\n\\n' + value + '\\n')\n",
    'scripts/maps-sync.mjs': "import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'\nmkdirSync('docs/scripts', { recursive: true })\nwriteFileSync('docs/scripts/registry.json', JSON.stringify({ scripts: readFileSync('registry.txt', 'utf8').trim() }, null, 2) + '\\n')\n",
  }
  for (const [file, content] of Object.entries(snapshotScripts)) {
    commit(other, file, content, 'main: snapshot script')
  }
  commit(other, 'sessions.txt', 'v1\n', 'main: sessions input')
  commit(other, 'release.txt', 'v1\n', 'main: release input')
  commit(other, 'inventory.txt', 'v1\n', 'main: inventory input')
  commit(other, 'registry.txt', 'v1\n', 'main: registry input')
  commit(other, 'docs/sessions/active.md', 'sessions: v1\n', 'main: sessions snapshot')
  commit(other, 'docs/portal/releases.json', '{"release":"v1"}\n', 'main: releases snapshot')
  commit(other, 'docs/recon/inventory.json', '{"inventory":"v1"}\n', 'main: inventory snapshot')
  commit(other, 'docs/scripts/registry.json', '{"scripts":"v1"}\n', 'main: registry snapshot')
  commit(other, 'docs/recon/inventory-report.md', '# Inventory\n\nv1\n', 'main: inventory report')
  sh(other, 'push', '-q', 'origin', 'main')

  // Ветка встаёт на свежий main со скриптами, затем main меняет входы снимков.
  sh(work, 'fetch', '-q', 'origin')
  sh(work, 'rebase', '-q', 'origin/main')
  sh(work, 'push', '-q', '--force-with-lease', 'origin', 'feat/x')
  commit(other, 'sessions.txt', 'v2\n', 'main: sessions input v2')
  commit(other, 'release.txt', 'v2\n', 'main: release input v2')
  commit(other, 'inventory.txt', 'v2\n', 'main: inventory input v2')
  commit(other, 'registry.txt', 'v2\n', 'main: registry input v2')
  sh(other, 'push', '-q', 'origin', 'main')

  const sub = join(work, 'sub')
  mkdirSync(sub, { recursive: true })
  const { code, out, err } = run(sub, ['--update', '--no-auto'])
  assert.equal(code, 0, out + err)
  assert.match(out, /rebase прошёл/)
  assert.match(out, /снимки после rebase обновлены/)
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), sh(work, 'rev-parse', 'HEAD'))
  assert.equal(sh(work, 'status', '--porcelain'), '')
  assert.match(readFileSync(join(work, 'docs/sessions/active.md'), 'utf8'), /sessions: v2/)
  assert.match(readFileSync(join(work, 'docs/portal/releases.json'), 'utf8'), /"release": "v2"/)
  assert.match(readFileSync(join(work, 'docs/recon/inventory.json'), 'utf8'), /"inventory": "v2"/)
  assert.match(readFileSync(join(work, 'docs/recon/inventory-report.md'), 'utf8'), /v2/)
  assert.match(readFileSync(join(work, 'docs/scripts/registry.json'), 'utf8'), /"scripts": "v2"/)
})

test('--update: падение снимка — код 1, origin не тронут', (t) => {
  const { bare, work, other } = setup(t)
  commit(work, 'scripts/releases.mjs', 'process.exit(1)\n', 'feat: broken snapshot script')
  sh(work, 'push', '-q', 'origin', 'feat/x')
  commit(other, 'main.txt', 'main moved\n', 'main: move')
  sh(other, 'push', '-q', 'origin', 'main')
  const before = sh(bare, 'rev-parse', 'feat/x')
  const { code, out, err } = run(work, ['--update', '--no-auto'])
  assert.equal(code, 1, out + err)
  assert.match(err, /снимок после rebase не обновлён/)
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), before, 'origin не тронут')
})

// --- обсуждения PR не теряются ---------------------------------------------

async function withApi(t, calls) {
  const http = await import('node:http')
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/repos/test/stratum/pulls?state=closed')) {
      calls.push('closed')
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify([{ number: 9, html_url: 'https://github.com/test/stratum/pull/9' }]))
      return
    }
    if (req.url === '/repos/test/stratum/pulls' && req.method === 'POST') {
      calls.push('create')
      res.statusCode = 201
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ number: 10, html_url: 'https://github.com/test/stratum/pull/10', node_id: 'x' }))
      return
    }
    res.statusCode = 404
    res.end('')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}

function token(work) {
  mkdirSync(join(work, 'secrets'), { recursive: true })
  writeFileSync(join(work, 'secrets', 'gh-token'), 'test-token\n')
}

test('закрытый PR на ветке: не пересоздаётся без --recreate', async (t) => {
  const { work } = setup(t)
  token(work)
  const calls = []
  const api = await withApi(t, calls)
  const { code, out, err } = await runAsync(work, ['--no-auto'], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(code, 1, out + err)
  assert.match(err, /закрытый PR #9/)
  assert.match(err, /не теряются/)
  assert.deepEqual(calls, ['closed'], 'PR не создаётся')
})

test('--recreate: пересоздаёт осознанно и предупреждает о старом PR', async (t) => {
  const { work } = setup(t)
  token(work)
  const calls = []
  const api = await withApi(t, calls)
  const { code, out } = await runAsync(work, ['--no-auto', '--recreate'], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(code, 0, out)
  assert.match(out, /закрытый PR #9/)
  assert.match(out, /PR #10/)
  assert.deepEqual(calls, ['closed', 'create'])
})

// --- --update: решение по mergeable_state и --wait ---------------------------

/** API с открытым PR, авто-мержем и check-runs; состояния задаёт options. */
async function withPrApi(t, options = {}) {
  const http = await import('node:http')
  const calls = []
  let checks = 0
  const server = http.createServer((req, res) => {
    const json = (code, body) => {
      res.statusCode = code
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(body))
    }
    if (req.url.startsWith('/repos/test/stratum/pulls?state=open')) {
      calls.push('open')
      if (options.failPulls) return json(500, { message: 'boom' })
      return json(200, [{
        number: 11,
        html_url: 'https://github.com/test/stratum/pull/11',
        node_id: 'node-11',
        mergeable_state: options.mergeable_state || 'clean',
      }])
    }
    if (req.url === '/graphql') {
      calls.push('auto')
      return json(200, { data: { enablePullRequestAutoMerge: { pullRequest: { number: 11, url: 'x' } } } })
    }
    if (req.url.includes('/check-runs')) {
      checks += 1
      calls.push('checks')
      const pending = options.pendingOnce && checks === 1
      return json(200, {
        check_runs: [{
          name: 'verify',
          status: pending ? 'in_progress' : 'completed',
          conclusion: pending ? null : (options.checks === 'red' ? 'failure' : 'success'),
        }],
      })
    }
    res.statusCode = 404
    res.end('')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return { api: 'http://127.0.0.1:' + server.address().port, calls }
}

function updateEnv(api) {
  return { GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api, GH_PR_POLL_MS: '20' }
}

test('--update: mergeable_state=clean — rebase не делается, push нет', async (t) => {
  const { bare, work, other } = setup(t)
  commit(other, 'main.txt', 'main moved\n', 'main: move')
  sh(other, 'push', '-q', 'origin', 'main')
  const head = sh(bare, 'rev-parse', 'feat/x')
  token(work)
  const { api } = await withPrApi(t, { mergeable_state: 'clean' })

  const { code, out } = await runAsync(work, ['--update', '--no-auto'], updateEnv(api))
  assert.equal(code, 0, out)
  assert.match(out, /mergeable_state: clean/)
  assert.match(out, /база свежая — rebase не нужен/)
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), head, 'origin не тронут')
})

test('--update: mergeable_state=behind — rebase и force-with-lease', async (t) => {
  const { bare, work, other } = setup(t)
  commit(other, 'main.txt', 'main moved\n', 'main: move')
  sh(other, 'push', '-q', 'origin', 'main')
  token(work)
  const { api } = await withPrApi(t, { mergeable_state: 'behind' })

  const { code, out } = await runAsync(work, ['--update', '--no-auto'], updateEnv(api))
  assert.equal(code, 0, out)
  assert.match(out, /mergeable_state: behind/)
  assert.match(out, /rebase прошёл/)
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), sh(work, 'rev-parse', 'HEAD'))
})

test('--wait: ждёт проверки и возвращает 0, когда они зелёные', async (t) => {
  const { work } = setup(t)
  token(work)
  const { api, calls } = await withPrApi(t, { pendingOnce: true })

  const { code, out } = await runAsync(work, ['--update', '--wait', '--no-auto'], updateEnv(api))
  assert.equal(code, 0, out)
  assert.match(out, /проверки зелёные/)
  assert.equal(calls.filter((call) => call === 'checks').length >= 2, true, 'опрос повторился')
})

test('--wait: красная проверка — код 1', async (t) => {
  const { work } = setup(t)
  token(work)
  const { api } = await withPrApi(t, { checks: 'red' })

  const { code, err } = await runAsync(work, ['--update', '--wait', '--no-auto'], updateEnv(api))
  assert.equal(code, 1)
  assert.match(err, /проверки красные/)
})

test('--update: mergeable_state=dirty — решение по ancestry, а не «свежая»', async (t) => {
  const { bare, work, other } = setup(t)
  commit(other, 'main.txt', 'main moved\n', 'main: move')
  sh(other, 'push', '-q', 'origin', 'main')
  token(work)
  const { api } = await withPrApi(t, { mergeable_state: 'dirty' })

  const { code, out } = await runAsync(work, ['--update', '--no-auto'], updateEnv(api))
  assert.equal(code, 0, out)
  assert.match(out, /mergeable_state: dirty — решаю по ancestry/)
  assert.match(out, /rebase прошёл/)
  assert.equal(sh(bare, 'rev-parse', 'feat/x'), sh(work, 'rev-parse', 'HEAD'))
})

test('--update: ошибка API не выдаёт себя за «PR нет»', async (t) => {
  const { work, other } = setup(t)
  commit(other, 'main.txt', 'main moved\n', 'main: move')
  sh(other, 'push', '-q', 'origin', 'main')
  token(work)
  const { api } = await withPrApi(t, { failPulls: true })

  const { code, out } = await runAsync(work, ['--update', '--no-auto'], updateEnv(api))
  assert.equal(code, 0, out)
  assert.match(out, /не смог прочитать открытый PR \(API\)/)
  assert.match(out, /rebase прошёл/, 'ancestry остаётся запасным путём')
  assert.doesNotMatch(out, /открытого PR на ветке нет/)
})

// --- аргументы: неизвестный флаг не должен открывать PR (инцидент 09.12) ---

test('--help печатает подсказку и ничего не делает', async (t) => {
  const { work } = setup(t)
  const { code, out, err } = await runAsync(work, ['--help'])
  assert.equal(code, 0, err)
  assert.match(out, /использование: node scripts\/gh-pr\.mjs/)
  assert.match(out, /--update \[--wait\]/)
  assert.doesNotMatch(out, /PR #/, 'никакого PR по --help')
})

test('неизвестный флаг — код 2 и подсказка, PR не открывается', async (t) => {
  const { work } = setup(t)
  const { code, err } = await runAsync(work, ['--status'])
  assert.equal(code, 2)
  assert.match(err, /неизвестный аргумент: --status/)
  assert.match(err, /использование: node scripts\/gh-pr\.mjs/)
})

test('guards: ветка отстала от main — PR не создаётся', async (t) => {
  const { work, other } = setup(t)
  token(work)
  commit(other, 'main.txt', 'x\n', 'main: move')
  sh(other, 'push', '-q', 'origin', 'main')
  sh(work, 'fetch', '-q', 'origin')
  const calls = []
  const api = await withApi(t, calls)
  const { code, err } = await runAsync(work, ['--no-auto', '--recreate'], { GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api })
  assert.equal(code, 1, err)
  assert.match(err, /отстала от origin\/main/)
})

test('guards: карточка без скелета — PR не создаётся', async (t) => {
  const { work, bare } = setup(t)
  token(work)
  writeFileSync(join(work, 'docs/sessions/2026-01-01-x.md'), '---\ntopic: t\nbranch: feat/x\nworktree: .worktrees/x\ndate: 2026-01-01\nguards: логик 1, навигатор 1, методист 1\n---\n# x\n')
  sh(work, 'commit', '-qam', 'docs: bare card')
  const calls = []
  const api = await withApi(t, calls)
  const { code, err } = await runAsync(work, ['--no-auto', '--recreate'], { GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api })
  assert.equal(code, 1, err)
  assert.match(err, /нет раздела|Сомнения|Проверки/)
})

test('guards: pending в карточке — PR не создаётся', async (t) => {
  const { work } = setup(t)
  token(work)
  setGuards(work, 'pending')
  const calls = []
  const api = await withApi(t, calls)
  const { code, err } = await runAsync(work, ['--no-auto', '--recreate'], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(code, 1, err)
  assert.match(err, /guards: pending/)
  assert.deepEqual(calls, ['closed'], 'POST /pulls не выполняется')
})

/** Карточка с путём к носителю приёмки: `carrier` — путь, `line` — остальное. */
function setAcceptance(cwd, carrier) {
  const file = join(cwd, 'docs/sessions/2026-01-01-x.md')
  const text = readFileSync(file, 'utf8').replace(
    /^- приёмка:.*$/m,
    `- приёмка: 2 вопроса, носитель — \`${carrier}\`, написаны до кода.`,
  )
  writeFileSync(file, text)
  sh(cwd, 'commit', '-qam', 'docs: acceptance carrier')
  sh(cwd, 'push', '-qf', 'origin', 'feat/x')
}

test('приёмка: названный носитель отсутствует — PR не создаётся', async (t) => {
  const { work } = setup(t)
  token(work)
  setAcceptance(work, 'inbox/acceptance/2026-01-01-gone.md')
  const calls = []
  const api = await withApi(t, calls)
  const { code, err } = await runAsync(work, ['--no-auto', '--recreate'], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(code, 1, err)
  assert.match(err, /носитель приёмки не найден/)
  assert.deepEqual(calls, ['closed'], 'PR не создаётся')
})

test('приёмка: носитель есть — PR создаётся', async (t) => {
  const { work } = setup(t)
  token(work)
  mkdirSync(join(work, 'inbox', 'acceptance'), { recursive: true })
  const carrier = join(work, 'inbox', 'acceptance', '2026-01-01-ok.md')
  writeFileSync(carrier, '# приёмка\n')
  utimesSync(carrier, new Date('2020-01-01T00:00:00Z'), new Date('2020-01-01T00:00:00Z'))
  setAcceptance(work, 'inbox/acceptance/2026-01-01-ok.md')
  const calls = []
  const api = await withApi(t, calls)
  const { code, out } = await runAsync(work, ['--no-auto', '--recreate'], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(code, 0, out)
  assert.match(out, /PR #10/)
})

test('guards: обход без причины в теле PR — отказ', async (t) => {
  const { work } = setup(t)
  token(work)
  setGuards(work, 'pending')
  const calls = []
  const api = await withApi(t, calls)
  const { code, err } = await runAsync(work, ['--no-auto', '--recreate', '--allow-no-guards=проверка парсера'], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(code, 1, err)
  assert.match(err, /не найдена в теле PR/)
  assert.deepEqual(calls, ['closed'], 'PR не создаётся')
})

/** Меняет поле branch в фикстурной карточке и коммиттит. */
function setBranch(cwd, value) {
  const file = join(cwd, 'docs/sessions/2026-01-01-x.md')
  const text = readFileSync(file, 'utf8').replace(/^branch:.*$/m, 'branch: ' + value)
  writeFileSync(file, text)
  sh(cwd, 'commit', '-qam', 'docs: branch ' + value)
  sh(cwd, 'push', '-qf', 'origin', 'feat/x')
}

test('guards: две ветки в карточке — отказ, с причиной в теле PR — пропуск', async (t) => {
  const { work } = setup(t)
  token(work)
  setBranch(work, 'feat/x + feat/y')
  const calls = []
  const api = await withApi(t, calls)
  const blocked = await runAsync(work, ['--no-auto', '--recreate'], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(blocked.code, 1, blocked.err)
  assert.match(blocked.err, /в поле branch: 2 ветки/)
  assert.match(blocked.err, /оставьте одну активную/)
  const reason = 'шесть PR одной сессии по просьбе владельца'
  const passed = await runAsync(work, ['--no-auto', '--recreate', `--multi-branch=${reason}`, '--body', `работа: ${reason}`], {
    GH_PR_SLUG: 'test/stratum', GITHUB_API_URL: api,
  })
  assert.equal(passed.code, 0, passed.out + passed.err)
  assert.match(passed.out, /в поле branch: 2 ветки/)
})

test('--update дописывает маркеры обхода и обновляет ветку при behind', () => {
  const src = readFileSync(new URL('./gh-pr.mjs', import.meta.url), 'utf8')
  assert.match(src, /async function syncBypassMarkers/, 'маркеры в теле PR — через функцию')
  assert.match(src, /await syncBypassMarkers\(pr\)/, 'вызывается в update-флоу')
  assert.match(src, /autoUpdate: true/, 'ожидание проверок умеет обновить ветку')
  assert.match(src, /mergeable_state === 'behind'/, 'реагирует именно на behind')
})

test('gh-pr: предполётный гейт краснеет на упавшем шаге и обходится только с причиной', async () => {
  const { preflightVerdict } = await import('./lib/preflight-gate.mjs')
  const red = preflightVerdict({ ok: false, steps: [{ name: 'карточки сессий', ok: false }, { name: 'живые ссылки', ok: true }] })
  assert.equal(red.ok, false)
  assert.deepEqual(red.failed, ['карточки сессий'], 'в отказе — только упавший шаг')

  assert.deepEqual(preflightVerdict({ ok: true, steps: [{ name: 'a', ok: true }] }), { ok: true, failed: [] })
  assert.equal(preflightVerdict({ ok: true, steps: [] }).ok, false, 'пустой прогон — не «зелёный»')
  assert.equal(preflightVerdict(null).ok, false)

  const src = readFileSync(new URL('./gh-pr.mjs', import.meta.url), 'utf8')
  assert.match(src, /function guardPreflight\(dirty\)/, 'решение вынесено в функцию и получает снимок дерева')
  assert.match(src, /if \(!guardPreflight\(treeDirty\)\) process\.exit\(1\)/, 'и вызывается в create-флоу с снимком дерева')
  assert.match(src, /--untracked-files=no/, 'снимок берётся до пересборки индекса и не гонится за мусором')
  assert.match(src, /preflight-bypass:/, 'обход — маркером строки, а не подстрокой')
  assert.match(src, /--allow-no-preflight/, 'обход только явным флагом с причиной')
  assert.match(src, /guardPreflight as preflightDecision/, 'решение берётся из lib, а не живёт в CLI')
  assert.match(src, /preflightDecision\(\{ dirty, files, body, bypass, runPreflight \}\)/, 'свой слой прогоняется настоящим pr-ready со скоупом own (он внутри lib)')
  assert.match(src, /runPreflight\(\{ scope: 'repo'/, 'витрина — тот же pr-ready в мягком режиме')
  assert.match(src, /soft: true/, 'чужое не блокирует PR')
})

test('гейт перед PR: четыре исхода без git, сети и побочных эффектов', async () => {
  const { guardPreflight } = await import('./lib/preflight-gate.mjs')
  const red = guardPreflight({ runPreflight: () => ({ ok: false, steps: [{ name: 'карточки сессий', ok: false }] }) })
  assert.deepEqual(red, { ok: false, kind: 'red', failed: ['карточки сессий'] }, 'красный свой слой')

  const dirty = guardPreflight({ dirty: ' M docs/backlog.md\n?? x', runPreflight: () => { throw new Error('прогон не должен запускаться') } })
  assert.equal(dirty.ok, false)
  assert.equal(dirty.kind, 'dirty', 'грязное дерево судится раньше прогона')
  assert.equal(dirty.lines.length, 2)

  const clean = guardPreflight({ runPreflight: () => ({ ok: true, steps: [{ name: 'карточки сессий', ok: true }] }) })
  assert.equal(clean.ok, true)
  assert.equal(clean.kind, 'clean')

  const marker = 'свой слой красный, чиним отдельно'
  const bypassed = guardPreflight({
    runPreflight: () => ({ ok: false, steps: [{ name: 'живые ссылки', ok: false }] }),
    bypass: marker,
    body: 'тело PR\npreflight-bypass: ' + marker,
  })
  assert.equal(bypassed.ok, true, 'обход с причиной в теле')
  assert.equal(bypassed.kind, 'bypass')
  assert.deepEqual(bypassed.failed, ['живые ссылки'], 'что именно обошли — видно')

  const shortBypass = guardPreflight({
    runPreflight: () => ({ ok: false, steps: [{ name: 'a', ok: false }] }),
    bypass: 'ci',
    body: 'preflight-bypass: ci',
  })
  assert.equal(shortBypass.ok, false, 'причина короче 8 символов не считается')
  const untraced = guardPreflight({
    runPreflight: () => ({ ok: false, steps: [{ name: 'a', ok: false }] }),
    bypass: marker,
    body: 'тело без маркера',
  })
  assert.equal(untraced.ok, false, 'обход без следа в теле не работает')
})

test('gh-pr: флаг обхода предполётных шагов известен парсеру', () => {
  const root = mkdtempSync(join(tmpdir(), 'gh-pr-flag-'))
  const res = spawnSync(process.execPath, [SCRIPT, '--allow-no-preflight=красный снимок релизов'], { cwd: root, encoding: 'utf8' })
  assert.notEqual(res.status, 0)
  assert.match(res.stderr, /не git-репозиторий/, 'парсер флаг знает и доходит до проверки репозитория')
  assert.doesNotMatch(res.stderr, /неизвестный аргумент/, 'флага нет в «неизвестных»')
})
