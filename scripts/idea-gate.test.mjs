import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { classifyWish, requirements, validateDecision } from './idea-gate.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

test('T3 triggers: network/port, data/delete, update/plugin, global rule, prompt/context', () => {
  for (const wish of [
    'пробрось порт 8080 наружу',
    'поменяй DNS в компоуз',
    'удали том с базой',
    'обнови плагин DSH',
    'добавь правило в AGENTS',
    'сделай секрет доступным контейнеру',
    'обнови версию nginx',
    'уменьши контекст промпта',
    'сократи промпт',
  ]) {
    const r = classifyWish(wish)
    assert.equal(r.tier, 'T3', wish)
    assert.ok(r.triggers.length > 0, wish)
  }
})

test('no false T3 on портал/продолжить/подпись/ключевой/образец; T2 for function rename', () => {
  for (const wish of ['добавь раздел на портал', 'продолжить работу', 'обновить подпись', 'ключевой вывод', 'образец текста']) {
    assert.notEqual(classifyWish(wish).tier, 'T3', wish)
  }
  assert.equal(classifyWish('обновить подпись').tier, 'T1')
  assert.equal(classifyWish('переименуй функцию').tier, 'T2')
})

test('T1 only for safe text/docs; context is not text; default is T2', () => {
  assert.equal(classifyWish('исправь опечатку в документации').tier, 'T1')
  assert.equal(classifyWish('переименуй заголовок в readme').tier, 'T1')
  assert.equal(classifyWish('добавь кнопку экспорта в карточке').tier, 'T2')
  assert.equal(classifyWish('уменьши контекст').tier, 'T3')
})

test('agent can raise tier but cannot lower it', () => {
  assert.equal(classifyWish('добавь кнопку экспорта', 'T3').tier, 'T3')
  assert.throws(() => classifyWish('пробрось порт 8080', 'T1'), /нельзя понизить/)
  assert.throws(() => classifyWish('добавь кнопку', 'T9'), /неизвестный уровень/)
})

test('requirements: T1 short, T2 sources conditional, T3 adds internet and second opinion', () => {
  const t1 = requirements('T1').join('\n')
  const t2 = requirements('T2').join('\n')
  const t3 = requirements('T3').join('\n')
  assert.match(t1, /риск/i)
  assert.match(t1, /откат/i)
  assert.match(t2, /если есть внешний факт/i)
  assert.doesNotMatch(t2, /Второе мнение Perplexity/i)
  assert.match(t3, /Интернет-исследование/i)
  assert.match(t3, /Второе мнение Perplexity/i)
  assert.match(t3, /verified:false/i)
})

function fill(text, { tier, decision = 'Принять с условиями', status = 'accepted' }) {
  let out = text.replace(/status: draft/, `status: ${status}`)
  if (tier === 'T1') {
    out = out.replace(/<заполнить[^>]*>/, `текст меняем; риск: нет; откат: git revert`)
    return out
  }
  out = out.replace(/<заполнить[^>]*>/g, 'проверено скриптом')
  if (tier === 'T3') {
    out = out.replace(/## Источники\n\n- проверено скриптом/, '## Источники\n\n- https://example.com/doc — проверенный вывод')
    out = out.replace(/## Второе мнение\n\n- проверено скриптом/, '## Второе мнение\n\n- inbox/second-opinion-2026-12-18-test.md; verified:false; подтверждено')
  } else {
    out = out.replace('## Источники\n\n- проверено скриптом', '## Источники\n\n- не требуется')
  }
  out = out.replace(/## Решение\n\n- проверено скриптом/, `## Решение\n\n- ${decision}`)
  return out
}

function writeDecision(wish, slug) {
  const dir = mkdtempSync(join(tmpdir(), 'idea-gate-'))
  const r = spawnSync('node', ['scripts/idea-gate.mjs', '--wish', wish, '--write', '--dir', dir, '--slug', slug], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const file = join(dir, readdirSync(dir)[0])
  return { dir, file, text: readFileSync(file, 'utf8') }
}

test('T3 template rejects placeholders/draft and accepts filled evidence', () => {
  const { text } = writeDecision('пробрось порт 8080', 'port')
  assert.match(text, /tier: T3/)
  const errors = validateDecision(text)
  assert.ok(errors.some((e) => /заготовк/i.test(e)), errors.join('; '))
  assert.ok(errors.some((e) => /status/.test(e)))
  assert.deepEqual(validateDecision(fill(text, { tier: 'T3' })), [])
})

test('T3 requires real sources, verified:false second-opinion file, and accepted status', () => {
  const { text } = writeDecision('удали том с базой', 'tom')
  const base = fill(text, { tier: 'T3' })
  assert.ok(validateDecision(base.replace('https://example.com/doc', 'нет')).some((e) => /Источники|ссылк/i.test(e)))
  assert.ok(validateDecision(base.replace('verified:false', 'verified:true')).some((e) => /verified:false/.test(e)))
  assert.ok(validateDecision(base.replace('second-opinion-2026-12-18-test.md', 'нет-файла')).some((e) => /second-opinion/.test(e)))
  assert.ok(validateDecision(base.replace('status: accepted', 'status: draft')).some((e) => /status/.test(e)))
})

test('check-file refuses tier downgrade from wish (T3→T1)', () => {
  const { text } = writeDecision('удали том с базой', 'tom')
  const forged = text.replace(/tier: T2|tier: T3/, 'tier: T1').replace(/## Факты[\s\S]*$/, '## Решение\n\n- текст меняем; риск: нет; откат: git revert\n')
  const errs = validateDecision(forged)
  assert.ok(errs.some((e) => /нельзя понизить.*T3.*T1/.test(e)), errs.join('; '))
})

test('T2 sources are optional; missing sources section still passes; T1 short template validates', () => {
  const { text: t2tpl } = writeDecision('добавь кнопку экспорта', 'button')
  let t2 = fill(t2tpl, { tier: 'T2' })
  assert.deepEqual(validateDecision(t2), [])
  t2 = t2.replace(/## Источники[\s\S]*?(?=## )/, '')
  assert.deepEqual(validateDecision(t2), [])
  const { text: t1tpl, dir: t1dir } = writeDecision('исправь опечатку в документации', 'typo')
  assert.match(t1tpl, /tier: T1/)
  assert.doesNotMatch(t1tpl, /## Факты/)
  assert.equal(readdirSync(t1dir).length, 1)
  assert.deepEqual(validateDecision(fill(t1tpl, { tier: 'T1' })), [])
  const noRisk = fill(t1tpl, { tier: 'T1' }).replace(/риск: нет; /, '')
  assert.ok(validateDecision(noRisk).some((e) => /риск/.test(e)))
  assert.ok(validateDecision(fill(t1tpl, { tier: 'T1' }).replace(/откат: git revert/, '')).some((e) => /откат/.test(e)))
  const missingDir = join(t1dir, 'filled.md')
  writeFileSync(missingDir, fill(t1tpl, { tier: 'T1' }))
  const check = spawnSync('node', ['scripts/idea-gate.mjs', '--check-file', missingDir], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(check.status, 0, check.stderr)
})

test('CLI refuses bad tier, bad arguments and existing decision', () => {
  const badTier = spawnSync('node', ['scripts/idea-gate.mjs', '--wish', 'пробрось порт', '--tier', 'T1'], { cwd: ROOT, encoding: 'utf8' })
  assert.notEqual(badTier.status, 0)
  const noWish = spawnSync('node', ['scripts/idea-gate.mjs'], { cwd: ROOT, encoding: 'utf8' })
  assert.notEqual(noWish.status, 0)
  const dir = mkdtempSync(join(tmpdir(), 'idea-gate-'))
  const args = ['scripts/idea-gate.mjs', '--wish', 'добавь кнопку', '--write', '--dir', dir, '--slug', 'same']
  const a = spawnSync('node', args, { cwd: ROOT, encoding: 'utf8' })
  const b = spawnSync('node', args, { cwd: ROOT, encoding: 'utf8' })
  assert.equal(a.status, 0, a.stderr)
  assert.notEqual(b.status, 0)
  assert.equal(readdirSync(dir).length, 1)
})

test('global and project rule files are wired (R-28)', () => {
  const repoAgents = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')
  const globalSnapshot = readFileSync(join(ROOT, 'docs/agents-global.md'), 'utf8')
  const registry = JSON.parse(readFileSync(join(ROOT, 'docs/rules/registry.json'), 'utf8'))
  const expert = readFileSync(join(ROOT, 'docs/expert-gate.md'), 'utf8')
  const audit = readFileSync(join(ROOT, 'docs/stack-audit.md'), 'utf8')
  assert.match(repoAgents, /docs\/expert-gate\.md/)
  assert.match(globalSnapshot, /expert-gate-rule/)
  assert.match(globalSnapshot, /scripts\/idea-gate\.mjs/)
  assert.ok(registry.rules.some((r) => r.id === 'R-28' && /хотелк/i.test(r.rule)))
  assert.match(expert, /T3/)
  assert.match(expert, /Perplexity/)
  assert.match(audit, /plane/)
  assert.match(audit, /43/)
  const decision = readFileSync(join(ROOT, 'docs/decisions/2026-12-18-expert-gate.md'), 'utf8')
  assert.deepEqual(validateDecision(decision), [])
})
