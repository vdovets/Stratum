import test from 'node:test'
import assert from 'node:assert/strict'

import {
  REQUIRED,
  ollamaFromTags,
  parseArgs,
  parsePreflightLog,
  profileFromManifest,
  polygonRows,
  summarizeAudit,
  dshFromStatus,
  formatReport,
} from '../check.mjs'
import { parseServerArgs } from '../portal/server.mjs'
import { renderPage, escapeHtml } from '../portal/page.mjs'

const manifestWith = (names) => ({ dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', ...names] } } })
const ALL = REQUIRED.map(([, name]) => name)

test('профиль: все семь бандлов — зелено', () => {
  const state = profileFromManifest(manifestWith(ALL))
  assert.equal(state.ok, true)
  assert.deepEqual(state.missing, [])
  assert.equal(state.total, 7)
})

test('профиль: забытая ссылка названа по имени', () => {
  const state = profileFromManifest(manifestWith(ALL.filter((name) => name !== '@stratum/tags')))
  assert.equal(state.ok, false)
  assert.deepEqual(state.missing, ['@stratum/tags'])
})

test('профиль: пустой манифест — не падение, а семь пропусков', () => {
  const state = profileFromManifest({})
  assert.equal(state.ok, false)
  assert.equal(state.missing.length, 7)
})

test('DSH: 401 — жив (нужен вход), 500 — нет', () => {
  assert.equal(dshFromStatus(401).ok, true)
  assert.equal(dshFromStatus(200).ok, true)
  assert.equal(dshFromStatus(500).ok, false)
})

test('Ollama: bge-m3 и 4B-клерк — достаточно', () => {
  const state = ollamaFromTags({ models: [{ name: 'qwen3:4b' }, { name: 'bge-m3:latest' }] })
  assert.equal(state.ok, true)
  assert.equal(state.hasBge, true)
  assert.deepEqual(state.clerk, ['qwen3:4b'])
})

test('Ollama: 14B не выдаёт себя за 4B-клерка', () => {
  const state = ollamaFromTags({ models: [{ name: 'qwen2.5:14b' }, { name: 'bge-m3' }] })
  assert.equal(state.ok, false)
  assert.deepEqual(state.clerk, [])
})

test('Ollama: только bge-m3 — не хватает клерка', () => {
  const state = ollamaFromTags({ models: [{ name: 'bge-m3:latest' }] })
  assert.equal(state.ok, false)
  assert.equal(state.hasBge, true)
})

test('Ollama: пустой ответ — не зелено', () => {
  assert.equal(ollamaFromTags({}).ok, false)
  assert.equal(ollamaFromTags(null).ok, false)
})

test('аудит: plugin-ready делает проверку зелёной', () => {
  const state = summarizeAudit([
    { text: '{"kind":"plugin-ready","version":"0.7.1","ts":"2026-12-13T10:00:00Z"}\n' },
  ])
  assert.equal(state.ok, true)
  assert.equal(state.version, '0.7.1')
  assert.equal(state.readyAt, '2026-12-13T10:00:00Z')
})

test('аудит: события решений без plugin-ready — не зелено', () => {
  const state = summarizeAudit([
    { text: '{"kind":"irreversible-blocked"}\n{"kind":"protected-read-asked"}\n' },
  ])
  assert.equal(state.ok, false)
  assert.equal(state.decisions, 2)
  assert.equal(state.lastKind, 'protected-read-asked')
})

test('аудит: битые строки пропускаются, последний plugin-ready выигрывает', () => {
  const state = summarizeAudit([
    { text: '{битая строка\n{"kind":"plugin-ready","version":"0.6.0"}\n{"kind":"plugin-ready","version":"0.7.1"}\n' },
  ])
  assert.equal(state.ok, true)
  assert.equal(state.version, '0.7.1')
  assert.equal(state.events, 2)
})

test('preflight: чистый лог — пройден', () => {
  const state = parsePreflightLog('== дерево\n   ветка: main\n== итог\n   дерево в порядке\n')
  assert.equal(state.ran, true)
  assert.equal(state.ok, true)
})

test('preflight: свой лог с заголовком команды тоже узнаётся', () => {
  const state = parsePreflightLog('$ bash scripts/preflight.sh\n== дерево\n   ветка: feat/x\n== итог\n   дерево в порядке\nитог: без нарушений\n')
  assert.equal(state.ran, true)
  assert.equal(state.ok, true)
})

test('preflight: НАРУШЕНО — провал даже при «итог»', () => {
  const state = parsePreflightLog('== дерево\nНАРУШЕНО: дерево грязное\n== итог\n   есть нарушения\n')
  assert.equal(state.ran, true)
  assert.equal(state.ok, false)
})

test('preflight: пустой лог — прогона не было', () => {
  const state = parsePreflightLog('')
  assert.equal(state.ran, false)
  assert.equal(state.ok, false)
})

test('отчёт: считает зелёные и показывает подсказку для красной', () => {
  const text = formatReport([
    { id: 'dsh', title: 'DSH', ok: true, detail: 'HTTP 401', hint: '' },
    { id: 'ollama', title: 'Ollama', ok: false, detail: 'нет ответа', hint: 'включить OLLAMA_HOST' },
  ])
  assert.match(text, /✔ DSH/)
  assert.match(text, /✖ Ollama/)
  assert.match(text, /итог: 1 из 2/)
  assert.match(text, /далее: Ollama — включить OLLAMA_HOST/)
})

test('аргументы: значения и отказ на неизвестный флаг', () => {
  const opts = parseArgs(['--profile', 'demo', '--timeout', '3', '--json'])
  assert.equal(opts.profile, 'demo')
  assert.equal(opts.timeoutMs, 3000)
  assert.equal(opts.json, true)
  assert.throws(() => parseArgs(['--nope']), /неизвестный аргумент/)
  assert.throws(() => parseArgs(['--timeout', '0']), /нужно число/)
})

test('портал: свои флаги отделены от проверок', () => {
  const { opts, port, host } = parseServerArgs(['--port', '8791', '--host', '127.0.0.1', '--profile', 'demo'])
  assert.equal(port, 8791)
  assert.equal(host, '127.0.0.1')
  assert.equal(opts.profile, 'demo')
  assert.throws(() => parseServerArgs(['--port', '0']), /нужно число/)
})

test('страница: состояние и подсказки попадают в HTML, текст экранируется', () => {
  const html = renderPage({
    ok: false,
    checks: [
      { id: 'dsh', title: 'DSH', ok: true, detail: 'HTTP 401', hint: '' },
      { id: 'ollama', title: 'Ollama', ok: false, detail: '<script>alert(1)</script>', hint: 'включить OLLAMA_HOST' },
    ],
    meta: { profile: 'laptop', dsh: 'http://127.0.0.1:3080', ollama: 'http://127.0.0.1:11434', generatedAt: '13.12.2026, 23:00' },
  })
  assert.match(html, /Полигон T490/)
  assert.match(html, /1 из 2 зелёных/)
  assert.match(html, /включить OLLAMA_HOST/)
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /href="http:\/\/127.0.0.1:3080"/)
})

test('экранирование: кавычки и амперсанд', () => {
  assert.equal(escapeHtml('a&b"<c>'), 'a&amp;b&quot;&lt;c&gt;')
})


test('polygonRows: считает строки загружаемых плагинов полигона', () => {
  const ids = ['stratum-control','stratum-tags','stratum-push','stratum-pwa-brand','stratum-reconnect','stratum-mcp','plane-mcp']
  assert.equal(polygonRows(ids.map((id) => '- id: ' + id).join('\n')), REQUIRED.length)
  assert.equal(polygonRows('- id: stratum-tags\n'), 1)
  assert.equal(polygonRows(''), 0)
})
