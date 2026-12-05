#!/usr/bin/env node
/**
 * @file scripts/plugin-audit.mjs
 * @role Статический аудит плагина DSH перед установкой (без запуска кода).
 * @usage node scripts/plugin-audit.mjs <npm-package[@version] | https://github.com/... | --dir /path>
 * @invariants Ничего не устанавливает и не исполняет; только скачивает и читает файлы.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join, relative } from 'node:path'

const PATTERNS = [
  ['process spawn', /child_process|execSync|spawnSync|\bexecFile\b|\bspawn\(/g, 3],
  ['dynamic code', /new Function|\beval\s*\(|vm\.runIn(New)?Context/g, 3],
  ['network', /\bfetch\s*\(|node:https|node:http\b|XMLHttpRequest|WebSocket/g, 2],
  ['credentials', /process\.env\.[A-Z_]*(KEY|TOKEN|SECRET|PASS)|\.credentials|\.env\b/g, 2],
  ['home paths', /homedir\(\)|\/root\/|\.dsh\b/g, 2],
  ['file writes', /writeFileSync|writeFile\(|rmSync|unlinkSync|renameSync|mkdirSync/g, 1],
  ['base64 blob', /Buffer\.from\([^)]{0,80}base64|atob\(/g, 2],
]
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall']
const GIT_SCRIPTS = ['prepare', 'prepublish', 'prepublishOnly']
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.json', '.yml', '.yaml', '.sh', '.ps1'])
const SKIP_READ = 2 * 1024 * 1024

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts })
}

function fetchJson(url) {
  return JSON.parse(sh('curl', ['-fsSL', '--max-time', '30', url]))
}

function resolveNpm(spec) {
  const [name, version] = spec.startsWith('@') ? splitScoped(spec) : splitPlain(spec)
  const meta = fetchJson(`https://registry.npmjs.org/${encodeURIComponent(name)}`)
  const v = version ?? meta['dist-tags'].latest
  const m = meta.versions[v]
  if (!m) throw new Error(`version ${v} not found for ${name}`)
  return { kind: 'npm', name, version: v, tarball: m.dist.tarball, published: (meta.time?.[v] ?? '').slice(0, 10), repo: m.repository?.url ?? m.repository }
}

function splitScoped(spec) {
  const at = spec.indexOf('@', 1)
  return at === -1 ? [spec, undefined] : [spec.slice(0, at), spec.slice(at + 1)]
}
function splitPlain(spec) {
  const at = spec.indexOf('@')
  return at <= 0 ? [spec, undefined] : [spec.slice(0, at), spec.slice(at + 1)]
}

function materialize(source) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-audit-'))
  if (source.kind === 'npm') {
    const tgz = join(dir, 'pkg.tgz')
    sh('curl', ['-fsSL', '--max-time', '120', source.tarball, '-o', tgz])
    mkdirSync(join(dir, 'pkg'))
    sh('tar', ['xzf', tgz, '-C', join(dir, 'pkg'), '--strip-components=1'])
    return join(dir, 'pkg')
  }
  if (source.kind === 'git') {
    sh('git', ['clone', '--depth', '1', '--quiet', source.url, join(dir, 'pkg')])
    return join(dir, 'pkg')
  }
  return source.dir
}

function walk(root) {
  const out = []
  const stack = [root]
  while (stack.length) {
    const cur = stack.pop()
    for (const name of readdirSync(cur)) {
      const p = join(cur, name)
      const st = statSync(p, { throwIfNoEntry: false })
      if (!st) continue
      if (st.isDirectory()) stack.push(p)
      else out.push({ path: p, size: st.size })
    }
  }
  return out
}

function main() {
  const arg = process.argv[2]
  if (!arg) { console.error('usage: plugin-audit.mjs <npm-spec | git-url | --dir path>'); process.exit(2) }
  let source
  if (arg === '--dir') source = { kind: 'dir', dir: process.argv[3] }
  else if (/^https?:\/\//.test(arg)) source = { kind: 'git', url: arg }
  else source = resolveNpm(arg)

  const root = materialize(source)
  const pkgPath = join(root, 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const files = walk(root).filter(f => f.path !== pkgPath)

  console.log(`# ${pkg.name}@${pkg.version}`)
  console.log(`repository: ${pkg.repository?.url ?? source.repo ?? '-'}`)
  console.log(`license: ${pkg.license ?? '-'} · files: ${files.length} · size: ${(files.reduce((s, f) => s + f.size, 0) / 1024).toFixed(0)} KiB`)
  console.log(`dsh.bundle: ${pkg.dsh?.bundle?.patch ?? 'нет'}`)
  console.log(`dependencies: ${Object.keys(pkg.dependencies ?? {}).join(', ') || 'нет'}`)

  const install = INSTALL_SCRIPTS.filter(k => pkg.scripts?.[k])
  if (install.length) console.log(`!! install-скрипты: ${install.join(', ')}`)
  const gitScripts = GIT_SCRIPTS.filter(k => pkg.scripts?.[k])
  if (gitScripts.length) console.log(`   скрипты только для git/публикации (при установке из npm не запускаются): ${gitScripts.join(', ')}`)

  const findings = []
  for (const { path, size } of files) {
    if (size > SKIP_READ || !TEXT_EXT.has(extname(path))) continue
    let text
    try { text = readFileSync(path, 'utf8') } catch { continue }
    const rel = relative(root, path)
    for (const [label, re, weight] of PATTERNS) {
      re.lastIndex = 0
      const m = re.exec(text)
      if (!m) continue
      const line = text.slice(0, m.index).split('\n').length
      findings.push({ label, weight, where: `${rel}:${line}`, hit: m[0] })
    }
  }

  const byLabel = new Map()
  for (const f of findings) byLabel.set(f.label, (byLabel.get(f.label) ?? 0) + 1)
  console.log('\nНаходки:')
  if (!byLabel.size) console.log('  (совпадений нет)')
  for (const [label, count] of byLabel) {
    const example = findings.find(f => f.label === label)
    console.log(`  ${label}: ${count} · ${example.where} · ${JSON.stringify(example.hit)}`)
  }

  const installRisk = install.length ? 5 : 0
  const dangerous = findings.filter(f => f.weight >= 3).length
  const network = findings.filter(f => f.label === 'network').length
  const others = findings.filter(f => f.weight < 3).length
  const score = installRisk + Math.min(dangerous * 3, 3) + (network ? 1 : 0) + Math.min(others, 3)
  const verdict = score >= 5 ? 'HIGH' : score >= 2 ? 'REVIEW' : 'LOW'
  console.log(`\nВердикт: ${verdict} (score ${score})`)
  console.log('Это статический скан: он не заменяет чтение исходников и не видит динамику.')
  if (arg !== '--dir' && source.kind === 'npm') console.log(`tarball sha256: ${sha256(join(root, '..', 'pkg.tgz'))}`)
}

function sha256(p) {
  try { return createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16) } catch { return '-' }
}

try {
  main()
} catch (error) {
  console.error('audit failed:', error.message)
  process.exit(2)
}
