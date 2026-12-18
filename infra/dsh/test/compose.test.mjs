import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Страж лимитов стека dsh: живой compose после pwm3 (18.12.2026) получил
// pids_limit/mem_limit/memswap_limit/cpus и NODE_OPTIONS, а репозиторий отставал.
// Тест фиксирует паритет: без него следующий deploy из репо молча снимет защиту.

const here = path.dirname(fileURLToPath(import.meta.url))
const composePath = path.join(here, '..', 'docker-compose.yml')

/** Разобрать сервисы compose простым построчным способом (без внешних зависимостей). */
function parseServices(text) {
  const services = {}
  let inServices = false
  let current = null
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (!line || line.trimStart().startsWith('#')) continue
    if (/^\S/.test(line)) {
      inServices = /^services:/.test(line)
      current = null
      continue
    }
    if (!inServices) continue
    const header = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line)
    if (header) {
      current = header[1]
      services[current] = []
      continue
    }
    if (current) services[current].push(line)
  }
  return services
}

/** Значение поля верхнего уровня сервиса (отступ 4 пробела). */
function field(lines, key) {
  const re = new RegExp(`^    ${key}:\\s*(.+)$`)
  for (const line of lines) {
    const m = re.exec(line)
    if (m) return m[1].trim()
  }
  return undefined
}

async function loadServices() {
  return parseServices(await readFile(composePath, 'utf8'))
}

test('compose: все сервисы стека dsh имеют лимит памяти', async () => {
  const services = await loadServices()
  assert.deepEqual(Object.keys(services).sort(), ['dsh', 'laptop-proxy', 'memory-index', 'spiral-gateway'])
  for (const [name, lines] of Object.entries(services)) {
    assert.ok(field(lines, 'mem_limit'), `${name}: нет mem_limit — стек снова без защиты от runaway`)
  }
})

test('compose: лимиты memory-index совпадают с живым стеком pwm3', async () => {
  const services = await loadServices()
  const lines = services['memory-index']
  assert.equal(field(lines, 'pids_limit'), '1024')
  assert.equal(field(lines, 'mem_limit'), '1g')
  assert.equal(field(lines, 'memswap_limit'), '1536m')
  assert.equal(field(lines, 'cpus'), '3')
})

test('compose: лимиты dsh и NODE_OPTIONS совпадают с живым стеком pwm3', async () => {
  const services = await loadServices()
  const lines = services.dsh
  assert.equal(field(lines, 'mem_limit'), '6g')
  assert.ok(
    lines.some((line) => /^      NODE_OPTIONS:\s*"?--max-old-space-size=4096"?\s*$/.test(line)),
    'dsh: нет NODE_OPTIONS --max-old-space-size=4096',
  )
})

test('compose: лимиты прокси и шлюза совпадают с живым стеком pwm3', async () => {
  const services = await loadServices()
  for (const name of ['laptop-proxy', 'spiral-gateway']) {
    const lines = services[name]
    assert.equal(field(lines, 'pids_limit'), '512', `${name}: pids_limit`)
    assert.equal(field(lines, 'mem_limit'), '256m', `${name}: mem_limit`)
    assert.equal(field(lines, 'memswap_limit'), '384m', `${name}: memswap_limit`)
  }
})
