#!/usr/bin/env node
/**
 * @file scripts/claim.mjs
 * @role Претензия на число до работы: следующая свободная версия проекта и
 *       свободный диапазон T-ID — по `main`, локальным ветками и открытым PR.
 * @exports main, parseArgs, claimVersions, claimTestIds
 *
 * Зачем: 07.12 три сессии взяли одно и то же число и узнали об этом после PR.
 * Теперь число спрашивают **до** первой строки кода, а guard (`check-branch.mjs`)
 * проверяет его после — одним и тем же расчётом (`scripts/lib/claims.mjs`).
 *
 * Ничего не пишет: «занято» — это открытый PR с этим числом. Число из ответа
 * ставится в первой же строке PR («Версия 1.17.0, T-146…T-151»).
 *
 * Использование:
 *   node scripts/claim.mjs next-version tgbridge     # 1.17.0 — свободна
 *   node scripts/claim.mjs next-version              # по всем проектам
 *   node scripts/claim.mjs next-test-ids --count 6   # T-144…T-149
 *   node scripts/claim.mjs --check 1.17.0 tgbridge   # 0 — свободна, 1 — занята
 *   node scripts/claim.mjs next-version --json       # машиночитаемо
 *   node scripts/claim.mjs next-version --network    # + открытые PR (токен)
 *   node scripts/claim.mjs --repo <путь> --base <ref>  # фикстуры
 *
 * Код возврата: 0 — число свободно, 1 — занято/регресс, 2 — аргументы/репозиторий.
 */
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  collectClaims, formatRange, makeGit, nextFreeVersion, parseRemote, resolveToken, semverCompare,
} from './lib/claims.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO = resolve(HERE, '..')

export function parseArgs(argv) {
  const opts = {
    command: null, project: null, count: 6, check: null,
    json: false, network: false, help: false,
    repo: DEFAULT_REPO, base: null, branch: null,
  }
  const positional = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    switch (arg) {
      case '--json': opts.json = true; break
      case '--network': opts.network = true; break
      case '--help': case '-h': opts.help = true; break
      case '--check': {
        const value = argv[i + 1]
        if (!value) throw new Error('--check без значения')
        opts.check = value; i += 1; break
      }
      case '--count': {
        const value = Number(argv[i + 1])
        if (!Number.isInteger(value) || value < 1 || value > 99) throw new Error('--count: целое 1…99')
        opts.count = value; i += 1; break
      }
      case '--repo': {
        const value = argv[i + 1]
        if (!value) throw new Error('--repo без значения')
        opts.repo = resolve(value); i += 1; break
      }
      case '--base': {
        const value = argv[i + 1]
        if (!value) throw new Error('--base без значения')
        opts.base = value; i += 1; break
      }
      case '--branch': {
        const value = argv[i + 1]
        if (!value) throw new Error('--branch без значения')
        opts.branch = value; i += 1; break
      }
      default:
        if (arg.startsWith('--')) throw new Error('неизвестный аргумент: ' + arg)
        positional.push(arg)
    }
  }
  if (positional.length) opts.command = positional[0]
  if (positional.length > 1) opts.project = positional[1]
  return opts
}

function makeContext(opts) {
  const git = makeGit(opts.repo)
  const root = git.try('rev-parse', '--show-toplevel')
  if (!root) throw new Error('не git-репозиторий: ' + opts.repo)
  let base = opts.base
  if (!base) {
    if (git.try('rev-parse', '--verify', '-q', 'origin/main')) base = 'origin/main'
    else if (git.try('rev-parse', '--verify', '-q', 'main')) base = 'main'
    else throw new Error('нет ни origin/main, ни main — укажите --base')
  } else if (!git.try('rev-parse', '--verify', '-q', base)) {
    throw new Error('неизвестная база: ' + base)
  }
  const branch = opts.branch
    || git.try('rev-parse', '--abbrev-ref', 'HEAD')
    || null
  return { git, repo: root, base, branch: branch === 'HEAD' ? null : branch }
}

async function loadClaims(opts) {
  const ctx = makeContext(opts)
  const token = opts.network ? resolveToken(ctx.git) : null
  const ownerRepo = opts.network ? parseRemote(ctx.git.try('remote', 'get-url', 'origin')) : null
  const projects = opts.project ? [opts.project] : null
  if (opts.project) {
    const check = ctx.git.try('show', `${ctx.base}:projects/${opts.project}/package.json`)
    if (!check) throw new Error(`проект «${opts.project}» не найден в ${ctx.base}`)
  }
  const claims = await collectClaims({
    git: ctx.git, repo: ctx.repo, base: ctx.base, branch: ctx.branch,
    projects, network: opts.network, token, ownerRepo,
  })
  return { ctx, claims }
}

// --- версии ----------------------------------------------------------------

export function claimVersions(claims) {
  const out = {}
  for (const [project, info] of Object.entries(claims.projects)) {
    if (info.baseVersion === null) continue
    const occupied = info.occupied.map((item) => item.version)
    out[project] = {
      baseVersion: info.baseVersion,
      ownVersion: info.ownVersion,
      occupied: info.occupied,
      nextVersion: nextFreeVersion({
        baseVersion: info.baseVersion,
        occupied: [info.ownVersion, ...occupied],
      }),
    }
  }
  return out
}

// --- T-ID ------------------------------------------------------------------

export function claimTestIds(claims, count) {
  const occupied = claims.testIds.occupied.map((item) => item.max)
  const top = Math.max(
    ...[claims.testIds.baseMax, claims.testIds.ownMax, ...occupied]
      .filter((value) => value !== null && value !== undefined),
  )
  const start = Number.isFinite(top) && top >= 0 ? top + 1 : 1
  return {
    max: Number.isFinite(top) && top >= 0 ? top : null,
    baseMax: claims.testIds.baseMax,
    start,
    count,
    ids: Array.from({ length: count }, (_, i) => `T-${start + i}`),
    range: formatRange(start, count),
    occupied: claims.testIds.occupied,
  }
}

// --- вывод -----------------------------------------------------------------

function renderVersions(target, claims, ctx) {
  const lines = []
  const projects = Object.keys(target)
  if (!projects.length) {
    lines.push('== claim: next-version')
    lines.push('   в ' + ctx.base + ' нет ни одного проекта с package.json')
    return lines
  }
  for (const project of projects) {
    const item = target[project]
    lines.push(`== claim: next-version ${project}`)
    const own = item.ownVersion && semverCompare(item.ownVersion, item.baseVersion) > 0
      ? `; ваша ветка уже несёт ${item.ownVersion}`
      : ''
    lines.push(`   в ${ctx.base}: ${item.baseVersion}${own}`)
    const relevant = item.occupied.filter((o) => semverCompare(o.version, item.baseVersion) > 0)
    if (relevant.length) {
      const owners = relevant
        .map((o) => `${o.owner} ${o.version}`)
        .join(', ')
      lines.push('   рядом: ' + owners)
    } else {
      lines.push('   рядом: никто')
    }
    lines.push(`   свободна: ${item.nextVersion} — этой версией и претендуйте (строка в PR)`)
  }
  for (const warning of claims.warnings) lines.push('   ⚠ ' + warning)
  if (claims.counts.branches || claims.counts.pulls) {
    lines.push(`   смотрел: веток ${claims.counts.branches}, ${claims.networkNote}`)
  }
  return lines
}

function renderTestIds(ids) {
  const near = ids.baseMax === null ? ids.occupied : ids.occupied.filter((o) => o.max >= ids.baseMax)
  return [
    '== claim: next-test-ids',
    ids.max === null ? '   максимум: свободных ID ещё нет (план пуст)' : `   максимум занятых: T-${ids.max}`,
    near.length
      ? '   рядом: ' + near.map((o) => `${o.owner} до T-${o.max}`).join(', ')
      : '   рядом: никто',
    `   свободно ${ids.count}: ${ids.range}`,
  ]
}

// --- main ------------------------------------------------------------------

const HELP = `Претензия на версию и T-ID до работы (docs/parallel-sessions.md)

  node scripts/claim.mjs next-version [проект]     следующая свободная версия
  node scripts/claim.mjs next-test-ids --count N   свободный диапазон T-ID
  node scripts/claim.mjs --check <версия> [проект] занята ли версия (0/1)

  --network   + открытые PR (токен: secrets/gh-token или GH_TOKEN)
  --json      машиночитаемо (для ботов и портала)
  --repo <путь> --base <ref> --branch <имя>   фикстуры

Источники: main, локальные незалитые ветки, открытые PR. Ничего не пишет:
«занято» — это открытый PR с этим числом.`

export async function main(argv = process.argv.slice(2)) {
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    console.error('ошибка: ' + error.message)
    return 2
  }
  if (opts.help) {
    console.log(HELP)
    return 0
  }

  const known = new Set(['next-version', 'next-test-ids'])
  if (!opts.check && !known.has(opts.command)) {
    console.error('ошибка: команда — next-version или next-test-ids (--help)')
    return 2
  }

  let ctx, claims
  try {
    ({ ctx, claims } = await loadClaims(opts))
  } catch (error) {
    console.error('ошибка: ' + error.message)
    return 2
  }

  if (opts.check) {
    const target = claimVersions(claims)
    const projects = opts.project ? [opts.project] : Object.keys(target)
    const busy = []
    for (const project of projects) {
      const item = target[project]
      if (!item) continue
      const same = item.occupied.find((o) =>
        semverCompare(o.version, opts.check) === 0 && semverCompare(o.version, item.baseVersion) > 0)
      if (same) busy.push(`${project}: занята ${same.owner}`)
      else if (semverCompare(opts.check, item.baseVersion) <= 0) {
        busy.push(`${project}: ${opts.check} уже в ${ctx.base} (там ${item.baseVersion}) — регресс`)
      }
    }
    const payload = {
      ok: busy.length === 0,
      base: ctx.base,
      branch: ctx.branch,
      version: opts.check,
      busy,
      warnings: claims.warnings,
    }
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2))
    } else if (busy.length) {
      console.log(`== claim: ${opts.check} занята`)
      for (const row of busy) console.log('   ✗ ' + row)
      console.log(`   свободна следующая: ${Object.values(target)[0]?.nextVersion || '—'} (next-version)`)
    } else {
      console.log(`== claim: ${opts.check} свободна (в ${ctx.base} и в чужих ветках/PR нет)`)
    }
    return busy.length ? 1 : 0
  }

  if (opts.command === 'next-test-ids') {
    const ids = claimTestIds(claims, opts.count)
    if (opts.json) {
      console.log(JSON.stringify({
        ok: true, base: ctx.base, branch: ctx.branch, testIds: ids, warnings: claims.warnings,
      }, null, 2))
    } else {
      console.log(renderTestIds(ids).join('\n'))
      for (const warning of claims.warnings) console.log('   ⚠ ' + warning)
    }
    return 0
  }

  const target = claimVersions(claims)
  if (opts.json) {
    console.log(JSON.stringify({
      ok: true, base: ctx.base, branch: ctx.branch, projects: target,
      warnings: claims.warnings, counts: claims.counts, network: claims.networkNote,
    }, null, 2))
  } else {
    console.log(renderVersions(target, claims, ctx).join('\n'))
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = await main()
  process.exit(code)
}
