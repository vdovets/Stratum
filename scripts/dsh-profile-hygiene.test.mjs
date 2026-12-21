import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspectProfileText, formatHygieneReport, applyHygiene, rollbackHygiene } from './dsh-profile-hygiene.mjs'

const SECRET = 'test-api-key-123456'

function fixture(extra = '') {
  return `# комментарий
- id: llm-pi-ai
  config:
    providers:
      openrouter:
        apiKey: ${SECRET}
        displayName: OpenRouter
        models:
          - id: good/model-a
            contextWindow: 100000
          - id: good/model-b
            contextWindow: 100000
    modelOverrides: {}
- id: subagent-model-selection-settings
  config:
    enabled: true
    allowedModels:
      - provider: openrouter
        model: good/model-a
      - provider: openrouter
        model: dead/model-x
- id: plugin-market
  name: "@deepseek-ai/dsh-plugin-market"
${extra}`
}

function topProfile() {
  return `- id: llm-pi-ai
  config:
    providers:
      openrouter:
        apiKey: ${SECRET}
        models:
          - id: good/model-a
- id: llm-pi-ai
  config:
    providers:
      openrouter:
        apiKey: ${SECRET}
        models:
          - id: good/model-a
`
}

test('inspectProfileText: находит мёртвые allowedModels и не светит секреты', () => {
  const info = inspectProfileText(fixture())
  assert.equal(info.clean, false)
  assert.equal(info.counts.llmBlocks, 1)
  assert.equal(info.counts.catalogModels, 2)
  assert.equal(info.deadAllowed.length, 1)
  assert.equal(info.deadAllowed[0].model, 'dead/model-x')
  assert.equal(info.deadOverrides.length, 0)
  const report = formatHygieneReport(info)
  assert.match(report, /мёртвых: 1/)
  assert.match(report, /dead\/model-x/)
  assert.doesNotMatch(report, new RegExp(SECRET))
  assert.doesNotMatch(JSON.stringify(info), new RegExp(SECRET))
})

test('inspectProfileText: находит дубли llm-pi-ai и modelOverrides вне каталога', () => {
  const info = inspectProfileText(topProfile())
  assert.deepEqual(info.duplicates, [{ id: 'llm-pi-ai', count: 2 }])
  assert.equal(info.safeToApply, false)
  const withOverride = fixture().replace('    modelOverrides: {}', '    modelOverrides:\n      dead/model-y:\n        contextWindow: 1')
  const ov = inspectProfileText(withOverride)
  assert.equal(ov.deadOverrides.length, 1)
  assert.equal(ov.deadOverrides[0].model, 'dead/model-y')
  assert.equal(ov.safeToApply, true)
})

test('applyHygiene: --confirm → бэкап → маленький дифф → проверка; rollback возвращает', () => {
  const dir = mkdtempSync(join(tmpdir(), 'profile-hygiene-'))
  const profilePath = join(dir, 'cordis.patch.yml')
  const backupRoot = join(dir, 'backups')
  writeFileSync(profilePath, fixture())
  const noConfirm = applyHygiene({ profilePath, stamp: 't1', backupRoot, confirm: false })
  assert.equal(noConfirm.ok, false)
  assert.match(noConfirm.error, /--confirm/)
  assert.equal(readFileSync(profilePath, 'utf8'), fixture())
  const res = applyHygiene({ profilePath, stamp: 't1', backupRoot, confirm: true })
  assert.equal(res.ok, true)
  assert.equal(res.changed, true)
  assert.equal(res.removed, 2)
  assert.equal(existsSync(res.backupPath), true)
  const after = readFileSync(profilePath, 'utf8')
  assert.doesNotMatch(after, /dead\/model-x/)
  assert.match(after, /good\/model-a/)
  assert.match(after, new RegExp(SECRET))
  assert.equal(inspectProfileText(after).clean, true)
  const res2 = applyHygiene({ profilePath, stamp: 't2', backupRoot, confirm: true })
  assert.equal(res2.ok, true)
  assert.equal(res2.changed, false)
  const rb = rollbackHygiene({ profilePath, stamp: 't1', backupRoot, confirm: true })
  assert.equal(rb.ok, true)
  assert.equal(rb.restored, true)
  assert.equal(readFileSync(profilePath, 'utf8'), fixture())
})

test('applyHygiene: дубли не чинит автоматически (ручной small-дифф)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'profile-hygiene-dup-'))
  const profilePath = join(dir, 'cordis.patch.yml')
  writeFileSync(profilePath, topProfile())
  const res = applyHygiene({ profilePath, stamp: 'dup', backupRoot: join(dir, 'b'), confirm: true })
  assert.equal(res.ok, false)
  assert.match(res.error, /ручного small-диффа/)
  assert.equal(readFileSync(profilePath, 'utf8'), topProfile())
})
