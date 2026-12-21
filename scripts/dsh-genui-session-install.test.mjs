import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, lstatSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SCRIPTS = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(SCRIPTS, 'dsh-genui-session-install.mjs')

test('dsh-genui-session-install: apply добавляет dependency/bundle/симлинк, rollback убирает', () => {
  const t = mkdtempSync(join(tmpdir(), 'genui-install-'))
  try {
    const repo = join(t, 'repo')
    const src = join(repo, 'infra', 'dsh-genui-session')
    const profile = join(t, 'profiles', 'web')
    const backup = join(t, 'backups')
    mkdirSync(src, { recursive: true })
    mkdirSync(join(profile, 'node_modules', '@stratum'), { recursive: true })
    writeFileSync(join(src, 'package.json'), JSON.stringify({ name: '@stratum/genui-session', version: '0.1.0' }, null, 2) + '\n')
    writeFileSync(join(profile, 'package.json'), JSON.stringify({
      name: 'web',
      private: true,
      dependencies: { '@stratum/spiral-home': 'link:/workspace/infra/spiral-home' },
      dsh: { profile: { bundles: ['@stratum/spiral-home'] } },
    }, null, 2) + '\n')
    const env = {
      ...process.env,
      DSH_PROFILE_DIR: profile,
      BACKUP_ROOT: backup,
      DSH_REPO_ROOT: repo,
      DSH_INSTALL_NO_PNPM: '1',
      DSH_INSTALL_NO_DUMP: '1',
    }
    execFileSync(process.execPath, [SCRIPT, '--apply', 'test-stamp'], { env, encoding: 'utf8' })
    const m = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
    assert.equal(m.dependencies['@stratum/genui-session'], `link:${src}`)
    assert.equal(m.dsh.profile.bundles.includes('@stratum/genui-session'), true)
    assert.equal(lstatSync(join(profile, 'node_modules', '@stratum', 'genui-session')).isSymbolicLink(), true)
    assert.equal(existsSync(join(backup, 'test-stamp-genui-session', 'package.json')), true)

    execFileSync(process.execPath, [SCRIPT, '--rollback', 'test-stamp'], { env, encoding: 'utf8' })
    const back = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
    assert.equal(back.dependencies['@stratum/genui-session'], undefined)
    assert.equal(back.dsh.profile.bundles.includes('@stratum/genui-session'), false)
    assert.equal(existsSync(join(profile, 'node_modules', '@stratum', 'genui-session')), false)
  } finally {
    rmSync(t, { recursive: true, force: true })
  }
})

test('dsh-genui-session-install: существующий симлинк восстанавливается, повторный apply идемпотентен', () => {
  const t = mkdtempSync(join(tmpdir(), 'genui-install2-'))
  try {
    const repo = join(t, 'repo')
    const src = join(repo, 'infra', 'dsh-genui-session')
    const old = join(t, 'old-src')
    const profile = join(t, 'profiles', 'web')
    const backup = join(t, 'backups')
    mkdirSync(src, { recursive: true })
    mkdirSync(old, { recursive: true })
    mkdirSync(join(profile, 'node_modules', '@stratum'), { recursive: true })
    writeFileSync(join(src, 'package.json'), JSON.stringify({ name: '@stratum/genui-session', version: '0.1.0' }) + '\n')
    writeFileSync(join(profile, 'package.json'), JSON.stringify({ name: 'web', dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2) + '\n')
    symlinkSync(old, join(profile, 'node_modules', '@stratum', 'genui-session'))
    const env = { ...process.env, DSH_PROFILE_DIR: profile, BACKUP_ROOT: backup, DSH_REPO_ROOT: repo, DSH_INSTALL_NO_PNPM: '1', DSH_INSTALL_NO_DUMP: '1' }
    execFileSync(process.execPath, [SCRIPT, '--apply', 's1'], { env, encoding: 'utf8' })
    execFileSync(process.execPath, [SCRIPT, '--apply', 's1'], { env, encoding: 'utf8' })
    execFileSync(process.execPath, [SCRIPT, '--rollback', 's1'], { env, encoding: 'utf8' })
    assert.equal(existsSync(join(profile, 'node_modules', '@stratum', 'genui-session')), true)
  } finally {
    rmSync(t, { recursive: true, force: true })
  }
})
