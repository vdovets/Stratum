// gh-guards — гейт «стражи до публикации»: PR не открывается, пока в карточке
// сессии нет пройденных стражей.
//
// Зачем: правило «публикация — последней» живёт в docs/spiral/protocol.md §7 и
// не исполнилось пятый раз (S-2026-12-0003, 0031, 0034, 0045, 0050). Карточка
// сессии — долговечный артефакт, поэтому признак пройденных стражей ставится
// в неё полем `guards:` и проверяется здесь, а не в чате.
//
// Формат поля: `guards: логик 3, навигатор 2, методист 1`. До прогона —
// `guards: pending`. Нет поля — считаем pending.
//
// Карточка со статусом «влито» или «архив» — история: она может называть много
// веток, гейт её не судит (PR по таким веткам больше не открывают).
//
// Второе условие: карточка называет одну ветку. Запись «a + b» — это несколько
// PR на одну сессию; гейт их пропускал по очереди, а проверки гоняли вручную
// (повтор S-2026-12-0057). Обход — `--allow-no-guards="причина"` с той же
// причиной в теле PR, как и у pending.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const CARDS_DIR = 'docs/sessions'

export function frontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  return match ? match[1] : ''
}

/** Значение `branch:` из шапки карточки; пустая строка, если поля нет. */
export function cardBranch(text) {
  const line = frontMatter(text).split(/\r?\n/).find((item) => item.startsWith('branch:'))
  return line ? line.slice('branch:'.length).trim() : ''
}

/**
 * История веток сессии из поля `branches:`: `[a, b]` или `a, b`.
 * Ветка — расходник (влилась и удалилась), сессия живёт дальше, поэтому история
 * не смешивается с `branch:` — там ровно одна активная (14.12).
 */
export function cardBranchesHistory(text) {
  const line = frontMatter(text).split(/\r?\n/).find((item) => item.startsWith('branches:'))
  if (!line) return []
  return line.slice('branches:'.length).replace(/^\s*\[|\]\s*$/g, '').split(/[,+]/).map((item) => item.trim()).filter(Boolean)
}

/** Значение `status:` из шапки карточки: «в работе» — по умолчанию, если поля нет. */
export function cardStatus(text) {
  const line = frontMatter(text).split(/\r?\n/).find((item) => item.startsWith('status:'))
  return line ? line.slice('status:'.length).trim() : 'в работе'
}

/** Русская форма числа: 1 ветку, 2 ветки, 5 веток. */
export function plural(n, one, few, many) {
  const tail = n % 100
  if (tail >= 11 && tail <= 14) return `${n} ${many}`
  const last = n % 10
  if (last === 1) return `${n} ${one}`
  if (last >= 2 && last <= 4) return `${n} ${few}`
  return `${n} ${many}`
}

/**
 * Состояние стражей по тексту карточки: pending | done, плюс числа находок.
 * pending — поля нет, оно пустое или содержит `pending`.
 */
export function guardsState(text) {
  const head = frontMatter(text)
  if (!head) return { state: 'pending', reason: 'в карточке нет шапки ---' }
  const line = /^guards:\s*(.*)$/m.exec(head)
  if (!line) return { state: 'pending', reason: 'в шапке карточки нет поля guards' }
  const value = line[1].trim()
  if (!value || /^pending\b/i.test(value)) return { state: 'pending', reason: 'guards: pending' }
  const num = (re) => {
    const found = re.exec(value)
    return found ? Number(found[1]) : null
  }
  const logic = num(/логик\s*(\d+)/i)
  const navigator = num(/навигатор\s*(\d+)/i)
  const methodist = num(/методист\s*(\d+)/i)
  if (logic === null || navigator === null || methodist === null) {
    return { state: 'pending', reason: 'в guards нет чисел логика, навигатора и методиста' }
  }
  return { state: 'done', logic, navigator, methodist }
}

/** Карточки, которые называют нашу ветку: активной (`branch:`) или в истории (`branches:`). */
export function cardsForBranch(branch, files) {
  return files.filter((file) => {
    if (!file.path.startsWith(CARDS_DIR + '/') || !file.path.endsWith('.md')) return false
    if (branchTokens(file.text).includes(branch)) return true
    return cardBranchesHistory(file.text).includes(branch)
  })
}

/** Ветки, которые называет шапка карточки: `a + b`, `a, b` и `a → b` — одна сессия. */
export function branchTokens(text) {
  return cardBranch(text).split(/[→,+]|\s\+\s/).map((item) => item.trim()).filter(Boolean)
}

/**
 * Решение гейта. Карточки для ветки нет — отказ (fail-closed): иначе сессия без
 * поля branch: тихо проходит мимо стражей. Обход — флаг с причиной в gh-pr.mjs.
 */
export function checkGuards({ branch, files }) {
  const cards = cardsForBranch(branch, files)
  if (cards.length === 0) {
    return { ok: false, reason: 'карточки сессии для ветки нет (поле branch: в шапке)', card: null }
  }
  const card = cards[0]
  const state = guardsState(card.text)
  if (state.state === 'pending') {
    return { ok: false, reason: `${card.path}: ${state.reason}`, card: card.path, state }
  }
  const branches = branchTokens(card.text)
  const closed = /^(влито|архив)$/i.test(cardStatus(card.text))
  if (branches.length > 1 && !closed) {
    // AGENTS §Параллельные сессии п.11 (ред. 14.12): активная ветка одна, история
    // влитых — в поле `branches:`. Пока правило жило в `branch:`, каждая сессия
    // со вторым PR попадала в «нельзя» и обходила гейт флагом (9 карточек из 148).
    return {
      ok: false,
      reason: card.path + ': в поле branch: ' + plural(branches.length, 'ветку', 'ветки', 'веток') +
        ' (' + branches.slice(0, 3).join(', ') + (branches.length > 3 ? ', …' : '') +
        ') — оставьте одну активную, влитые перенесите в branches: (AGENTS п.11)',
      card: card.path,
      state,
    }
  }
  return { ok: true, reason: `${card.path}: логик ${state.logic}, навигатор ${state.navigator}, методист ${state.methodist}`, card: card.path, state }
}

/**
 * Маркер обхода в теле PR — единственное место, откуда CI узнаёт причину:
 * локальный `--allow-no-guards` в workflow не передаётся, а job читает только тело.
 * Пример строки: `guards-bypass: правка журнала деплоя`.
 */
export function bypassMarker(reason) {
  return 'guards-bypass: ' + String(reason || '').trim()
}

/** Причина обхода из тела PR: явный флаг важнее маркера. */
export function readBypass({ body = '', bypass = '' } = {}) {
  if (bypass) return String(bypass).trim()
  const match = /^\s*guards-bypass:\s*(.+)$/mi.exec(String(body || ''))
  return match ? match[1].trim() : ''
}

/** Добавить маркер в тело, если его там нет (идемпотентно). */
export function withBypassMarker(body, reason) {
  const text = String(body || '')
  const reasonText = String(reason || '').trim()
  if (!reasonText) return text
  if (/^\s*guards-bypass:/mi.test(text)) return text
  return (text ? text.replace(/\s+$/, '') + '\n\n' : '') + bypassMarker(reasonText) + '\n'
}

/** Читает карточки сессий из рабочего дерева (без сети и без git). */
export function readCards(root = process.cwd()) {
  const dir = join(root, CARDS_DIR)
  let entries = []
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  return entries
    .filter((name) => name.endsWith('.md'))
    .map((name) => {
      const path = `${CARDS_DIR}/${name}`
      try {
        return { path, text: readFileSync(join(dir, name), 'utf8') }
      } catch {
        return null
      }
    })
    .filter(Boolean)
}
