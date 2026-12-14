/**
 * Хранилище виртуальных папок сессий.
 *
 * Папка — это метка в интерфейсе, а не каталог на диске: она не меняет cwd
 * сессии и не трогает её лог. Поэтому в папку можно положить и активную,
 * открытую сессию (штатный «перенос в рабочую область» такие сессии
 * отклоняет).
 *
 * Формат файла: { version: 1, folders: [...], assignments: { sessionId: folderId } }.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export const STORE_VERSION = 1
const MAX_NAME = 80

/** Пустое состояние. */
export function emptyState() {
  return { version: STORE_VERSION, folders: [], assignments: {} }
}

function normalizeName(value) {
  return String(value ?? '').trim().slice(0, MAX_NAME)
}

/** Привести прочитанный JSON к валидному состоянию (мусор отбрасываем). */
export function normalizeState(raw) {
  const state = emptyState()
  if (!raw || typeof raw !== 'object') return state
  if (Array.isArray(raw.folders)) {
    const seen = new Set()
    for (const item of raw.folders) {
      if (!item || typeof item !== 'object') continue
      const id = typeof item.id === 'string' ? item.id.trim() : ''
      const workspaceId = typeof item.workspaceId === 'string' ? item.workspaceId.trim() : ''
      const name = normalizeName(item.name)
      if (id === '' || workspaceId === '' || name === '' || seen.has(id)) continue
      seen.add(id)
      state.folders.push({
        id,
        workspaceId,
        name,
        createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now(),
      })
    }
  }
  const folderIds = new Set(state.folders.map(folder => folder.id))
  if (raw.assignments && typeof raw.assignments === 'object' && !Array.isArray(raw.assignments)) {
    for (const [sessionId, folderId] of Object.entries(raw.assignments)) {
      if (sessionId.trim() === '' || typeof folderId !== 'string') continue
      if (!folderIds.has(folderId)) continue
      state.assignments[sessionId] = folderId
    }
  }
  return state
}

/** Прочитать состояние; отсутствующий файл — пустое состояние, битый — ошибка. */
export function loadState(file) {
  if (!existsSync(file)) return emptyState()
  const text = readFileSync(file, 'utf8')
  if (text.trim() === '') return emptyState()
  return normalizeState(JSON.parse(text))
}

/** Записать состояние атомарно (temp + rename). */
export function saveState(file, state) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  renameSync(tmp, file)
}

function fail(error) {
  return { ok: false, error }
}

/**
 * Применить действие к состоянию. Возвращает новое состояние (исходное не
 * мутируется) и результат для клиента.
 * @param state - текущее состояние.
 * @param action - объект тела запроса.
 */
export function applyAction(state, action) {
  const next = normalizeState(state)
  const kind = String(action?.action ?? '')
  const folderId = typeof action?.folderId === 'string' ? action.folderId.trim() : ''

  if (kind === 'create-folder') {
    const workspaceId = String(action?.workspaceId ?? '').trim()
    const name = normalizeName(action?.name)
    if (workspaceId === '') return fail('не указана рабочая область')
    if (name === '') return fail('нужно имя папки')
    if (next.folders.some(folder => folder.workspaceId === workspaceId && folder.name.toLowerCase() === name.toLowerCase())) {
      return fail(`папка «${name}» уже есть в этой рабочей области`)
    }
    const folder = { id: `f-${randomUUID()}`, workspaceId, name, createdAt: Date.now() }
    next.folders.push(folder)
    return { ok: true, folder, state: next }
  }

  if (kind === 'rename-folder') {
    const folder = next.folders.find(item => item.id === folderId)
    if (folder === undefined) return fail('папка не найдена')
    const name = normalizeName(action?.name)
    if (name === '') return fail('нужно имя папки')
    if (next.folders.some(item => item.id !== folderId && item.workspaceId === folder.workspaceId && item.name.toLowerCase() === name.toLowerCase())) {
      return fail(`папка «${name}» уже есть в этой рабочей области`)
    }
    folder.name = name
    return { ok: true, state: next }
  }

  if (kind === 'delete-folder') {
    if (!next.folders.some(item => item.id === folderId)) return fail('папка не найдена')
    next.folders = next.folders.filter(item => item.id !== folderId)
    for (const [sessionId, assigned] of Object.entries(next.assignments)) {
      if (assigned === folderId) delete next.assignments[sessionId]
    }
    return { ok: true, state: next }
  }

  if (kind === 'assign') {
    const sessionId = String(action?.sessionId ?? '').trim()
    if (sessionId === '') return fail('не указана сессия')
    if (!next.folders.some(item => item.id === folderId)) return fail('папка не найдена')
    next.assignments[sessionId] = folderId
    return { ok: true, state: next }
  }

  if (kind === 'unassign') {
    const sessionId = String(action?.sessionId ?? '').trim()
    if (sessionId === '') return fail('не указана сессия')
    delete next.assignments[sessionId]
    return { ok: true, state: next }
  }

  return fail('неизвестное действие')
}
