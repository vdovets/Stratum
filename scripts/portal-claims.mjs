#!/usr/bin/env node
// portal-claims — снимок «сессии и претензии» для портала.
//
// Зачем: портал собирается на хосте, где нет node (`scripts/deploy-tgbridge.sh`),
// поэтому build.py не может сам вызвать sessions-index.mjs и claim.mjs. Скрипт
// готовит JSON теми же расчётами (lib/claims.mjs — тот же расчёт, что у guard,
// и sessions-index.mjs — тот же индекс, что active.md), а страница только читает.
//
//   node scripts/portal-claims.mjs           # пересобрать docs/portal/claims.json
//   node scripts/portal-claims.mjs --check   # 0 — файл совпадает с сессиями, 1 — нет
//
// Снимок обновляется в PR, который меняет сессии или числа: иначе `--check`
// (CI, test_portal.py) падает и напоминает.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { collectSessions } from './sessions-index.mjs'
import {
  collectClaims, formatRange, makeGit, nextFreeVersion, semverCompare,
} from './lib/claims.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'docs', 'portal', 'claims.json')
const COUNT = 6

function baseRef(git) {
  for (const ref of ['origin/main', 'main']) {
    if (git.try('rev-parse', '--verify', '-q', ref)) return ref
  }
  return 'HEAD'
}

function versionsBlock(claims) {
  const versions = []
  for (const project of Object.keys(claims.projects).sort()) {
    const info = claims.projects[project]
    if (info.baseVersion === null) continue
    const near = info.occupied
      .filter((item) => semverCompare(item.version, info.baseVersion) > 0)
      .sort((a, b) => semverCompare(b.version, a.version))
      .map((item) => ({ version: item.version, owner: item.owner, ref: item.ref }))
    versions.push({
      project,
      base: info.baseVersion,
      next: nextFreeVersion({
        baseVersion: info.baseVersion,
        occupied: [info.ownVersion, ...info.occupied.map((item) => item.version)],
      }),
      near,
    })
  }
  return versions
}

function testIdsBlock(claims) {
  const occupied = claims.testIds.occupied.map((item) => item.max)
  const top = Math.max(
    ...[claims.testIds.baseMax, claims.testIds.ownMax, ...occupied]
      .filter((value) => value !== null && value !== undefined),
  )
  const start = Number.isFinite(top) && top >= 0 ? top + 1 : 1
  const near = claims.testIds.occupied
    .filter((item) => claims.testIds.baseMax === null || item.max >= claims.testIds.baseMax)
    .sort((a, b) => b.max - a.max)
    .slice(0, COUNT)
    .map((item) => ({ max: item.max, owner: item.owner, ref: item.ref }))
  return {
    max: Number.isFinite(top) && top >= 0 ? top : null,
    start,
    count: COUNT,
    range: formatRange(start, COUNT),
    near,
  }
}

export async function snapshot(repo = ROOT) {
  const git = makeGit(repo)
  const base = baseRef(git)
  const branch = git.try('rev-parse', '--abbrev-ref', 'HEAD') || null
  const claims = await collectClaims({ git, repo, base, branch: branch === 'HEAD' ? null : branch })
  const { rows } = collectSessions(join(repo, 'docs', 'sessions'))
  return {
    generatedAt: new Date().toISOString(),
    base,
    branch: branch === 'HEAD' ? null : branch,
    sessions: rows.map((row) => ({
      topic: row.topic,
      branch: row.branch,
      worktree: row.worktree,
      pr: row.pr,
      status: row.status,
      date: row.date,
    })),
    versions: versionsBlock(claims),
    testIds: testIdsBlock(claims),
  }
}

function comparable(data) {
  // Сверяем только сессии: они живут в репозитории и обязаны совпадать с шапками
  // файлов в любом окружении. Версии/T-ID зависят от локальных веток и PR —
  // в CI их нет, поэтому снимок с ними сравнивать нельзя.
  return JSON.stringify(data.sessions || [])
}

async function main(argv) {
  const check = argv.includes('--check')
  if (check) {
    let current
    try {
      current = JSON.parse(readFileSync(OUT, 'utf8'))
    } catch {
      console.error('нет docs/portal/claims.json — соберите: node scripts/portal-claims.mjs')
      return 1
    }
    const fresh = await snapshot()
    if (comparable(current) !== comparable(fresh)) {
      console.error('docs/portal/claims.json расходится с файлами сессий — '
        + 'пересоберите: node scripts/portal-claims.mjs')
      return 1
    }
    console.log(`снимок претензий: совпадает (${fresh.sessions.length} сессий, `
      + `${fresh.versions.length} проектов)`)
    return 0
  }
  const data = await snapshot()
  writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n')
  console.log(`docs/portal/claims.json: ${data.sessions.length} сессий, `
    + `${data.versions.length} проектов, T-ID ${data.testIds.range || '—'}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code))
}
