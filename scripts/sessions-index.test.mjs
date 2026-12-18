/**
 * @file scripts/sessions-index.test.mjs
 * @role Тесты индекса сессий: две шапки → таблица, «влито» снимается,
 *       ручная правка active.md ловится `--check`, файл без шапки — предупреждение.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { collectSessions, parseFrontMatter, renderBlock } from './sessions-index.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'sessions-index.mjs')

function run(repo, args = []) {
  const result = spawnSync(process.execPath, [SCRIPT, '--repo', repo, ...args], {
    encoding: 'utf8',
  })
  return { code: result.status, out: result.stdout || '', err: result.stderr || '' }
}

function session({ topic, branch = 'feat/x', worktree = '.worktrees/x', pr = '#1', status = 'в работе', date = '2026-12-08' }) {
  return `---\ntopic: ${topic}\nbranch: ${branch}\nworktree: ${worktree}\npr: '${pr}'\nstatus: ${status}\ndate: ${date}\n---\n\n# ${topic}\n`
}

function setup(t) {
  const repo = mkdtempSync(join(tmpdir(), 'sessions-index-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const dir = join(repo, 'docs', 'sessions')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, '2026-12-07-old.md'), session({
    topic: 'Старая сессия', branch: 'feat/old', worktree: '.worktrees/old', pr: '#7',
    status: 'ждёт ревью', date: '2026-12-07',
  }))
  writeFileSync(join(dir, '2026-12-08-new.md'), session({
    topic: 'Новая сессия', branch: 'feat/new', worktree: '.worktrees/new', pr: '#8', date: '2026-12-08',
  }))
  writeFileSync(join(dir, '2026-12-08-done.md'), session({
    topic: 'Влитая сессия', status: 'влито', date: '2026-12-08',
  }))
  writeFileSync(join(dir, '2026-12-08-legacy.md'), '# Без шапки\n\nтекст\n')
  writeFileSync(join(repo, 'docs', 'sessions', 'active.md'), [
    '# Активные сессии', '',
    'Текст, который не трогаем.', '',
    '<!-- sessions:start -->', '| старые руки | x | y |', '<!-- sessions:end -->', '',
  ].join('\n'))
  return { repo, dir, index: join(dir, 'active.md') }
}

test('шапка: разбор и устойчивость к кавычкам', () => {
  const data = parseFrontMatter("---\ntopic: Тема\npr: '#9'\nstatus: в работе\ndate: 2026-12-08\n---\n# x\n")
  assert.equal(data.topic, 'Тема')
  assert.equal(data.pr, '#9')
  assert.equal(parseFrontMatter('# без шапки'), null)
})

test('renderBlock: таблица и пометка «сгенерировано»', () => {
  const block = renderBlock([{
    topic: 'А', branch: 'feat/a', worktree: '.worktrees/a', pr: '#1', status: 'в работе', date: '2026-12-08',
  }])
  assert.match(block, /<!-- sessions:start -->/)
  assert.match(block, /Сгенерировано/)
  assert.match(block, /\| А \| `feat\/a` \| `\.worktrees\/a` \| #1 \| в работе \| 2026-12-08 \|/)
})

test('сборка: строки из шапок, «влито» снято, проза вокруг маркеров сохранена', (t) => {
  const { repo, index } = setup(t)
  const { code, out } = run(repo)
  assert.equal(code, 0, out)
  const text = readFileSync(index, 'utf8')
  assert.match(text, /Текст, который не трогаем\./)
  assert.match(text, /\| Новая сессия \|/)
  assert.match(text, /\| Старая сессия \|/)
  assert.doesNotMatch(text, /Влитая сессия/)
  // Статус важнее даты: «в работе» выше «ждёт ревью».
  assert.ok(text.indexOf('Новая сессия') < text.indexOf('Старая сессия'))
  assert.match(out, /без шапки .*: 1 файлов/)
})

test('--check: ручная правка active.md ловится, пересборка лечит', (t) => {
  const { repo, index } = setup(t)
  assert.equal(run(repo).code, 0)

  const ok = run(repo, ['--check'])
  assert.equal(ok.code, 0, ok.out)
  assert.match(ok.out, /совпадает \(2 строк\)/)

  const text = readFileSync(index, 'utf8').replace('| Новая сессия |', '| Руками поправлено |')
  writeFileSync(index, text)
  const bad = run(repo, ['--check'])
  assert.equal(bad.code, 1, bad.out)
  assert.match(bad.err, /расходится/)

  assert.equal(run(repo).code, 0)
  assert.equal(run(repo, ['--check']).code, 0)
})

test('--json отдаёт строки и блок для портала', (t) => {
  const { repo } = setup(t)
  const { code, out } = run(repo, ['--json'])
  assert.equal(code, 0, out)
  const data = JSON.parse(out)
  assert.equal(data.rows.length, 2)
  assert.equal(data.rows[0].topic, 'Новая сессия')
  assert.match(data.block, /sessions:start/)
})

test('collectSessions: шаблон _template.md не становится строкой индекса', (t) => {
  const { dir } = setup(t)
  writeFileSync(join(dir, '_template.md'), session({ topic: '<тема одной строкой>', branch: '<type/тема-номер>', date: '<YYYY-MM-DD>', status: 'в работе' }))
  const { rows, skipped } = collectSessions(dir)
  assert.equal(rows.some((row) => row.topic.includes('тема одной строкой')), false)
  assert.equal(skipped.includes('_template.md'), false)
})


test('ручная таблица перед блоком вычищается, а не дублирует индекс', async () => {
  const { stripManualTable } = await import('./sessions-index.mjs')
  const text = [
    '# Активные сессии',
    '',
    '| Тема | Ветка |',
    '|---|---|',
    '| Старая строка | `docs/old-1` |',
    '',
    '<!-- sessions:start -->',
    '| Тема | Ветка |',
    '<!-- sessions:end -->',
  ].join('\n')
  const clean = stripManualTable(text)
  assert.equal(clean.includes('Старая строка'), false, 'ручной строки больше нет')
  assert.equal(clean.includes('<!-- sessions:start -->'), true, 'сгенерированный блок на месте')
  assert.match(clean, /^# Активные сессии/, 'шапка файла сохраняется')
})

test('ручная строка ниже маркера END тоже вычищается', async () => {
  const { stripManualTable } = await import('./sessions-index.mjs')
  const text = [
    '# Активные сессии',
    '',
    '<!-- sessions:start -->',
    '| Тема | Ветка |',
    '<!-- sessions:end -->',
    '',
    '| Мост · ноутбук | `feat/laptop` | #671 | в работе |',
  ].join('\n')
  const clean = stripManualTable(text)
  assert.equal(clean.includes('#671'), false, 'хвост после маркера больше не живёт')
  assert.equal(clean.includes('<!-- sessions:end -->'), true, 'маркер на месте')
})

test('collectSessions: завершённые статусы мимо; пустой и «ждёт мержа» активны', (t) => {
  const { dir } = setup(t)
  writeFileSync(join(dir, '2026-12-08-arch.md'), session({ topic: 'Архивная', status: 'архив' }))
  writeFileSync(join(dir, '2026-12-08-nostatus.md'), session({ topic: 'Без статуса', status: '' }))
  writeFileSync(join(dir, '2026-12-08-free.md'), session({ topic: 'Вольный', status: 'выложено 1.28.0' }))
  writeFileSync(join(dir, '2026-12-08-wait.md'), session({ topic: 'Ждёт мержа', status: 'ждёт мержа' }))
  writeFileSync(join(dir, '2026-12-08-nostatusline.md'), '---\ntopic: Без строки\nbranch: feat/no\ndate: 2026-12-08\n---\n# x\n')
  const { rows, inactive } = collectSessions(dir)
  assert.deepEqual(rows.map((row) => row.topic).sort(), ['Без статуса', 'Ждёт мержа', 'Новая сессия', 'Старая сессия'])
  assert.equal(inactive.some((item) => item.name === '2026-12-08-arch.md'), true)
  assert.equal(inactive.some((item) => item.name === '2026-12-08-free.md'), true)
  assert.equal(inactive.some((item) => item.name === '2026-12-08-nostatusline.md'), true)
})

test('--check: лимит ≤2 активных сессий — третья строка даёт код 1', (t) => {
  const { repo, dir } = setup(t)
  writeFileSync(join(dir, '2026-12-08-third.md'), session({
    topic: 'Третья сессия', branch: 'feat/third', date: '2026-12-08',
  }))
  assert.equal(run(repo).code, 0)
  const bad = run(repo, ['--check'])
  assert.equal(bad.code, 1, bad.out)
  assert.match(bad.err, /активных сессий 3 при лимите 2/)
})
