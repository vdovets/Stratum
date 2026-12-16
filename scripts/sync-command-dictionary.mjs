#!/usr/bin/env node
/**
 * @file scripts/sync-command-dictionary.mjs
 * @role Встраивает общий словарь команд (infra/command-dictionary/dictionary.json)
 *       в клиентскую половину плагина approval-explain. Клиент DSH грузит один
 *       файл, поэтому словарь лежит там же, но источник правды — JSON.
 * @uses fs, path, url
 * @invariants Блок между маркерами <command-dictionary:start/end> совпадает с JSON;
 *             --check ничего не пишет и выходит 1 при расхождении.
 *
 * Запуск:
 *   node scripts/sync-command-dictionary.mjs           # обновить client.js
 *   node scripts/sync-command-dictionary.mjs --check   # только проверить
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = path.join(ROOT, 'infra/command-dictionary/dictionary.json')
const TARGET = path.join(ROOT, 'infra/dsh-control/client.js')
const START = '    // <command-dictionary:start>'
const END = '    // <command-dictionary:end>'

/** Собрать блок словаря для встраивания в client.js. */
export function dictionaryBlock(dictionary) {
  return `${START}\n    const DICT = ${JSON.stringify(dictionary, null, 2)}\n${END}`
}

/** Прочитать текущий блок из client.js. */
export function currentBlock(text) {
  const from = text.indexOf(START)
  const to = text.indexOf(END)
  if (from < 0 || to < 0 || to < from) {
    throw new Error(`в ${TARGET} нет маркеров ${START} … ${END}`)
  }
  return text.slice(from, to + END.length)
}

/** Заменить блок словаря и вернуть новый текст client.js. */
export function embedDictionary(clientText, dictionary) {
  const block = dictionaryBlock(dictionary)
  const current = currentBlock(clientText)
  return clientText.replace(current, block)
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const check = process.argv.includes('--check')
  const dictionary = JSON.parse(fs.readFileSync(SOURCE, 'utf8'))
  if (!dictionary || typeof dictionary !== 'object' || !dictionary.commands || !dictionary.operators) {
    console.error('sync-command-dictionary: в dictionary.json нужны blocks commands и operators')
    process.exit(1)
  }
  const client = fs.readFileSync(TARGET, 'utf8')
  const next = embedDictionary(client, dictionary)
  if (check) {
    if (next !== client) {
      console.error('sync-command-dictionary: словарь в client.js отстал от dictionary.json — запустите node scripts/sync-command-dictionary.mjs')
      process.exit(1)
    }
    console.log('sync-command-dictionary: словарь синхронен')
  } else if (next === client) {
    console.log('sync-command-dictionary: без изменений')
  } else {
    fs.writeFileSync(TARGET, next)
    console.log(`sync-command-dictionary: обновлён ${path.relative(ROOT, TARGET)} (${dictionary.commands ? Object.keys(dictionary.commands).length : 0} команд)`)
  }
}
