import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('offsite verify: квартальный таймер вызывает --verify и ставится скриптом', () => {
  const service = readFileSync(new URL('../infra/backup/stratum-offsite-verify.service', import.meta.url), 'utf8')
  const timer = readFileSync(new URL('../infra/backup/stratum-offsite-verify.timer', import.meta.url), 'utf8')
  const installer = readFileSync(new URL('./install-offsite-verify-timer.sh', import.meta.url), 'utf8')
  assert.match(service, /^ExecStart=\/usr\/bin\/python3 \/usr\/local\/bin\/stratum-offsite\.py --verify$/m)
  assert.match(timer, /^OnCalendar=\*\-01,04,07,10\-01 06:00:00 Europe\/Moscow$/m)
  assert.match(timer, /^Persistent=true$/m)
  assert.match(installer, /--rollback/)
  assert.match(installer, /systemctl enable --now stratum-offsite-verify\.timer/)
})
