import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' })
}

/** Одноразовый репозиторий: git, preflight, карта и один документ. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'preflight-map-'))
  mkdirSync(join(dir, 'docs'), { recursive: true })
  mkdirSync(join(dir, 'scripts'), { recursive: true })
  copyFileSync(join(REPO, 'scripts', 'preflight.sh'), join(dir, 'scripts', 'preflight.sh'))
  copyFileSync(join(REPO, 'scripts', 'knowledge-map.mjs'), join(dir, 'scripts', 'knowledge-map.mjs'))
  writeFileSync(join(dir, 'docs', 'a.md'), '# Документ А\n\n## Зачем\n\nОтвет на вопрос А.\n')
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.email', 'test@example.com'])
  git(dir, ['config', 'user.name', 'test'])
  git(dir, ['add', 'docs/a.md', 'scripts'])
  git(dir, ['commit', '-q', '-m', 'fixture'])
  return dir
}

function preflight(dir) {
  try {
    return { code: 0, out: execFileSync('bash', ['scripts/preflight.sh'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' }) }
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` }
  }
}

test('preflight: документ без строки в карте — красный и говорит, что чинить', () => {
  const dir = fixture()
  // Карта есть, но строки для docs/a.md в ней нет.
  writeFileSync(join(dir, 'docs', 'knowledge-map.md'), '# Карта знаний\n\n<!-- map:start -->\n<!-- map:end -->\n')
  const res = preflight(dir)
  assert.equal(res.code, 1, 'нарушение должно давать код 1')
  assert.match(res.out, /карта знаний разошлась/)
  assert.match(res.out, /knowledge-map\.mjs --write/, 'подсказка, чем чинить')
})

test('preflight: карта сходится — шаг зелёный', () => {
  const dir = fixture()
  execFileSync('node', ['scripts/knowledge-map.mjs', '--write'], { cwd: dir, stdio: 'pipe' })
  const res = preflight(dir)
  assert.match(res.out, /карта сходится: 1 строк на 1 документов/)
})
