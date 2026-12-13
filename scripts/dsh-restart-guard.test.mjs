// Правила стража рестарта `dsh`: когда перезапуск можно, а когда он убьёт чужую работу.
// Проверяется чистая функция — без сети, без контейнера.
import assert from 'node:assert/strict'
import test from 'node:test'
import { checkRestart, lockHolder, memoryIndexState } from './dsh-restart-guard.mjs'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync as writeFile } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const base = { active: 0, queued: 0, runningOthers: [], runningOwn: false, allowOwnSession: false }

test('тишина — рестарт разрешён', () => {
  const verdict = checkRestart(base)
  assert.equal(verdict.ok, true)
  assert.deepEqual(verdict.reasons, [])
})

test('чужой ход в мосте запрещает рестарт', () => {
  assert.equal(checkRestart({ ...base, active: 1 }).ok, false)
  assert.equal(checkRestart({ ...base, queued: 2 }).ok, false)
})

test('ход в другой сессии запрещает рестарт', () => {
  const verdict = checkRestart({ ...base, runningOthers: ['abc', 'def'] })
  assert.equal(verdict.ok, false)
  assert.match(verdict.reasons.join(' '), /abc/)
})

test('ход в своей сессии требует явного согласия', () => {
  const refused = checkRestart({ ...base, runningOwn: true })
  assert.equal(refused.ok, false)
  assert.match(refused.reasons.join(' '), /--own-session/)
  const allowed = checkRestart({ ...base, runningOwn: true, allowOwnSession: true })
  assert.equal(allowed.ok, true)
  assert.equal(allowed.warnings.length, 1, 'но предупреждение остаётся')
})

test('своя сессия не отменяет запрет из-за чужой работы', () => {
  const verdict = checkRestart({ active: 1, queued: 0, runningOthers: ['abc'], runningOwn: true, allowOwnSession: true })
  assert.equal(verdict.ok, false, 'флаг про свою сессию не разрешает убить чужой ход')
})

test('пропущенная проверка — отказ, а не зелёный свет', () => {
  const blindHealth = checkRestart({ ...base, healthUnknown: true })
  assert.equal(blindHealth.ok, false, 'без /health не знаем про чужие ходы')
  assert.match(blindHealth.reasons.join(' '), /--allow-blind/)

  const blindSessions = checkRestart({ ...base, sessionsUnknown: true })
  assert.equal(blindSessions.ok, false, 'без cookie не знаем про running-сессии')
})

test('--allow-blind снимает отказ, но оставляет предупреждение', () => {
  const verdict = checkRestart({ ...base, healthUnknown: true, sessionsUnknown: true, allowBlind: true })
  assert.equal(verdict.ok, true)
  assert.equal(verdict.warnings.length, 2)
})

test('слепая проверка не отменяет известную чужую работу', () => {
  const verdict = checkRestart({ ...base, healthUnknown: true, allowBlind: true, active: 1 })
  assert.equal(verdict.ok, false, 'известный ход в мосте важнее слепоты и флага')
})

test('сборка индекса памяти не отменяет рестарт, но предупреждает', () => {
  const verdict = checkRestart({ ...base, memoryIndexBuilding: true, memoryPartialAgeSec: 42 })
  assert.equal(verdict.ok, true)
  assert.match(verdict.warnings.join(' '), /сборка индекса памяти/)
  assert.match(verdict.warnings.join(' '), /42/)
})

test('замок сборки памяти: занят — значит сборка идёт, даже если partial не трогали', () => {
  const dir = mkdtempSync(join(tmpdir(), 'guard-lock-'))
  const lock = join(dir, 'memory-search.lock')
  writeFile(lock, '')
  const partial = join(dir, 'memory-index.json.partial')
  // partial старый: сборка давно не делала контрольную точку
  writeFile(partial, '{}')
  const fakeProc = join(dir, 'proc')
  mkdirSync(join(fakeProc, '123', 'fd'), { recursive: true })
  symlinkSync(lock, join(fakeProc, '123', 'fd', '3'))
  const state = memoryIndexState(partial, Date.now() + 3_600_000, { lock, procDir: fakeProc })
  assert.equal(state.building, true, 'замок держат — сборка идёт')
  assert.equal(lockHolder(lock, fakeProc), true)
  assert.equal(lockHolder(join(dir, 'нет-такого'), fakeProc), false)
})
