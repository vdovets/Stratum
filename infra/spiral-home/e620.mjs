import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DESC_LIMIT = 100
const CATALOG_LIMIT = 800
const BYTES_PER_TOKEN = 3.8

function parseFront(file, text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/)
  const front = m ? m[1] : ''
  const body = m ? text.slice(m[0].length) : text
  const name = (front.match(/^name:\s*(.+)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '') || ''
  const description = (front.match(/^description:\s*(.+)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '') || ''
  return { name, description, body }
}

export function readModels(root) {
  const file = join(root, 'docs', 'models-by-task.json')
  let data
  try { data = JSON.parse(readFileSync(file, 'utf8')) } catch { return { present: false, rows: [], note: 'нет docs/models-by-task.json' } }
  const rows = Array.isArray(data.rows) ? data.rows : []
  const geminiUsed = data.gemini?.used !== false
  const free = data.freeOpenRouter || {}
  return {
    present: true,
    schema: 'models/1',
    updatedAt: data.updatedAt || null,
    scheduleFieldModel: data.scheduleFieldModel === true,
    scheduleNote: data.scheduleNote || 'в DSH-расписании нет поля model — модель не выбирается',
    gemini: { used: geminiUsed, note: data.gemini?.note || 'Gemini не использовать (удалён 16.12)' },
    freeOpenRouter: {
      allowed: free.allowed || 'только публичное/административное без секретов (класс A)',
      limits: free.limits || '20 RPM; 50–1000 в день; политика провайдера',
      secretsAllowed: free.secretsAllowed === true,
    },
    rules: Array.isArray(data.rules) ? data.rules : [],
    rows: rows.map((r) => ({ task: String(r.task || ''), model: String(r.model || ''), class: String(r.class || '—'), internal: r.internal === true, note: String(r.note || '') })),
  }
}

export function readSkills(root, { descLimit = DESC_LIMIT, catalogLimit = CATALOG_LIMIT } = {}) {
  const dir = join(root, '.agents', 'skills')
  let names = []
  try { names = readdirSync(dir).sort() } catch { return { present: false, count: 0, catalogChars: 0, catalogTokens: 0, fullChars: 0, fullTokens: 0, lazy: true, rows: [], errors: ['каталог .agents/skills не найден'], note: 'каталог скиллов не найден' } }
  const rows = []
  const errors = []
  for (const name of names) {
    const file = join(dir, name, 'SKILL.md')
    if (!existsSync(file)) continue
    const parsed = parseFront(file, readFileSync(file, 'utf8'))
    if (!parsed.name || !parsed.description) { errors.push(`скилл ${name}: пустые name/description`); continue }
    const catalogChars = parsed.name.length + 1 + parsed.description.length
    const fullChars = parsed.body.length
    if (parsed.description.length > descLimit) errors.push(`скилл ${name}: description ${parsed.description.length} симв. > ${descLimit}`)
    rows.push({
      name: parsed.name,
      descriptionChars: parsed.description.length,
      description: parsed.description,
      catalogChars,
      catalogTokens: Math.round(catalogChars / BYTES_PER_TOKEN),
      fullChars,
      fullTokens: Math.round(fullChars / BYTES_PER_TOKEN),
      lazy: true,
      trim: parsed.description.length > descLimit ? 'сократить description' : null,
    })
  }
  const catalogChars = rows.reduce((n, r) => n + r.catalogChars, 0)
  const fullChars = rows.reduce((n, r) => n + r.fullChars, 0)
  if (catalogChars > catalogLimit) errors.push(`каталог скиллов ${catalogChars} симв. > ${catalogLimit}`)
  const catalogTokens = Math.round(catalogChars / BYTES_PER_TOKEN)
  return {
    present: true,
    count: rows.length,
    catalogChars,
    catalogTokens,
    fullChars,
    fullTokens: Math.round(fullChars / BYTES_PER_TOKEN),
    lazy: true,
    rows,
    errors,
    note: `каталог ≈ ${catalogTokens} токенов; полный текст скиллов загружается лениво (по требованию); каталог — не главный рычаг экономии (основное — набор инструментов/схема/система)`,
  }
}

export function readCacheHealth(root) {
  const file = join(root, 'var', 'cache-health.json')
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (!data || data.schema !== 'cache-health/1') return { present: false, note: 'снимок var/cache-health.json неверного формата' }
    return { present: true, ...data }
  } catch {
    return { present: false, note: 'нет снимка var/cache-health.json — выполнить node scripts/cache-health.mjs --write; без выдуманных чисел' }
  }
}

export function loadModelsHealth(root) {
  return {
    schema: 'models-health/1',
    generatedAt: new Date().toISOString(),
    models: readModels(root),
    cache: readCacheHealth(root),
    skills: readSkills(root),
    note: 'честные данные: нет снимка/usage — пусто, модель не выбирается расписанием; секреты (C) никогда не отправляются',
  }
}
