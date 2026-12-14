// norma-package — «пакет примеров» для Нормы: черновик правок из находок.
//
// N2: пакет ничего не меняет. Он собирает до `limit` находок одного типа,
// предлагает по каждой один глагол (убрать/переписать ссылку, назначить дату)
// и пишет черновик в var/norma/packages/. Удаление и правки — только после
// «да» владельца, отдельным шагом.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const PACKAGE_VERSION = 1

const PROPOSALS = {
  dangling: (f) => `убрать или переписать ссылку ${f.ref} в ${f.object.file}:${f.object.line}`,
  expired: (f) => `назначить дату пересмотра раздела «${f.ref}» в ${f.object.file}:${f.object.line}`,
  'no-review': (f) => `назначить дату пересмотра раздела «${f.ref}» в ${f.object.file}:${f.object.line}`,
}

const SEVERITY_ORDER = { P1: 0, P2: 1, P3: 2 }

/** Идентификатор пакета: дата-время UTC до миллисекунд — сортируется строкой и не сливается в минуту. */
export function packageId(now = new Date()) {
  return 'CL-pkg-' + now.toISOString().replace(/[-:T.Z]/g, '').slice(0, 17)
}

/**
 * Собрать черновик пакета. Чистая функция: ничего не пишет.
 * @param {Array} findings находки последнего прогона
 * @param {{kind?: string, limit?: number, now?: Date, exclude?: string[]}} [options]
 *   `exclude` — точные пути или префиксы: живой корпус без прошлого.
 */
export function buildPackage(findings = [], { kind = 'dangling', limit = 10, now = new Date(), exclude = [], perFile = 2 } = {}) {
  const skipped = (file) => exclude.some((prefix) => file === prefix || file.startsWith(prefix))
  const seenPerFile = new Map()
  const withinQuota = (file) => {
    const used = seenPerFile.get(file) || 0
    if (used >= perFile) return false
    seenPerFile.set(file, used + 1)
    return true
  }
  const proposal = PROPOSALS[kind] || ((f) => `рассмотреть ${f.id}: ${f.evidence}`)
  const items = findings
    .filter((f) => f && f.kind === kind && !skipped(f.object.file) && withinQuota(f.object.file))
    .sort(
      (a, b) =>
        (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9) ||
        a.object.file.localeCompare(b.object.file) ||
        a.object.line - b.object.line,
    )
    .slice(0, Math.max(1, limit))
    .map((f) => ({
      id: f.id,
      severity: f.severity,
      file: f.object.file,
      line: f.object.line,
      ref: f.ref,
      evidence: f.evidence,
      proposal: proposal(f),
    }))
  return {
    schema_version: PACKAGE_VERSION,
    id: packageId(now),
    ts: now.toISOString(),
    kind,
    status: 'draft',
    dry_run: true,
    items: items.length,
    findings: items,
  }
}

/** Записать черновик и строку журнала. Возвращает пути. */
export function writePackage(dir, pkg) {
  mkdirSync(join(dir, 'packages'), { recursive: true })
  const file = join(dir, 'packages', pkg.id + '.json')
  const created = !existsSync(file)
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
  const ledger = join(dir, 'ledger.jsonl')
  appendFileSync(
    ledger,
    JSON.stringify({
      schema_version: PACKAGE_VERSION,
      ts: pkg.ts,
      package: pkg.id,
      kind: pkg.kind,
      items: pkg.items,
      status: pkg.status,
      dry_run: pkg.dry_run,
    }) + '\n',
    'utf8',
  )
  return { file, ledger, created }
}

/** Печать пакета человеку. */
export function printPackage(pkg, log = console.log) {
  log(`пакет ${pkg.id} · ${pkg.kind} · ${pkg.items} находок · черновик, ничего не изменено`)
  for (const f of pkg.findings) {
    log(`${f.severity} ${f.id}  ${f.file}:${f.line} → ${f.ref}`)
    log(`   ${f.proposal}`)
  }
}
