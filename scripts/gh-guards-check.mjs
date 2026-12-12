#!/usr/bin/env node
/**
 * @file scripts/gh-guards-check.mjs
 * @role Проверка поля `guards:` в карточке сессии для CI: PR без стражей — красный job.
 * @usage node scripts/gh-guards-check.mjs --branch <head-ветка>
 * @invariants Только читает docs/sessions/*.md рабочего дерева; ничего не пишет.
 */
import { checkGuards, readCards, readBypass } from './lib/gh-guards.mjs'
import { pathToFileURL } from 'node:url'

export function run({ branch, files, bypass = '', body = '' }) {
  const check = checkGuards({ branch, files })
  if (check.ok) {
    console.log('стражи: ' + check.reason)
    return 0
  }
  // Причина обхода: явный флаг (локальный прогон) или маркер `guards-bypass:` в теле PR
  // (так его видит CI — флаг в workflow не передаётся, читается только PR_BODY).
  const reason = readBypass({ body, bypass })
  const traced = reason && body.toLowerCase().includes(reason.toLowerCase())
  if (traced) {
    console.log('внимание: гейт стражей обойдён — ' + reason)
    console.log('причина найдена в теле PR')
    return 0
  }
  if (reason) console.error('ошибка: причина обхода «' + reason + '» не найдена в теле PR')
  console.error('в шапке карточки сессии нужно: guards: логик N, навигатор M, методист K')
  console.error('и branch: с именем ветки (docs/spiral/protocol.md §7)')
  return 1
}

function main() {
  const argv = process.argv.slice(2)
  const index = argv.indexOf('--branch')
  const branch = (index >= 0 ? argv[index + 1] : '') || process.env.GITHUB_HEAD_REF || ''
  if (!branch) {
    console.error('использование: node scripts/gh-guards-check.mjs --branch <ветка>')
    return 2
  }
  const flag = argv.find((item) => item.startsWith('--allow-no-guards='))
  const bypass = flag ? flag.slice('--allow-no-guards='.length).replace(/^"|"$/g, '') : ''
  return run({ branch, files: readCards(process.cwd()), bypass, body: process.env.PR_BODY || '' })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main())
}
