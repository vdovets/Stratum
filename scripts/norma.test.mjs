// Тесты «Нормы»: границы детекторов. Запуск: node --test scripts/norma.test.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  daysBetween,
  findingId,
  isCheckable,
  normalizeRef,
  parseMarkdownLinks,
  parsePathRefs,
  reviewFindings,
  scanCorpus,
  sectionsOf,
  severityOf,
  computeNorms,
  exitCodeFor,
} from './norma.mjs'
import { buildPackage, packageId, writePackage } from './lib/norma-package.mjs'
import { buildCutPlan, cutBatchId, cutDanglingLine, cutReviewLine, findCutRow, restoreFromChanges, restorePlan, writeCutLedger } from './lib/norma-cut.mjs'

test('normalizeRef: якорь, ./ и хвостовая пунктуация не часть пути', () => {
  assert.equal(normalizeRef('docs/x.md#L10'), 'docs/x.md')
  assert.equal(normalizeRef('./scripts/foo.mjs'), 'scripts/foo.mjs')
  assert.equal(normalizeRef('docs/x.md,'), 'docs/x.md')
  assert.equal(normalizeRef('(docs/x.md)'), 'docs/x.md')
  assert.equal(normalizeRef('infra/dsh-control/index.js:296'), 'infra/dsh-control/index.js')
  assert.equal(normalizeRef('docs/x.md#L24-L30'), 'docs/x.md')
})

test('normalizeRef: внешнее и абсолютное — не наша ссылка', () => {
  assert.equal(normalizeRef('https://example.com/x'), null)
  assert.equal(normalizeRef('mailto:a@b.c'), null)
  assert.equal(normalizeRef('/etc/passwd'), null)
  assert.equal(normalizeRef(''), null)
})

test('isCheckable: только верхние каталоги и без плейсхолдеров', () => {
  assert.equal(isCheckable('docs/norma/contract.md'), true)
  assert.equal(isCheckable('docs/spiral/incidents/<месяц>.jsonl'), false)
  assert.equal(isCheckable('docs/sessions/YYYY-MM-DD-тема.md'), false)
  assert.equal(isCheckable('var/spiral/events.jsonl'), false)
  assert.equal(isCheckable('docs/mcp-2-1'), false)
  assert.equal(isCheckable('.agents/worktrees/stratum-mcp-7'), false)
  assert.equal(isCheckable('docs/history/'), true)
  assert.equal(isCheckable('docs/portal/html/index.html'), false)
  assert.equal(isCheckable('node_modules/x/y'), false)
  assert.equal(isCheckable('contract.md'), false)
  assert.equal(isCheckable('docs/два слова.md'), false)
})

test('parseMarkdownLinks: строка считается по месту ссылки', () => {
  const text = ['# заголовок', '', '[контракт](docs/norma/contract.md)', '[сайт](https://x.y)'].join('\n')
  const refs = parseMarkdownLinks(text)
  assert.equal(refs.length, 1)
  assert.deepEqual(refs[0], { line: 3, ref: 'docs/norma/contract.md', key: 'docs/norma/contract.md' })
})

test('parsePathRefs: пути в обратных кавычках, шаблоны мимо', () => {
  const text = ['см. `scripts/norma.mjs` и `docs/x.md`,', 'а также `docs/spiral/incidents/<месяц>.jsonl`'].join('\n')
  const refs = parsePathRefs(text)
  assert.deepEqual(refs.map((r) => r.key), ['scripts/norma.mjs', 'docs/x.md'])
})

test('severityOf: всегда-включённый файл — P1, свидетели прошлого — P3', () => {
  assert.equal(severityOf('AGENTS.md'), 'P1')
  assert.equal(severityOf('docs/sessions/2026-12-01-x.md'), 'P3')
  assert.equal(severityOf('docs/history/y.md'), 'P3')
  assert.equal(severityOf('docs/spiral/protocol.md'), 'P2')
})

test('findingId: стабилен и различает тип', () => {
  const a = findingId('dangling', 'AGENTS.md', 'scripts/a.mjs')
  assert.equal(a, findingId('dangling', 'AGENTS.md', 'scripts/a.mjs'))
  assert.match(a, /^CL-[0-9a-f]{8}$/)
  assert.notEqual(a, findingId('no-review', 'AGENTS.md', 'scripts/a.mjs'))
})

test('sectionsOf: единица — раздел ##, строка с него', () => {
  const text = ['вступление', '## Первый', 'текст', '## Второй', 'ещё'].join('\n')
  const sections = sectionsOf(text)
  assert.deepEqual(sections.map((s) => [s.title, s.line]), [['Первый', 2], ['Второй', 4]])
})

test('daysBetween: целые сутки от даты', () => {
  assert.equal(daysBetween('2026-12-14', new Date('2026-12-14T10:00:00Z')), 0)
  assert.equal(daysBetween('2026-12-13', new Date('2026-12-14T10:00:00Z')), 1)
})

test('reviewFindings: без даты — no-review, старая дата — expired, свежая — чисто', () => {
  const today = new Date('2026-12-14T00:00:00Z')
  const text = [
    '## Без даты',
    'правило',
    '## Старое (2026-01-01)',
    'правило',
    '## Свежее (2026-12-01)',
    'правило',
  ].join('\n')
  const kinds = reviewFindings('AGENTS.md', text, { today }).map((f) => `${f.kind}:${f.ref}`)
  assert.deepEqual(kinds, ['no-review:Без даты', 'expired:Старое (2026-01-01)'])
})

test('scanCorpus: находит висячую ссылку и не шумит на живой', () => {
  const root = mkdtempSync(join(tmpdir(), 'norma-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, 'scripts'), { recursive: true })
    writeFileSync(join(root, 'scripts', 'live.mjs'), '// живой\n')
    writeFileSync(
      join(root, 'docs', 'page.md'),
      ['[живой](scripts/live.mjs)', '[мёртвый](scripts/gone.mjs)', '`docs/nope.md`'].join('\n'),
    )
    writeFileSync(join(root, 'AGENTS.md'), ['## Раздел без даты', 'см. `scripts/gone.mjs`'].join('\n'))

    const { findings, counts } = scanCorpus({
      root,
      sources: [join(root, 'AGENTS.md'), join(root, 'docs', 'page.md')],
      today: new Date('2026-12-14T00:00:00Z'),
    })

    const dangling = findings.filter((f) => f.kind === 'dangling')
    // один и тот же путь в двух файлах — две находки: место важно
    assert.deepEqual(dangling.map((f) => `${f.object.file}:${f.key}`).sort(), [
      'AGENTS.md:scripts/gone.mjs',
      'docs/page.md:docs/nope.md',
      'docs/page.md:scripts/gone.mjs',
    ])
    const agents = dangling.find((f) => f.object.file === 'AGENTS.md')
    assert.equal(agents.severity, 'P1')
    assert.equal(dangling.find((f) => f.object.file === 'docs/page.md').severity, 'P2')
    assert.equal(counts['no-review'], 1)
    assert.equal(counts.P1, 1)

    const ignored = scanCorpus({
      root,
      sources: [join(root, 'docs', 'page.md')],
      resolveIgnored: () => ['scripts/gone.mjs'],
      today: new Date('2026-12-14T00:00:00Z'),
    })
    assert.equal(ignored.findings.filter((f) => f.kind === 'dangling').length, 1)
    assert.equal(ignored.stats.ignored, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('exitCodeFor: слепой прогон — 2, P1 — 1, иначе 0', () => {
  assert.equal(exitCodeFor({ counts: { P1: 0 }, stats: { files: 0 } }), 2)
  assert.equal(exitCodeFor({ counts: { P1: 1 }, stats: { files: 5 } }), 1)
  assert.equal(exitCodeFor({ counts: { P1: 0, P2: 9 }, stats: { files: 5 } }), 0)
})

test("computeNorms: каждая норма 0..100, пульс — худшая", () => {
  const scan={stats:{refs:1000,sections:10},counts:{dangling:50,"no-review":2,expired:1}};
  const n=computeNorms({agentsText:Array.from({length:400},()=>"x").join("\n"),registry:{rules:[{check:"a",kind:"script"},{check:"",kind:"manual"}]},scan});
  assert.deepEqual(n,{weight:50,integrity:95,coupling:50,freshness:70,pulse:50});
});

const P_FINDINGS = [
  { id: "CL-a1", kind: "dangling", severity: "P2", object: { file: "docs/b.md", line: 5 }, ref: "scripts/x.sh", evidence: "нет пути" },
  { id: "CL-a2", kind: "dangling", severity: "P1", object: { file: "AGENTS.md", line: 2 }, ref: "docs/y.md", evidence: "нет пути" },
  { id: "CL-a3", kind: "dangling", severity: "P3", object: { file: "docs/c.md", line: 9 }, ref: "scripts/z.sh", evidence: "нет пути" },
  { id: "CL-b1", kind: "no-review", severity: "P3", object: { file: "AGENTS.md", line: 30 }, ref: "Раздел", evidence: "нет даты" },
]

test("buildPackage: только свой тип, порядок P1→P3, лимит, черновик", () => {
  const pkg = buildPackage(P_FINDINGS, { kind: "dangling", limit: 2, now: new Date("2026-12-14T09:20:00Z") })
  assert.equal(pkg.kind, "dangling")
  assert.equal(pkg.items, 2)
  assert.equal(pkg.status, "draft")
  assert.equal(pkg.dry_run, true)
  assert.equal(pkg.id, "CL-pkg-20261214092000000")
  assert.deepEqual(pkg.findings.map((f) => f.id), ["CL-a2", "CL-a1"])
  assert.ok(pkg.findings[0].proposal.includes("docs/y.md"))
})

test("packageId: формат CL-pkg-ГГГГММДДЧЧММССммм", () => {
  assert.equal(packageId(new Date("2026-12-14T09:20:00.123Z")), "CL-pkg-20261214092000123")
})

test("writePackage: файл пакета и одна строка журнала, ничего вне каталога", () => {
  const dir = mkdtempSync(join(tmpdir(), "norma-pkg-"))
  try {
    const pkg = buildPackage(P_FINDINGS, { limit: 1, now: new Date("2026-12-14T09:20:00Z") })
    const out = writePackage(dir, pkg)
    assert.ok(out.file.endsWith("packages/CL-pkg-20261214092000000.json"))
    const saved = JSON.parse(readFileSync(out.file, "utf8"))
    assert.equal(saved.items, 1)
    const ledger = readFileSync(out.ledger, "utf8").trim().split("\n")
    assert.equal(ledger.length, 1)
    assert.equal(JSON.parse(ledger[0]).status, "draft")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('buildPackage: exclude убирает прошлое из живого пакета', () => {
  const pkg = buildPackage(P_FINDINGS, {
    kind: 'dangling',
    limit: 10,
    exclude: ['docs/b.md', 'docs/history/'],
    now: new Date('2026-12-14T09:20:00Z'),
  })
  assert.deepEqual(pkg.findings.map((f) => f.id), ['CL-a2', 'CL-a3'])
})

test('buildPackage: per-file квота выравнивает пакет по файлам', () => {
  const many = [
    ...P_FINDINGS.filter((f) => f.kind === 'dangling'),
    { id: 'CL-a4', kind: 'dangling', severity: 'P2', object: { file: 'docs/c.md', line: 11 }, ref: 'scripts/q.sh', evidence: 'нет' },
  ]
  const pkg = buildPackage(many, { kind: 'dangling', limit: 10, perFile: 1, now: new Date('2026-12-14T09:20:00Z') })
  assert.deepEqual(pkg.findings.map((f) => f.file), ['AGENTS.md', 'docs/b.md', 'docs/c.md'])
})

// ——— N3: рецизия (norma-cut) ———

test('cutDanglingLine: markdown-ссылка оставляет текст, путь в кодах теряет верхний каталог', () => {
  assert.equal(cutDanglingLine('см. [контракт](docs/norma/contract.md) тут', 'docs/norma/contract.md'), 'см. контракт тут')
  assert.equal(cutDanglingLine('пакет: `docs/architecture.md` §Events', 'docs/architecture.md'), 'пакет: `architecture.md` §Events')
  assert.equal(cutDanglingLine('путь `scripts/foo.mjs` тут', 'scripts/foo.mjs'), 'путь `foo.mjs` тут')
  assert.equal(cutDanglingLine('нет здесь пути', 'docs/x.md'), 'нет здесь пути')
  assert.equal(cutDanglingLine('`docs/` каталог', 'docs/'), '`docs/` каталог')
})

test('cutReviewLine: дата пересмотра в заголовке раздела', () => {
  const day = new Date('2026-12-14T00:00:00Z')
  assert.equal(cutReviewLine('## Границы и подтверждения', day), '## Границы и подтверждения (2026-12-14)')
  assert.equal(cutReviewLine('## План (2026-12-07)', day), '## План (2026-12-14)')
  assert.equal(cutReviewLine('не заголовок', day), 'не заголовок')
})

test('buildCutPlan: находки → правки строк, несколько в одной строке', () => {
  const files = { 'docs/a.md': 'строка\n- пакет: `docs/architecture.md` §Events, `docs/subsystems/approval.md`;\n' }
  const findings = [
    { id: 'CL-1', kind: 'dangling', severity: 'P2', object: { file: 'docs/a.md', line: 2 }, ref: 'docs/architecture.md' },
    { id: 'CL-2', kind: 'dangling', severity: 'P2', object: { file: 'docs/a.md', line: 2 }, ref: 'docs/subsystems/approval.md' },
  ]
  const plan = buildCutPlan(findings, { root: '/x', readFile: (p) => files[p.replace('/x/', '')] })
  assert.equal(plan.items.length, 2)
  assert.equal(plan.files[0].text.split('\n')[1], '- пакет: `architecture.md` §Events, `subsystems/approval.md`;')
})

test('buildCutPlan: пропуски честные — строка не изменилась', () => {
  const plan = buildCutPlan(
    [
      { id: 'CL-1', kind: 'dangling', severity: 'P2', object: { file: 'docs/none.md', line: 1 }, ref: 'docs/x.md' },
      { id: 'CL-2', kind: 'dangling', severity: 'P2', object: { file: 'docs/a.md', line: 99 }, ref: 'docs/x.md' },
      { id: 'CL-3', kind: 'dangling', severity: 'P2', object: { file: 'docs/a.md', line: 1 }, ref: 'docs/x.md' },
    ],
    { root: '/x', readFile: () => 'без пути\n' },
  )
  assert.equal(plan.items.length, 0)
  assert.equal(plan.skipped.length, 3)
})

test('cutBatchId: формат CL-cut-ГГГГММДДЧЧММССммм', () => {
  assert.equal(cutBatchId(new Date('2026-12-14T11:22:33.456Z')), 'CL-cut-20261214112233456')
})

test('writeCutLedger: строка журнала среза в ledger.jsonl', () => {
  const dir = mkdtempSync(join(tmpdir(), 'norma-cut-'))
  try {
    const ledger = writeCutLedger(dir, { batch: 'CL-cut-1', ids: ['CL-1'], files: ['docs/a.md'], restored_from: 'abc' })
    const row = JSON.parse(readFileSync(ledger, 'utf8').trim())
    assert.equal(row.schema_version, 1)
    assert.equal(row.batch, 'CL-cut-1')
    assert.deepEqual(row.ids, ['CL-1'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('buildCutPlan: висячая ссылка режется во всех строках файла', () => {
  const files = { 'docs/a.md': '- `docs/x.md` тут\n' + 'ещё `docs/x.md` там\n' }
  const plan = buildCutPlan(
    [{ id: 'CL-1', kind: 'dangling', severity: 'P2', object: { file: 'docs/a.md', line: 1 }, ref: 'docs/x.md' }],
    { root: '/x', readFile: (p) => files[p.replace('/x/', '')] },
  )
  assert.equal(plan.items.length, 1)
  assert.equal(plan.items[0].changes.length, 2)
  assert.equal(plan.files[0].text, '- `x.md` тут\nещё `x.md` там\n')
})

test('cutDanglingLine: ./ и хвост :line в markdown-ссылке', () => {
  assert.equal(cutDanglingLine('см. [контракт](docs/x.md:10) тут', 'docs/x.md'), 'см. контракт тут')
  assert.equal(cutDanglingLine('путь `./docs/x.md` тут', './docs/x.md'), 'путь `x.md` тут')
  assert.equal(cutDanglingLine('путь `docs/x.md` тут', 'docs/x.md'), 'путь `x.md` тут')
})

test('findCutRow и restorePlan: только cut по batch, черновик и битые строки мимо', () => {
  const ledger = [
    JSON.stringify({ kind: 'dangling', package: 'CL-pkg-1' }),
    'битая строка',
    JSON.stringify({ kind: 'cut', batch: 'CL-cut-1', restored_from: 'abc', files: ['docs/a.md'], items: [] }),
  ].join('\n')
  const row = findCutRow(ledger, 'CL-cut-1')
  assert.equal(row.batch, 'CL-cut-1')
  assert.deepEqual(restorePlan(row), { restoredFrom: 'abc', files: ['docs/a.md'] })
  assert.equal(findCutRow(ledger, 'CL-cut-2'), null)
  assert.equal(restorePlan({ kind: 'cut', batch: 'x' }), null)
})

test('restoreFromChanges: строки after → before и честный счёт', () => {
  const text = 'строка\n- путь `architecture.md` тут\n'
  const res = restoreFromChanges(text, [{ line: 2, before: '- путь `docs/architecture.md` тут', after: '- путь `architecture.md` тут' }])
  assert.equal(res.restored, 1)
  assert.equal(res.text, 'строка\n- путь `docs/architecture.md` тут\n')
  assert.equal(restoreFromChanges(text, [{ before: 'нет', after: 'тоже нет' }]).restored, 0)
})

test('buildCutPlan: файлы без правок в план не попадают', () => {
  const files = { 'docs/a.md': 'без ссылки\n', 'docs/b.md': 'тут `docs/x.md`\n' }
  const findings = [
    { id: 'CL-1', kind: 'dangling', severity: 'P2', object: { file: 'docs/a.md', line: 1 }, ref: 'docs/x.md' },
    { id: 'CL-2', kind: 'dangling', severity: 'P2', object: { file: 'docs/b.md', line: 1 }, ref: 'docs/x.md' },
  ]
  const plan = buildCutPlan(findings, { root: '/x', readFile: (p) => files[p.replace('/x/', '')] })
  assert.equal(plan.items.length, 1)
  assert.deepEqual(plan.files.map((f) => f.file), ['docs/b.md'])
})
