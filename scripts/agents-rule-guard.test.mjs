import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'agents-rule-guard.mjs')
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const run = (root) => spawnSync(process.execPath, [script, '--root', root, '--base', 'HEAD'], { encoding: 'utf8' })

test('agents-guard: новая строка без ссылки/кода — ошибка', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'agents-guard-'))
  git(root, ['init', '-q']); git(root, ['config', 'user.email', 't@t']); git(root, ['config', 'user.name', 't'])
  writeFileSync(path.join(root, 'AGENTS.md'), '# AGENTS\n\n## Старое\n- старое правило\n')
  git(root, ['add', 'AGENTS.md']); git(root, ['commit', '-qm', 'base'])
  writeFileSync(path.join(root, 'AGENTS.md'), '# AGENTS\n\n## Старое\n- старое правило\n- новое правило без проверки\n')
  const r = run(root)
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stderr, /новое правило без проверки/)
})

test('agents-guard: ссылка или команда пропускают новую строку', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'agents-guard-'))
  git(root, ['init', '-q']); git(root, ['config', 'user.email', 't@t']); git(root, ['config', 'user.name', 't'])
  writeFileSync(path.join(root, 'AGENTS.md'), '# AGENTS\n')
  git(root, ['add', 'AGENTS.md']); git(root, ['commit', '-qm', 'base'])
  writeFileSync(path.join(root, 'AGENTS.md'), '# AGENTS\n\n## Новое\n- правило со ссылкой [docs/x.md](docs/x.md)\n- правило с командой `node scripts/x.mjs`\n')
  const r = run(root)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /все со ссылкой или командой/)
})
