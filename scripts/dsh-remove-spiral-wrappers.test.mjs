import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, lstatSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SCRIPTS = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(SCRIPTS, 'dsh-remove-spiral-wrappers.mjs')
const WRAPPERS = ['@stratum/one-gate', '@stratum/agent-diet', '@stratum/spiral-guards', '@stratum/no-ai-window']

function setup({ withHook = true } = {}) {
  const t = mkdtempSync(join(tmpdir(), 'dsh-remove-wrappers-'))
  const repo = join(t, 'repo')
  const profile = join(t, 'profiles', 'web')
  const backup = join(t, 'backups')
  mkdirSync(join(repo, 'infra', 'spiral-home'), { recursive: true })
  writeFileSync(join(repo, 'infra', 'spiral-home', 'index.js'), withHook ? "ctx.on('agent/pre-step', fn, { prepend: true })\n" : 'export function apply() {}\n')
  mkdirSync(join(profile, 'node_modules', '@stratum'), { recursive: true })
  const deps = { '@stratum/spiral-home': 'link:/workspace/infra/spiral-home', 'dsh-fast': '0.2.33' }
  const bundles = ['@stratum/deferred-tools', '@stratum/spiral-home']
  for (const name of WRAPPERS) {
    deps[name] = `link:/root/.dsh/plugins-live/dsh-${name.split('/')[1]}`
    bundles.push(name)
    const target = join(t, 'plugins-live', `dsh-${name.split('/')[1]}`)
    mkdirSync(target, { recursive: true })
    symlinkSync(target, join(profile, 'node_modules', ...name.split('/')))
  }
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ name: 'web', private: true, dependencies: deps, dsh: { profile: { bundles } } }, null, 2) + '\n')
  const env = {
    ...process.env,
    DSH_PROFILE_DIR: profile,
    BACKUP_ROOT: backup,
    DSH_REPO_ROOT: repo,
    DSH_REMOVE_NO_PNPM: '1',
    DSH_REMOVE_NO_DUMP: '1',
  }
  return { t, repo, profile, backup, env }
}

test('dsh-remove-spiral-wrappers: apply снимает 4 обёртки с бэкапом, rollback возвращает', () => {
  const { t, profile, backup, env } = setup()
  try {
    execFileSync(process.execPath, [SCRIPT, '--apply', 'test-stamp'], { env, encoding: 'utf8' })
    const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
    for (const name of WRAPPERS) {
      assert.equal(manifest.dependencies[name], undefined)
      assert.equal(manifest.dsh.profile.bundles.includes(name), false)
      assert.equal(existsSync(join(profile, 'node_modules', ...name.split('/'))), false)
    }
    assert.equal(manifest.dependencies['@stratum/spiral-home'], 'link:/workspace/infra/spiral-home')
    assert.equal(manifest.dsh.profile.bundles.includes('@stratum/spiral-home'), true)
    assert.equal(existsSync(join(backup, 'test-stamp-wrappers', 'package.json')), true)
    assert.equal(existsSync(join(backup, 'test-stamp-wrappers', 'symlinks.json')), true)

    execFileSync(process.execPath, [SCRIPT, '--rollback', 'test-stamp'], { env, encoding: 'utf8' })
    const restored = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
    for (const name of WRAPPERS) {
      assert.ok(restored.dependencies[name])
      assert.equal(restored.dsh.profile.bundles.includes(name), true)
      assert.equal(lstatSync(join(profile, 'node_modules', ...name.split('/'))).isSymbolicLink(), true)
    }
  } finally {
    rmSync(t, { recursive: true, force: true })
  }
})

test('dsh-remove-spiral-wrappers: без хука в spiral-home отказ и профиль не тронут', () => {
  const { t, profile, env } = setup({ withHook: false })
  try {
    const before = readFileSync(join(profile, 'package.json'), 'utf8')
    const r = spawnSync(process.execPath, [SCRIPT, '--apply', 'test-stamp'], { env, encoding: 'utf8' })
    assert.notEqual(r.status, 0)
    assert.equal(readFileSync(join(profile, 'package.json'), 'utf8'), before)
  } finally {
    rmSync(t, { recursive: true, force: true })
  }
})
