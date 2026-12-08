#!/usr/bin/env node
// pr-update-all — лечит «behind» у открытых PR без ручных rebase.
//
// Зачем: ruleset требует «ветка впереди main», а main при 3–4 сессиях уезжает
// каждые несколько минут. Авто-мерж сам ветку не догоняет — PR висит, пока кто-то
// не нажмёт Update branch. Скрипт делает то же, что кнопка GitHub: вливает main
// в голову PR (merge-коммит в ветке, squash в main остаётся одним), и ждёт проверок.
//
//   node scripts/pr-update-all.mjs          # dry-run: кого бы обновил
//   node scripts/pr-update-all.mjs --apply  # обновить найденные PR
//   node scripts/pr-update-all.mjs --json   # машиночитаемо
//
// Обновляются только PR с включённым авто-мержем (то есть те, что и так ждут
// мержа) и состоянием `behind`. Конфликт — PR пропускается и попадает в отчёт,
// ничего не форсится. Скрипт не мержит и не меняет настройки.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ARGS = new Set(process.argv.slice(2))
const APPLY = ARGS.has('--apply')
const AS_JSON = ARGS.has('--json')

function mainTree() {
  try {
    const common = execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return dirname(common)
  } catch {
    return ROOT
  }
}

const MAIN = mainTree()
const tokenFile = join(MAIN, 'secrets', 'gh-token')
const TOKEN = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : ''

function origin() {
  try {
    const url = execFileSync('git', ['-C', MAIN, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim()
    const match = /github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/.exec(url)
    return match ? { owner: match[1], repo: match[2] } : null
  } catch {
    return null
  }
}

/** Кандидаты: открытые PR с авто-мержем, которые отстали от main. */
export function selectBehind(pulls = []) {
  return pulls.filter((pr) => pr
    && pr.auto_merge
    && pr.mergeable_state === 'behind'
    && pr.head && pr.head.sha)
}

async function main() {
  const repo = origin()
  if (!repo) throw new Error('не разобрал origin: нужен GitHub remote')
  if (!TOKEN) throw new Error('нет ' + tokenFile)

  const api = async (path, init = {}) => {
    const res = await fetch(`https://api.github.com/repos/${repo.owner}/${repo.repo}${path}`, {
      ...init,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
        ...(init.headers || {}),
      },
    })
    const body = res.status === 204 ? null : await res.json().catch(() => null)
    return { status: res.status, body }
  }

  const { status, body } = await api('/pulls?state=open&per_page=100')
  if (status !== 200 || !Array.isArray(body)) throw new Error('pulls: HTTP ' + status)
  const behind = selectBehind(body)

  const result = { apply: APPLY, checked: body.length, behind: [], updated: [], failed: [] }
  for (const pr of behind) {
    result.behind.push({ number: pr.number, ref: pr.head.ref })
  }

  if (APPLY) {
    for (const pr of behind) {
      const res = await api(`/pulls/${pr.number}/update-branch`, {
        method: 'PUT',
        body: JSON.stringify({ expected_head_sha: pr.head.sha }),
      })
      if (res.status === 202) {
        result.updated.push(pr.number)
        console.log(`   #${pr.number}: обновлён (${pr.head.ref})`)
      } else {
        const message = res.body && res.body.message ? res.body.message : 'HTTP ' + res.status
        result.failed.push({ number: pr.number, status: res.status, message })
        console.log(`   #${pr.number}: не обновлён — ${message}`)
      }
    }
  }

  if (AS_JSON) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`== PR behind с авто-мержем: ${behind.length} из ${body.length}`)
    for (const pr of behind) console.log(`   #${pr.number} ${pr.ref}`)
    if (!behind.length) console.log('   нечего обновлять')
    if (!APPLY && behind.length) console.log('   dry-run: для применения — --apply')
  }

  return result.failed.length ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code)).catch((error) => {
    console.error('pr-update-all: ' + (error && error.message ? error.message : error))
    process.exit(2)
  })
}
