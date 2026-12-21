/**
 * Консольные проверки четырёх бывших обёрток в одном плагине Spiral UI:
 * «Один гейт», «Диета AGENTS», «Факты стражей» и «Красное окно».
 * Без сети и модели; запись только необязательного последнего результата
 * в var/ (one-gate-last.json, no-ai/last.json). Ядра: noai.mjs — локальная копия
 * красного окна (перенесена из dsh-no-ai-window), остальные — из обёрток;
 * обёртки остаются в live-профиле до переноса, проверки и отдельного «да».
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { runGate, VERSION as GATE_VERSION } from '../dsh-one-gate/gate.mjs'
import { analyzeAgents, buildReport, historySizes } from '../dsh-agent-diet/core.mjs'
import { buildWindow, formatWindow } from './noai.mjs'

export const VERSIONS = {
  gate: GATE_VERSION,
  diet: '0.1.0',
  guards: '0.1.0',
  noAi: '0.2.2',
}

const CARD_RE = /^docs\/sessions\/[A-Za-z0-9._-]+\.md$/
const SESSION_RE = /^[A-Za-z0-9_-]+$/

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function saveJson(path, value) {
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify(value, null, 2) + '\n')
  } catch {
    /* состояние необязательно */
  }
}

/** Последний результат гейта из var/one-gate-last.json. */
export function gateState(root) {
  return { status: 200, body: { ok: true, version: VERSIONS.gate, last: readJson(join(root, 'var', 'one-gate-last.json')) } }
}

/** Запуск гейта; runner впрыскивается в тестах. */
export async function gateRun({ root, only, skip, timeoutMs, runner = runGate }) {
  try {
    const result = await runner({ root, only, skip, timeoutMs: Number(timeoutMs) || 180000 })
    const payload = { ok: true, version: VERSIONS.gate, at: new Date().toISOString(), result }
    saveJson(join(root, 'var', 'one-gate-last.json'), payload)
    return { status: 200, body: payload }
  } catch (e) {
    return { status: 500, body: { ok: false, error: 'gate-failed', message: String((e && e.message) || e) } }
  }
}

/** Диета AGENTS.md: анализ и готовый текст отчёта. */
export function dietState(root) {
  const path = join(root, 'AGENTS.md')
  if (!existsSync(path)) return { status: 404, body: { ok: false, error: 'no-agents', message: 'нет AGENTS.md' } }
  const analysis = analyzeAgents(readFileSync(path, 'utf8'))
  return { status: 200, body: { ok: true, version: VERSIONS.diet, analysis, report: buildReport(analysis, historySizes({ root })) } }
}

/** Факты для стражей: scripts/guard-facts.mjs --json; run впрыскивается в тестах. */
export function guardsFacts({ root, card = '', session = '', run } = {}) {
  if (card && !CARD_RE.test(card)) return { status: 400, body: { ok: false, error: 'bad-card' } }
  if (session && !SESSION_RE.test(session)) return { status: 400, body: { ok: false, error: 'bad-session' } }
  const exec = run || ((args) => execFileSync(process.execPath, args, {
    cwd: root, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'],
  }))
  const args = [join(root, 'scripts', 'guard-facts.mjs'), '--json']
  if (card) args.push('--card', card)
  if (session) args.push('--session', session)
  try {
    return { status: 200, body: { ok: true, version: VERSIONS.guards, facts: JSON.parse(exec(args)) } }
  } catch (e) {
    let facts = null
    try { facts = JSON.parse(String(e.stdout || '')) } catch { /* не JSON */ }
    return { status: 200, body: { ok: false, error: 'guard-facts failed', code: e.status ?? 1, facts } }
  }
}

function baselineNumber(root, pick) {
  try {
    return Number(pick(JSON.parse(readFileSync(join(root, 'docs', 'tasks', 'savings-baseline.json'), 'utf8')))) || undefined
  } catch {
    return undefined
  }
}

const avgPrompt = (root) => baselineNumber(root, (b) => b.totals?.avgPrompt)

/** Последнее красное окно из var/no-ai/last.json. */
export function noAiState(root) {
  const saved = readJson(join(root, 'var', 'no-ai', 'last.json'))
  return {
    status: 200,
    body: { ok: true, version: VERSIONS.noAi, window: saved?.window || null, request: saved?.request || '' },
  }
}

/** Ручная проверка просьбы; пишет последний результат в var/no-ai/last.json. */
export function noAiCheck({ root, text }) {
  const clean = String(text || '').trim().slice(0, 8000)
  if (!clean) return { status: 400, body: { ok: false, error: 'empty', message: 'нужен текст просьбы' } }
  const window = buildWindow(clean, { avgPrompt: avgPrompt(root) })
  const payload = {
    ok: true, version: VERSIONS.noAi, request: clean, window, text: formatWindow(window), at: new Date().toISOString(),
  }
  saveJson(join(root, 'var', 'no-ai', 'last.json'), { request: clean, window, at: new Date().toISOString() })
  return { status: 200, body: payload }
}
