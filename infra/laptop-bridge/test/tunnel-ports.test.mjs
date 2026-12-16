import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const psPath = path.join(here, '..', 'laptop', 'bridge.ps1')

test('один ssh: сенсор и обратный SSH сохранены, локальные SOCKS5 и RDP добавлены', async () => {
  const ps = await readFile(psPath, 'utf8')
  // Датчик Perplexity и обратный вход агента — как было.
  assert.ok(ps.includes("'-R', \"$BridgeIp`:$McpPort`:127.0.0.1`:$LocalMcpPort\""))
  assert.ok(ps.includes("'-R', \"$BridgeIp`:$SshBackPort`:127.0.0.1:22\""))
  // Новые локальные слушатели только на loopback ноутбука.
  assert.ok(ps.includes("'-D', \"127.0.0.1`:$SocksPort\""))
  assert.ok(ps.includes("'-L', \"127.0.0.1`:$RdpPort`:127.0.0.1:3389\""))
  // Зарезервированные порты по умолчанию.
  assert.match(ps, /\[int\]\$SocksPort\s*=\s*1080/)
  assert.match(ps, /\[int\]\$RdpPort\s*=\s*13389/)
})

test('занятый локальный порт не убивает обратный сенсор: форварды условны', async () => {
  const ps = await readFile(psPath, 'utf8')
  assert.match(ps, /function Test-LocalPort/)
  assert.match(ps, /\$localForwards\s*=\s*-not \(\(Test-LocalPort \$SocksPort\) -or \(Test-LocalPort \$RdpPort\)\)/)
  assert.match(ps, /if \(\$localForwards\) \{\s*\$sshArgs \+= @\('-L'/)
  // -Status показывает фактические слушатели, а не обещание.
  assert.match(ps, /socks 127\.0\.0\.1:\{0\} \{1\}, RDP 127\.0\.0\.1:\{2\} \{3\}/)
})
