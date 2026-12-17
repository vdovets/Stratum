#!/usr/bin/env node
/**
 * @file scripts/lib/session-debts.mjs
 * @role Разбор обязательного раздела «## Долги» в карточке сессии: у каждого
 *       пункта обязан быть исход (решён / перенесён / отклонён / допущение),
 *       «- нет» — только с записью «проверено: кем/когда/чем».
 * @exports debtSection, parseDebts, validateDebts, linkPaths, DEBT_HEADER
 *
 * Правило (18.12.2026, второе мнение): архив — когда нет пунктов без исхода.
 * Исходы:
 *   решён    — что сделано + ссылка (файл/URL/PR/T-ID)
 *   перенесён— карточка (`docs/sessions/*.md`) или T-ID
 *   отклонён — кем и почему
 *   допущение— принято, работа продолжена, дата проверки (YYYY-MM-DD)
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** Заголовок раздела — ровно «## Долги» (старые «## Долги закрыты…» не считаются). */
export const DEBT_HEADER = /^##\s+Долги\s*$/i

const OUTCOME_WORD = /(?:^|[\s—–,;:(\-])(решён|решен|перенесён|перенесен|отклонён|отклонен|допущение)(?=[\s:;,.)—–]|$)/iu
const DATE = /\d{4}-\d{2}-\d{2}/
const NONE_LINE = /^(?:долги\s*:?\s*)?нет(?=$|[^\p{L}])/iu
const LINK_PATH = /(?<![\w./-])((?:docs|scripts|infra|projects|inbox|\.github|\.cache)\/[A-Za-z0-9_./-]+)/gu
const LINK_REF = /https?:\/\/|#\d+|T-\d+|S-\d{4}-\d{2}-\d{4}|(?:docs|scripts|infra|projects|inbox|\.github|\.cache)\/[A-Za-z0-9_./-]+/
const TRANSFER_REF = /T-\d+|S-\d{4}-\d{2}-\d{4}|docs\/sessions\/[A-Za-z0-9_./-]+\.md|inbox\/[A-Za-z0-9_./-]+/

/** Строки раздела «## Долги» (до следующего заголовка) или null. */
export function debtSection(text) {
  const lines = String(text || '').split(/\r?\n/)
  const start = lines.findIndex((line) => DEBT_HEADER.test(line.trim()))
  if (start < 0) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i])) { end = i; break }
  }
  return lines.slice(start + 1, end)
}

function normalizeOutcome(word) {
  const w = String(word).toLowerCase().replace(/ё/g, 'е')
  if (w === 'допущение') return 'допущение'
  if (w === 'решен') return 'решён'
  if (w === 'перенесен') return 'перенесён'
  return 'отклонён'
}

/** Ссылки-пути в тексте долга (для проверки существования файла). */
export function linkPaths(text) {
  const out = []
  for (const match of String(text || '').matchAll(LINK_PATH)) {
    const path = match[1].replace(/[.,;:)]+$/, '')
    if (path && !out.includes(path)) out.push(path)
  }
  return out
}

/** Разбор раздела: пункты, исходы, отметка «нет» и «проверено:». */
export function parseDebts(text) {
  const lines = debtSection(text)
  if (lines === null) return { present: false, none: false, verified: '', items: [], open: [] }
  const body = lines.join('\n')
  const verifiedMatch = /проверено:\s*([^\n]+)/i.exec(body)
  const verified = verifiedMatch ? verifiedMatch[1].trim() : ''
  const items = []
  let none = false
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    if (!/^(?:\d+[.)]|[-*])\s/.test(line)) {
      if (NONE_LINE.test(line)) none = true
      continue
    }
    const raw = line.replace(/^(?:\d+[.)]|[-*])\s+/, '').trim()
    const bare = raw.replace(/\s*[—–-]\s*проверено:.*$/i, '').trim()
    if (NONE_LINE.test(bare)) { none = true; continue }
    const match = OUTCOME_WORD.exec(raw)
    const outcome = match ? normalizeOutcome(match[1]) : null
    const detail = match
      ? raw.slice(match.index + match[0].length).replace(/^[\s:;,.)—–-]+/, '').trim()
      : ''
    items.push({ raw, outcome, detail, open: !outcome })
  }
  if (items.length) none = false
  return { present: true, none, verified, items, open: items.filter((item) => item.open) }
}

/**
 * Проверка раздела по правилам архивации.
 * @param {string} text — карточка целиком
 * @param {{root?: string|null, today?: string}} [opts]
 * @returns {{present:boolean, none:boolean, verified:string, items:Array, open:Array, errors:string[], ok:boolean}}
 */
export function validateDebts(text, { root = null, today = new Date().toISOString().slice(0, 10) } = {}) {
  const parsed = parseDebts(text)
  const errors = []
  if (!parsed.present) {
    errors.push('нет раздела «Долги» (## Долги)')
    return { ...parsed, errors, ok: false }
  }
  if (!parsed.items.length && !parsed.none) {
    errors.push('раздел «Долги» пуст: нужен список долгов или «- нет» с «проверено:»')
  }
  if (parsed.none) {
    if (!parsed.verified) errors.push('«нет» без строки «проверено: кем/когда/чем»')
    else if (!DATE.test(parsed.verified)) errors.push('в «проверено» нет даты (кем/когда/чем)')
    else {
      const words = parsed.verified.replace(DATE, ' ').replace(/[^\p{L}]+/gu, ' ').trim().split(/\s+/).filter(Boolean)
      if (words.length < 2) errors.push('в «проверено» нужны кем и чем (не только дата)')
    }
  }
  for (const item of parsed.items) {
    const short = item.raw.length > 64 ? item.raw.slice(0, 61) + '…' : item.raw
    if (!item.outcome) {
      errors.push(`долг без исхода (решён/перенесён/отклонён/допущение): ${short}`)
      continue
    }
    if (item.outcome === 'решён') {
      if (!item.detail) errors.push(`«решён» без «что сделано»: ${short}`)
      else if (!LINK_REF.test(item.detail)) errors.push(`«решён» без ссылки: ${short}`)
    } else if (item.outcome === 'перенесён') {
      if (!TRANSFER_REF.test(item.detail)) errors.push(`«перенесён» без карточки/T-ID: ${short}`)
    } else if (item.outcome === 'отклонён') {
      if (!/\S+\s+\S+/.test(item.detail)) errors.push(`«отклонён» без «кем/почему»: ${short}`)
    } else if (item.outcome === 'допущение') {
      const date = DATE.exec(item.detail)
      if (!date) errors.push(`«допущение» без даты проверки: ${short}`)
      else if (date[0] < today) errors.push(`«допущение» просрочено (${date[0]}): ${short}`)
    }
    if (root) {
      for (const path of linkPaths(item.detail)) {
        if (!existsSync(join(root, path))) errors.push(`ссылка не найдена: ${path}`)
      }
    }
  }
  return { ...parsed, errors, ok: errors.length === 0 }
}
