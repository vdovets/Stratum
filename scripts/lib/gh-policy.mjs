// gh-policy — решение о том, можно ли включать авто-мерж для PR.
//
// Зачем: при 3–4 сессиях владелец не должен ловить каждый зелёный PR руками,
// но изменения в защите репозитория, инфраструктуре и правилах агента он мержит
// сам. Опасные пути перечислены здесь, чтобы правило было одно на код и тесты.

export const DANGER = [
  /^\.github\//,
  /^infra\//,
  /^AGENTS\.md$/,
  /^scripts\/deploy-/,
  /^secrets\//,
]

export function dangerFiles(files = []) {
  return files.filter((file) => DANGER.some((re) => re.test(file)))
}

/** Явные флаги сильнее; без них авто-мерж разрешён, если нет опасных путей. */
export function shouldAutoMerge({ explicitAuto = false, noAuto = false, files = null } = {}) {
  if (noAuto) return { auto: false, reason: '--no-auto' }
  if (explicitAuto) return { auto: true, reason: '--auto' }
  if (!files) return { auto: false, reason: 'не удалось получить список изменённых файлов' }
  const danger = dangerFiles(files)
  if (danger.length) {
    return { auto: false, reason: 'опасные пути: ' + danger.slice(0, 3).join(', ') }
  }
  return { auto: true, reason: 'опасных путей нет' }
}
