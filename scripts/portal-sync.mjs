#!/usr/bin/env node
/**
 * @file scripts/portal-sync.mjs
 * @role Правило «продукт меняется — страница портала меняется в том же PR»:
 *       проверка по диффу, подсказка, обход с причиной.
 * @usage node scripts/portal-sync.mjs --check [--base origin/main]
 *        node scripts/portal-sync.mjs --hint
 *        node scripts/portal-sync.mjs --check --files a.js,b.md --body "text"
 * @invariants Не ходит в сеть; в CI читает причину обхода из тела PR (маркер
 *             `portal-bypass:`), потому что флаг в workflow не передаётся.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/**
 * Области продукта и страницы, которые их описывают. Новая область — строка здесь;
 * страница без строки в списке не считается обновлённой.
 */
export const AREAS = [
  {
    name: 'бот',
    // Только код бота: бамп версии и CHANGELOG страницу не требуют.
    paths: ['projects/tgbridge/src/'],
    // Строже с 12.12: схема одна страницу не заменяет — нужен текст «что умеет».
    pages: ['docs/portal/bot-features.md'],
    // С 13.12 гейт смотрит не только на строки, но и на смысл: у страницы
    // должны быть названные разделы. Пустые строки зелёного не дают.
    sections: ['## Что умеет', '## Как это работает'],
    minLines: 5,
    hint: 'страница «Бот» — docs/portal/bot-features.md (что умеет), минимум 5 строк; схема bot-flow.svg дополняет, но одна не считается',
  },
  {
    name: 'бэкап',
    paths: ['infra/backup/', 'scripts/install-backup-freshness.sh'],
    pages: ['docs/backup-checks.md'],
    hint: 'страница «Бэкапы» — docs/backup-checks.md (что уходит, куда, сколько комплектов, как проверить)',
  },
  {
    // Проверки журнала: скрипт отчёта и страница-полигон меняются вместе —
    // иначе «не проверялось» снова станет невидимым (14.12).
    name: 'проверки журнала',
    paths: ['scripts/journal-check.mjs'],
    pages: ['docs/journal-tests.md', 'docs/portal/journal_tests.py'],
    minLines: 1,
    hint: 'проверки журнала меняются — обновите docs/journal-tests.md или сборщик страницы docs/portal/journal_tests.py',
  },
  {
    // Плагины DSH, приёмник, MCP — всё, что ставится как отдельный процесс или
    // расширение. Каталоги перечислены явно: новый каталог обязан появиться здесь,
    // иначе тест покрытия скажет, что он ничей (урок 13.12).
    name: 'плагины и приёмник',
    paths: [
      'infra/approval-explain/', 'infra/approvals-plugin/', 'infra/command-dictionary/', 'infra/dsh/', 'infra/dsh-ai-proxy/', 'infra/dsh-next/', 'infra/dsh-control/', 'infra/school/',
      'infra/dsh-laptop/', 'infra/dsh-laptop-mcp/', 'infra/laptop-proxy/', 'infra/laptop-bridge/',
      'infra/dsh-memory-local/', 'infra/dsh-plane-mcp/', 'infra/dsh-push/', 'infra/dsh-pwa/', 'infra/dsh-reconnect/',
      'infra/dsh-registry/', 'infra/dsh-session-folders/',
      'infra/dsh-agent-diet/', 'infra/dsh-deferred-tools/', 'infra/dsh-no-ai-window/', 'infra/dsh-spiral-guards/', 'infra/dsh-token-tweaks/', 'infra/dsh-vision-guard/', 'infra/dsh-session-handoff/', 'infra/dsh-one-gate/', 'infra/dsh-genui-session/',
      'infra/dsh-spiral-dispatcher/', 'infra/spiral-home/', 'infra/spiral-adapter/', 'infra/spiral-notes/', 'infra/spiral-bookmarks/', 'infra/spiral-finance/',
      'infra/dsh-stratum-mcp/', 'infra/dsh-tags/', 'infra/ingress/', 'infra/pwa/',
      'infra/questions-plugin/', 'infra/search/', 'infra/search-mcp/', 'infra/stratum-mcp/',
      'infra/stt/', 'infra/vscode-dsh-sessions/', 'infra/vscode-token-sync/', 'infra/code/', 'infra/ioainet-volume/', 'infra/dsh-attachments/', 'infra/ioainet-migration/', 'infra/memory-vault/',
      'infra/liveshare-relay/', 'infra/dsh-public-session-link/',
    ],
    pages: ['docs/portal/plugins.md', 'docs/portal/mcp.md', 'docs/portal/second-opinion.md',
      'docs/portal/perplexity.md', 'docs/portal/tools.md'],
    minLines: 3,
    hint: 'страница «Плагины», «MCP» или «Второе мнение», минимум 3 строки',
  },
  {
    name: 'шина событий',
    paths: ['scripts/lib/spiral-events.mjs', 'scripts/spiral-event.mjs', 'scripts/spiral-events.test.mjs'],
    pages: ['docs/portal/spiral.md'],
    minLines: 1,
    hint: 'шина событий Спирали — страница «Спираль» docs/portal/spiral.md (события, модули, находки)',
  },
  {
    // Таймеры, бэкапы, панели и прочая инфраструктура без отдельного продукта:
    // страница — README раздела задач или сам портал.
    name: 'таймеры и панели',
    paths: [
      'infra/auth/', 'infra/btc/', 'infra/counter/', 'infra/journal-tests/',
      'infra/kuma/', 'infra/memory-search/', 'infra/ollama/', 'infra/ops-runner/', 'infra/plane/',
      'infra/portal/', 'infra/registry/',
      'infra/tasks/', 'infra/reglament/', 'infra/dispatcher/',
      'infra/tgbridge/', 'infra/tgbridge-test/','infra/x-ui/', 'infra/xrdp/',
    ],
    pages: ['docs/tasks/README.md', 'docs/portal/README.md', 'docs/portal/memory.md', 'docs/portal/plugins.md', 'docs/vpn-xray-xrdp.md'],
    minLines: 1,
    hint: 'README раздела (docs/tasks/README.md), docs/vpn-xray-xrdp.md или страница портала',
  },
  {
    name: 'крипто',
    paths: ['projects/crypto/'],
    pages: ['docs/portal/crypto.md'],
    minLines: 3,
    hint: 'страница «Крипта» — docs/portal/crypto.md (что собираем, где смотреть, что дальше), минимум 3 строки',
  },
  {
    // Карта знаний — источник страницы knowledge.html (docs/portal/knowledge_page.py):
    // отдельного md-файла у страницы нет, поэтому обновлением считается сама карта.
    // Без этой области правка карты/скрипта проходила зелёной случайно (S-2026-12-0114).
    name: 'карта знаний',
    paths: ['docs/knowledge-map.md', 'scripts/knowledge-map.mjs'],
    pages: ['docs/knowledge-map.md'],
    // Карта сама страница: изменение втч. удаление строки — обновление.
    selfPage: true,
    hint: 'страница «Карта знаний» (knowledge.html) собирается из docs/knowledge-map.md — обновите карту: docs/knowledge-map.md',
  },
  {
    name: 'портал',
    // Сайт Спирали — тоже витрина, а не «продукт с таймером»: страница ему не нужна,
    // он сам страница (infra/spiral-site).
    paths: ['docs/portal/', 'docs/recon/', 'docs/security.md', 'docs/inventory.md', 'infra/spiral-site/'],
    pages: ['docs/portal/', 'docs/recon/', 'docs/security.md', 'docs/inventory.md'],
    minLines: 1,
    hint: 'источники портала меняются самим PR — отдельная страница не нужна',
  },
]

/**
 * Изменённые файлы от базы. Ошибка git — исключение, а не пустой список:
 * слепой гейт говорит «можно» (урок 10.12), поэтому вызывающий обязан упасть.
 */
export function changedFiles({ base = 'origin/main', files = null, git = defaultGit } = {}) {
  if (files) return files.filter(Boolean)
  const list = git(['diff', '--name-only', '--merge-base', base, 'HEAD'])
  const all = new Set(String(list).split('\n').filter(Boolean))
  for (const file of workingTreeFiles({ git })) all.add(file)
  return [...all]
}

export function defaultGit(args) {
  return execFileSync('git', args, { encoding: 'utf8' })
}

/**
 * Файлы рабочего дерева: изменённые, staged и неотслеживаемые.
 * Гейт обязан видеть их: иначе «продуктовых правок нет» на незакоммиченной
 * правке — ложная зелень (S-2026-12-0109).
 */
export function workingTreeFiles({ git = defaultGit } = {}) {
  const raw = git(['status', '--porcelain=v1', '--untracked-files=all'])
  return String(raw).split('\n').filter(Boolean).flatMap((line) => {
    const value = line.slice(3).trim()
    const paths = value.includes(' -> ') ? value.split(' -> ') : [value]
    return paths.map((path) => path.replace(/^"|"$/g, '')).filter(Boolean)
  })
}

/** Незакоммиченные правки портала: их нельзя выдать за «продуктовых правок нет». */
export function uncommittedPortalFiles({ git = defaultGit } = {}) {
  return workingTreeFiles({ git }).filter((file) => file.startsWith('docs/portal/'))
}

/**
 * Сколько строк добавлено по каждому файлу (для проверки глубины страницы).
 * Бинарные файлы отдают «-» — считаем ноль. Учитываем и рабочее дерево:
 * незакоммиченная страница должна закрывать правило до коммита.
 */
export function changedLineStats({ base = 'origin/main', git = defaultGit } = {}) {
  const out = {}
  const add = (raw) => {
    for (const line of String(raw).split('\n')) {
      if (!line.trim()) continue
      const [added, , ...rest] = line.split('\t')
      const file = rest.join('\t')
      if (!file) continue
      out[file] = { added: (out[file]?.added || 0) + (added === '-' ? 0 : Number(added) || 0) }
    }
  }
  add(git(['diff', '--numstat', '--merge-base', base, 'HEAD']))
  add(git(['diff', '--numstat']))
  add(git(['diff', '--numstat', '--cached']))
  return out
}

/** Явная страница из тела PR: `portal-page: docs/portal/memory.md`. */
export function readPageMarker({ body = '' } = {}) {
  const match = /^\s*portal-page:\s*(docs\/portal\/[\w./-]+\.md)\s*$/mi.exec(String(body || ''))
  return match ? match[1] : ''
}

/** Причина обхода: явный флаг важнее маркера в теле PR. */
export function readBypass({ body = '', bypass = '' } = {}) {
  if (bypass) return String(bypass).trim()
  const match = /^\s*portal-bypass:\s*(.+)$/mi.exec(String(body || ''))
  return match ? match[1].trim() : ''
}

/**
 * Проверка правила.
 * @returns {{ok: boolean, areas: Array<{name:string, pages:string[], hint:string}>,
 *           reason: string, bypassed?: string}}
 */
export function checkPortal({ files = [], stats = null, contents = null, body = '', bypass = '' } = {}) {
  if (!Array.isArray(files)) {
    return { ok: false, areas: [], reason: 'не удалось получить список изменённых файлов (проверьте --base)' }
  }
  const touched = AREAS.filter((area) => files.some((file) => area.paths.some((p) => file.startsWith(p))))
  const product = touched.filter((area) => area.name !== 'портал')
  // Классификатор угадывает по пути и ошибается (infra/dsh → «плагины»). Если автор
  // назвал страницу явно и она в диффе — не гадаем (решение 14.12).
  const marker = readPageMarker({ body })
  if (product.length && marker && files.includes(marker)) {
    return { ok: true, areas: product, reason: 'страница названа явно: ' + marker }
  }
  if (product.length === 0) {
    if (touched.some((area) => area.name === 'портал')) {
      return { ok: true, areas: [], reason: 'источники портала меняются самим PR — отдельная страница не нужна' }
    }
    return { ok: true, areas: [], reason: 'продуктовых правок нет — страница не нужна' }
  }
  // Глубина: страница должна не просто появиться в диффе, а измениться на
  // minLines строк (без статистики глубину не судим — так работают тесты и --files).
  const covered = (area) => {
    const pages = files.filter((file) => area.pages.some((p) => file.startsWith(p)))
    if (!pages.length) return false
    // Смысл: у страницы должны быть названные разделы (строки сами по себе
    // зелёного не дают — можно набить пустыми).
    if (area.sections && area.sections.length && contents) {
      const text = pages.map((file) => contents[file] || '').join('\n')
      const missingSections = area.sections.filter((section) => !text.includes(section))
      if (missingSections.length) return false
    }
    if (area.selfPage) return true
    if (!stats) return true
    const added = pages.reduce((n, file) => n + (Number(stats[file] && stats[file].added) || 0), 0)
    return added >= (area.minLines ?? 1)
  }
  const missing = product.filter((area) => !covered(area))
  const shallow = missing.filter((area) => {
    const pages = files.filter((file) => area.pages.some((p) => file.startsWith(p)))
    if (!pages.length) return false
    if (area.sections && area.sections.length && contents) {
      const text = pages.map((file) => contents[file] || '').join('\n')
      if (area.sections.some((section) => !text.includes(section))) return true
    }
    return false
  })
  if (missing.length === 0) {
    return { ok: true, areas: product, reason: 'страницы обновлены: ' + product.map((a) => a.name).join(', ') }
  }
  const reason = readBypass({ body, bypass })
  if (reason) return { ok: true, areas: missing, reason: 'обход: ' + reason, bypassed: reason }
  if (shallow.length) {
    return {
      ok: false,
      areas: shallow,
      reason: 'страница есть, но без нужных разделов: ' +
        shallow.map((area) => area.name + ' — ' + area.sections.join(', ')).join('; '),
    }
  }
  return {
    ok: false,
    areas: missing,
    reason: 'продукт меняется, а страница портала — нет',
  }
}

function main(argv = process.argv.slice(2)) {
  const has = (flag) => argv.includes(flag)
  const opt = (name, def = '') => {
    const i = argv.indexOf(name)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : def
  }
  const flag = (name) => {
    const item = argv.find((a) => a.startsWith(name + '='))
    return item ? item.slice(name.length + 1) : ''
  }

  if (has('--hint') || argv.length === 0) {
    console.log('Правило: продукт меняется — страница портала меняется в том же PR.')
    for (const area of AREAS) {
      console.log(`- ${area.name}: ${area.hint}`)
    }
    console.log('Проверка: node scripts/portal-sync.mjs --check [--base origin/main]')
    console.log('Обход: --allow-no-portal="причина" и маркер portal-bypass: причина в теле PR.')
    return 0
  }

  const files = opt('--files') ? opt('--files').split(',').map((s) => s.trim()).filter(Boolean) : null
  const flagName = '--allow-no-portal'
  const bypass = flag(flagName) || (argv.includes(flagName) ? opt(flagName, '') : '')
  let changed = null
  let stats = null
  let contents = null
  let portalWorking = []
  try {
    changed = changedFiles({ base: opt('--base', 'origin/main'), files })
    portalWorking = files ? [] : uncommittedPortalFiles()
    stats = files ? null : changedLineStats({ base: opt('--base', 'origin/main') })
    // Смысл проверяем по тексту страниц: собираем содержимое тех, что в диффе.
    contents = {}
    if (changed) {
      for (const area of AREAS) {
        for (const page of area.pages) {
          if (!page.endsWith('.md') && !page.endsWith('.svg')) continue
          if (!changed.some((file) => file.startsWith(page))) continue
          try { contents[page] = readFileSync(page, 'utf8') } catch { /* файла нет — sections не пройдут */ }
        }
      }
    }
  } catch (e) {
    // Fail-closed: без диффа проверять нечего, а «чисто» было бы враньём.
    console.error('портал: не смог получить дифф (' + (e.message.split('\n')[0]) + ') — проверьте --base')
    return 2
  }
  if (portalWorking.length) {
    console.error('портал: незакоммиченные правки docs/portal (' + portalWorking.join(', ') + ') — закоммитьте перед проверкой, иначе они не попадут в HEAD')
    return 1
  }
  const result = checkPortal({
    files: changed,
    stats,
    contents,
    body: process.env.PR_BODY || opt('--body'),
    bypass,
  })
  if (result.ok) {
    console.log('портал: ' + result.reason)
    return 0
  }
  console.error('портал: ' + result.reason)
  for (const area of result.areas) console.error(`  ${area.name} → обновите: ${area.hint}`)
  console.error('обоснованный обход: --allow-no-portal="причина" и portal-bypass: причина в теле PR')
  return 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main()
}
