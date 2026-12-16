import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

test('dsh-install-plugins: new stamp install, backup copy, strict diff, rollback', () => {
  const t = mkdtempSync(join(tmpdir(), 'dsh-install-'))
  try {
    const root = join(t, 'home')
    const src = join(t, 'infra')
    mkdirSync(join(root, 'plugins-live', 'dsh-demo'), { recursive: true })
    mkdirSync(join(root, 'profiles', 'web'), { recursive: true })
    mkdirSync(join(src, 'dsh-demo'), { recursive: true })
    writeFileSync(join(root, 'plugins-live', 'dsh-demo', 'package.json'), '{"version":"0.1.0"}\n')
    writeFileSync(join(root, 'profiles', 'web', 'package.json'), '{"name":"web"}\n')
    writeFileSync(join(src, 'dsh-demo', 'package.json'), '{"version":"0.2.0"}\n')
    const env = { ...process.env, DSH_ROOT: root, DSH_SRC: src }
    execFileSync('bash', ['scripts/dsh-install-plugins.sh', 'test-stamp', 'dsh-demo'], { env })
    assert.match(readFileSync(join(root, 'plugins-live', 'dsh-demo', 'package.json'), 'utf8'), /0\.2\.0/)
    assert.match(readFileSync(join(root, 'profile-backups', 'test-stamp', 'dsh-demo', 'package.json'), 'utf8'), /0\.1\.0/)
    execFileSync('bash', ['scripts/dsh-install-plugins.sh', '--rollback', 'test-stamp', 'dsh-demo'], { env })
    assert.match(readFileSync(join(root, 'plugins-live', 'dsh-demo', 'package.json'), 'utf8'), /0\.1\.0/)
  } finally {
    rmSync(t, { recursive: true, force: true })
  }
})
