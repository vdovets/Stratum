#!/usr/bin/env node
// Заголовок PR должен быть Conventional Commit: squash кладёт его в main как
// сообщение коммита. Job `title` в .github/workflows/plugins-ci.yml.
//
// Локально: PR_TITLE="feat(bridge): ..." node scripts/check-pr-title.mjs

const title = (process.env.PR_TITLE || '').trim()
const re = /^(feat|fix|docs|chore|test|refactor|perf|build|ci|revert|ops)(\([a-z0-9._/-]+\))?!?: .{3,}$/

if (!re.test(title)) {
  console.error('заголовок PR не Conventional Commit: ' + JSON.stringify(title))
  console.error('пример: "feat(bridge): show context occupancy in /usage"')
  process.exit(1)
}
console.log('ok: ' + title)
