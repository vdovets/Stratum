#!/usr/bin/env node
/**
 * @file scripts/circle-metric.mjs
 * @role Метрика «круга»: состояние бэклога, скорость за окно и доля повторов инцидентов.
 * @usage node scripts/circle-metric.mjs [--days 7] [--strict] [--json] [--quiet]
 * @invariants Только читает бэклог и журнал Спирали; ничего не пишет.
 *             Вердикт «круг» ставится только на данных: пустое окно — «не хватает данных»,
 *             а не «круг» (слепой страж не должен пугать). Без --strict код всегда 0.
 * @exports measure, verdict, readIncidents, countLines
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BACKLOG = join('docs', 'backlog.md')
const INCIDENTS = join('docs', 'spiral', 'incidents')
/** Порог «круг» по повторам: больше — виток тратится на переделки. */
const REPEAT_LIMIT = 0.4
/** Меньше датированных строк в окне — вердикт по скорости не выносим. */
const MIN_ROW_SAMPLE = 5

/** Строки бэклога: всего и отдельно те, где дата попадает в окно. */
/** Первая настоящая дата строки: идентификаторы вида S-2026-12-0045 дают «2026-12-00». */
export function rowDate(line) {
  for (const match of String(line).matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) {
    const [all, y, m, d] = match
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) return all
  }
  return null
}

/** Раздел, строки которого перенесены из очереди, а не заведены в окне. */
/** Раздел свода: любое «## Свод…» и «## Из регламента» — строки оттуда пришли из очереди. */
export const IMPORTED_SECTION = /^##\s*(?:(?:из регламента|свод)|.*:\s*свод)/i

export function countLines(text, since) {
  const total = { closed: [], open: [] }
  const window = { closed: [], opened: [] }
  let undated = 0
  let imported = 0
  let section = ''
  let unknownSections = 0
  for (const line of text.split(/\r?\n/)) {
    if (/^##\s/.test(line)) {
      section = line
      if (/свод/i.test(line) && !IMPORTED_SECTION.test(line)) unknownSections += 1
      continue
    }
    const mark = /^\s*[-*]\s*(?:\*\*)?\[( |x)\]/i.exec(line)
    if (!mark) continue
    const isClosed = mark[1].toLowerCase() === 'x'
    const row = { line: line.trim().slice(0, 90) }
    ;(isClosed ? total.closed : total.open).push(row)
    const date = rowDate(line)
    if (!date) { undated += 1; continue }
    if (date < since) continue
    // Строка из недельного свода — это долг, найденный раньше и только теперь
    // записанный в бэклог. Она остаётся в окне (иначе рост долгов прячется), но
    // помечается перенесённой: вердикт по скорости считает только новые.
    // Только по разделу: слово «перенесено» в тексте строки встречается и у настоящих
    // долгов («перенесено на вечер»), и такая эвристика прятала бы рост.
    const moved = !isClosed && IMPORTED_SECTION.test(section)
    if (moved) imported += 1
    ;(isClosed ? window.closed : window.opened).push({ ...row, day: date, moved })
  }
  return { total, window, undated, imported, unknownSections }
}

/** Замер: состояние бэклога, скорость окна и повторы инцидентов в окне. */
export function measure({ backlog = '', incidents = [], days = 7, now = new Date() } = {}) {
  const since = new Date(now.getTime() - days * 864e5).toISOString().slice(0, 10)
  const { total, window, undated, imported, unknownSections } = countLines(backlog, since)
  const recent = incidents.filter((item) => String(item.at || '').slice(0, 10) >= since)
  const repeats = recent.filter((item) => item.repeat_of)
  const classes = {}
  for (const item of repeats) {
    const key = item.class || '?'
    classes[key] = (classes[key] || 0) + 1
  }
  const sample = window.closed.length + window.opened.length
  const fresh = window.opened.filter((row) => !row.moved).length
  return {
    since,
    days,
    total: { closed: total.closed.length, open: total.open.length },
    window: { closed: window.closed.length, opened: window.opened.length, fresh, sample },
    undated,
    imported,
    unknownSections,
    incidents: {
      total: recent.length,
      repeats: repeats.length,
      share: recent.length ? Math.round((repeats.length / recent.length) * 100) / 100 : 0,
      classes,
    },
  }
}

/**
 * Вердикт: `yes` — круг, `no` — не круг, `unknown` — мало данных.
 * Круг ставится по двум независимым признакам: слишком много повторов в окне
 * или в окне заведено не меньше долгов, чем закрыто.
 */
export function verdict(result) {
  const reasons = []
  let known = false
  const incidents = result.incidents || {}
  const window = result.window || {}
  if ((incidents.total || 0) > 0) {
    known = true
    if ((incidents.share || 0) >= REPEAT_LIMIT) reasons.push(`повторов ${Math.round((incidents.share || 0) * 100)} % от инцидентов окна`)
  }
  if ((window.sample || 0) >= MIN_ROW_SAMPLE) {
    known = true
    const fresh = window.fresh === undefined ? window.opened || 0 : window.fresh
    if (fresh >= (window.closed || 0)) reasons.push(`в окно заведено ${fresh} ≥ закрыто ${window.closed} (перенесённые не в счёт)`)
  }
  // Правило 0021 §3: класс, повторённый третий раз, — уже не заметка, а гейт.
  const worst = Object.entries(incidents.classes || {}).sort((a, b) => b[1] - a[1])[0]
  const gate = worst && worst[1] >= 3 ? { cls: worst[0], count: worst[1] } : null
  if (!known) return { circle: 'unknown', reasons: ['мало данных: в окне нет ни инцидентов, ни датированных строк'], gate }
  return { circle: reasons.length ? 'yes' : 'no', reasons, gate }
}

/** Все инциденты журнала (все месяцы), построчно; битые строки пропускаются. */
export function readIncidents(root = ROOT) {
  let names = []
  try { names = readdirSync(join(root, INCIDENTS)).filter((name) => name.endsWith('.jsonl')).sort() } catch { return [] }
  const items = []
  for (const name of names) {
    for (const line of readFileSync(join(root, INCIDENTS, name), 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue
      try { items.push(JSON.parse(line)) } catch { /* битую строку поймает свой тест журнала */ }
    }
  }
  return items
}

/** Короткая сводка для Telegram: цифры и вердикт, без ссылок и разметки. */
export function telegramText(result, decision) {
  const pct = Math.round(result.incidents.share * 100)
  const classes = Object.entries(result.incidents.classes).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => `${k} ${v}`).join(', ')
  const lines = [
    `Круг за ${result.days} дн.: закрыто ${result.window.closed} / заведено ${result.window.opened}` +
      (result.imported ? ` (из них перенесено ${result.imported})` : '') +
      `, новых ${result.window.fresh}; бэклог ${result.total.closed}/${result.total.open}`,
    `инцидентов ${result.incidents.total}, повторов ${result.incidents.repeats} (${pct} %)${classes ? ' — ' + classes : ''}`,
  ]
  if (result.unknownSections) lines.push(`разделов не распознано: ${result.unknownSections}`)
  if (decision.circle === 'yes') {
    lines.push('вердикт: круг — ' + decision.reasons.join('; '))
    lines.push('следующий виток: только гейты (0021)')
  } else if (decision.circle === 'unknown') {
    lines.push('вердикт: не хватает данных')
  } else {
    lines.push('вердикт: не круг — закрыто больше, чем заведено')
  }
  return lines.join('\n')
}

/** Отправка в тему: конфиг docs/spiral/notify.json, токен — /run/secrets/tgbridge.env. */
async function sendTelegram(text, configPath) {
  if (!existsSync(configPath)) {
    console.error('нет конфига отправки: ' + configPath)
    return 2
  }
  const conf = JSON.parse(readFileSync(configPath, 'utf8'))
  const token = (readFileSync('/run/secrets/tgbridge.env', 'utf8').match(/^BOT_TOKEN=(.+)$/m) || [])[1]
  if (!conf.chat || !token) {
    console.error('нет чата в конфиге или BOT_TOKEN в /run/secrets/tgbridge.env')
    return 2
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: conf.chat, message_thread_id: conf.thread, text: text.slice(0, 4000), disable_web_page_preview: true }),
  })
  const json = await res.json()
  if (!json.ok) {
    console.error('Telegram отказал: ' + json.description)
    return 1
  }
  console.log(`отправлено в тему ${conf.thread} · message ${json.result.message_id}`)
  return 0
}

async function main() {
  const args = process.argv.slice(2)
  const value = (name, fallback) => {
    const i = args.indexOf(name)
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback
  }
  // Незнакомый флаг — отказ: молча проигнорированный --tg давал код 0 без отправки.
  const KNOWN = new Set(['--days', '--strict', '--json', '--quiet', '--tg', '--dry', '--config'])
  const unknown = args.filter((arg) => arg.startsWith('--') && !KNOWN.has(arg))
  if (unknown.length) {
    console.error('ошибка: неизвестный флаг ' + unknown.join(', ') + ' — известные: ' + [...KNOWN].join(', '))
    return 2
  }
  const days = Number(value('--days', 7))
  if (!Number.isFinite(days) || days <= 0) {
    console.error('ошибка: --days — положительное число дней')
    return 2
  }
  const quiet = args.includes('--quiet')
  const json = args.includes('--json')
  const strict = args.includes('--strict')
  const result = measure({ backlog: readFileSync(join(ROOT, BACKLOG), 'utf8'), incidents: readIncidents(), days })
  const decision = verdict(result)
  const failed = strict && decision.circle === 'yes'
  if (json) {
    console.log(JSON.stringify({ ...result, ...decision }, null, 2))
    return failed ? 1 : 0
  }
  if (!quiet) {
    console.log(`бэклог: закрыто ${result.total.closed}, открыто ${result.total.open} (без даты ${result.undated})`)
    console.log(`окно ${result.days} дн. с ${result.since}: закрыто ${result.window.closed}, заведено ${result.window.opened}` +
      (result.imported ? ` (из них перенесено из очереди ${result.imported})` : '') +
      `, новых ${result.window.fresh}, строк с датой ${result.window.sample}`)
    console.log(`инцидентов ${result.incidents.total}, повторов ${result.incidents.repeats} (${Math.round(result.incidents.share * 100)} %)` +
      (Object.keys(result.incidents.classes).length ? ' — по классам: ' + Object.entries(result.incidents.classes).map(([k, v]) => `${k} ${v}`).join(', ') : ''))
  }
  if (decision.gate && !quiet) {
    console.log(`по 0021: класс ${decision.gate.cls} повторён ${decision.gate.count} раз — нужен гейт, а не заметка`)
  }
  if (args.includes('--tg')) {
    const text = telegramText(result, decision)
    if (args.includes('--dry')) {
      console.log('[dry] — сообщение в Telegram —\n' + text)
      return 0
    }
    return await sendTelegram(text, value('--config', join(ROOT, 'docs', 'spiral', 'notify.json')))
  }
  if (decision.circle === 'yes') {
    console.log('вердикт: круг — ' + decision.reasons.join('; '))
    console.log('по решению 0021 следующий виток — только гейты, без новой функциональности')
    return failed ? 1 : 0
  }
  if (decision.circle === 'unknown') {
    console.log('вердикт: не хватает данных — ' + decision.reasons[0])
    return 0
  }
  if (!quiet) console.log('вердикт: не круг — закрыто больше, чем заведено, повторов в норме')
  return 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main())
