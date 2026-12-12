import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseArgs, parseSpec, registryUrl, downloadUrl,
  summarize, verdictOf, formatTable,
} from './plugin-verify.mjs'

test('parseSpec: простые и скоупленные имена, версия отрезается', () => {
  assert.deepEqual(parseSpec('dsh-fast'), { name: 'dsh-fast', version: null })
  assert.deepEqual(parseSpec('dsh-fast@0.2.33'), { name: 'dsh-fast', version: '0.2.33' })
  assert.deepEqual(parseSpec('@aiwayds/dsh-dcp'), { name: '@aiwayds/dsh-dcp', version: null })
  assert.deepEqual(parseSpec('@aiwayds/dsh-dcp@0.15.0'), { name: '@aiwayds/dsh-dcp', version: '0.15.0' })
  assert.throws(() => parseSpec('@scope'), /неверное имя/)
})

test('адреса реестра кодируют скоуп и слэш', () => {
  assert.equal(registryUrl('@aiwayds/dsh-dcp'), 'https://registry.npmjs.org/%40aiwayds%2Fdsh-dcp')
  assert.equal(registryUrl('dsh-fast'), 'https://registry.npmjs.org/dsh-fast')
  assert.equal(downloadUrl('@scope/pkg'), 'https://api.npmjs.org/downloads/point/last-week/%40scope%2Fpkg')
})

test('parseArgs: имена, флаги, токен; неизвестный флаг — ошибка', () => {
  const { names, opts } = parseArgs(['a', '--json', 'b', '--token', 'x', '--catalog'])
  assert.deepEqual(names, ['a', 'b'])
  assert.equal(opts.json, true)
  assert.equal(opts.catalog, true)
  assert.equal(opts.token, 'x')
  assert.throws(() => parseArgs(['--nope']), /неизвестный флаг/)
})

test('verdictOf: нет пакета, заглушка, микроскопический, нормальный', () => {
  assert.equal(verdictOf({ exists: false }), 'MISSING')
  assert.equal(verdictOf({ exists: true, placeholder: true, downloads: 1000 }), 'PLACEHOLDER')
  assert.equal(verdictOf({ exists: true, placeholder: false, downloads: 29 }), 'TINY')
  assert.equal(verdictOf({ exists: true, placeholder: false, downloads: 1100 }), 'OK')
  assert.equal(verdictOf({ exists: true, placeholder: false, downloads: null }), 'OK')
})

test('summarize: отсутствующий пакет даёт строку MISSING без падений', () => {
  const row = summarize({ name: 'dsh-market', meta: null, downloads: null, repo: null })
  assert.equal(row.exists, false)
  assert.equal(row.verdict, 'MISSING')
  assert.equal(row.version, null)
  assert.equal(row.name, 'dsh-market')
})

test('summarize: версия, дата публикации, звёзды и репозиторий из GitHub', () => {
  const meta = {
    'dist-tags': { latest: '0.3.1' },
    time: { '0.3.1': '2026-12-11T19:20:45.000Z' },
    versions: { '0.3.1': { repository: { url: 'git+https://github.com/zangxx66/dsh-prompt-setting.git' } } },
    description: 'DeepSeek Harness 默认 System Prompt 管理插件',
  }
  const repo = { stargazers_count: 32, pushed_at: '2026-12-11T20:00:00Z', html_url: 'https://github.com/zangxx66/dsh-prompt-setting' }
  const row = summarize({ name: 'dsh-prompt-setting', meta, downloads: 1142, repo })
  assert.equal(row.version, '0.3.1')
  assert.equal(row.published, '2026-12-11')
  assert.equal(row.downloads, 1142)
  assert.equal(row.stars, 32)
  assert.equal(row.pushed, '2026-12-11')
  assert.equal(row.repository, 'https://github.com/zangxx66/dsh-prompt-setting')
  assert.equal(row.verdict, 'OK')
})

test('summarize: заглушка «name reserved» опознаётся, даже если качают', () => {
  const meta = {
    'dist-tags': { latest: '0.0.1' },
    time: { '0.0.1': '2026-09-18T00:00:00Z' },
    versions: { '0.0.1': {} },
    description: 'Dcp - the cinema deliverable - name reserved; first release later',
  }
  const row = summarize({ name: 'dsh-dcp', meta, downloads: 29, repo: null })
  assert.equal(row.placeholder, true)
  assert.equal(row.verdict, 'PLACEHOLDER')
})

test('formatTable: шапка, прочерк для пустых значений, строки по числу записей', () => {
  const rows = [
    { name: 'a', verdict: 'OK', version: '1.0.0', published: '2026-01-01', downloads: 10, stars: 2, pushed: null },
    { name: 'b', verdict: 'MISSING', version: null, published: null, downloads: null, stars: null, pushed: null },
  ]
  const out = formatTable(rows).split('\n')
  assert.equal(out.length, 3)
  assert.match(out[0], /^Пакет/)
  assert.match(out[0], /Загр\.\/нед/)
  assert.match(out[1], /^a\s+OK\s+1\.0\.0/)
  assert.match(out[2], /^b\s+MISSING\s+—\s+—\s+—\s+—\s+—$/)
})
