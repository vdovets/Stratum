#!/usr/bin/env node
// Настройки публичного зеркала: описание, сайт, темы.
// Токен читается из PUBLIC_MIRROR_TOKEN или secrets/gh-token и никогда не печатается.
// Социальная обложка через API GitHub недоступна — её ставит владелец в Settings.
import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = 'vdovets/spiral_stratum'
const API = 'https://api.github.com'
const APPLY = process.argv.includes('--apply')
const GIT_COMMON = execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
const MAIN_ROOT = dirname(GIT_COMMON)
const TOKEN_FILE = join(MAIN_ROOT, 'secrets', 'gh-token')
const token = (process.env.PUBLIC_MIRROR_TOKEN || (existsSync(TOKEN_FILE) ? readFileSync(TOKEN_FILE, 'utf8') : '')).trim()
if (!token) {
  console.error('mirror-settings: нет токена (PUBLIC_MIRROR_TOKEN или secrets/gh-token)')
  process.exit(2)
}

const DESCRIPTION = 'Публичное зеркало Spiral Stratum: витрина, устав, протокол, навыки и история версий.'
const HOMEPAGE = 'https://spiral.stratum.is/'
const TOPICS = ['spiral', 'stratum', 'ai-agents', 'infrastructure', 'dsh']

function mask(text) {
  return String(text).replaceAll(token, '***')
}

async function api(path, method = 'GET', body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'stratum-mirror-settings',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let data = {}
  try { data = text ? JSON.parse(text) : {} } catch { /* not json */ }
  return { status: res.status, data, text: mask(text) }
}

const current = await api(`/repos/${REPO}`)
if (current.status !== 200) {
  console.error(`mirror-settings: не прочитал репозиторий (HTTP ${current.status}): ${current.text.slice(0, 300)}`)
  process.exit(1)
}
console.log('сейчас: описание=' + (current.data.description || '(пусто)') +
  '; сайт=' + (current.data.homepage || '(пусто)') +
  '; темы=' + ((current.data.topics || []).join(', ') || '(пусто)'))

if (!APPLY) {
  console.log('план: описание, сайт и темы; запустите с --apply, чтобы записать.')
  process.exit(0)
}

const patch = await api(`/repos/${REPO}`, 'PATCH', { description: DESCRIPTION, homepage: HOMEPAGE })
if (patch.status !== 200) {
  console.error(`mirror-settings: описание/сайт не записаны (HTTP ${patch.status}): ${patch.text.slice(0, 300)}`)
} else {
  console.log('описание и сайт записаны')
}

const topics = await api(`/repos/${REPO}/topics`, 'PUT', { names: TOPICS })
if (topics.status !== 200) {
  console.error(`mirror-settings: темы не записаны (HTTP ${topics.status}): ${topics.text.slice(0, 300)}`)
} else {
  console.log('темы записаны: ' + (topics.data.names || []).join(', '))
}

const after = await api(`/repos/${REPO}`)
if (after.status === 200) {
  console.log('проверка: описание=' + (after.data.description || '(пусто)') +
    '; сайт=' + (after.data.homepage || '(пусто)') +
    '; темы=' + ((after.data.topics || []).join(', ') || '(пусто)'))
}
