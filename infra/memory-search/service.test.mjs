/**
 * @file infra/memory-search/service.test.mjs
 * @role Вынос сборки индекса памяти из dsh: сервис в стеке и цель в refresh.sh.
 * @uses infra/dsh/docker-compose.yml, infra/memory-search/refresh.sh
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const compose = readFileSync(join(ROOT, 'infra/dsh/docker-compose.yml'), 'utf8')
const refresh = readFileSync(join(ROOT, 'infra/memory-search/refresh.sh'), 'utf8')

test('стек dsh содержит спящий сервис memory-index', () => {
  const block = compose.split(/^  memory-index:/m)[1]
  assert.ok(block, 'сервис memory-index объявлен')
  const service = block.split(/^  dsh:/m)[0]
  assert.match(service, /entrypoint: \["sleep", "infinity"\]/)
  assert.doesNotMatch(service, /^\s*command:/m, 'command сломал бы entrypoint dsh')
  assert.match(service, /-\s+\/srv\/stratum\/volume:\/workspace/)
  assert.match(service, /-\s+proxy_net/, 'та же сеть, что у dsh: Ollama доступен по 172.20.0.1')
  assert.doesNotMatch(service, /ports:/, 'портов не публикует — это не сервис, а рабочая лошадка')
})

test('refresh.sh по умолчанию бьёт в memory-index, а dsh остаётся запасным путём', () => {
  assert.match(refresh, /CONTAINER=\$\{CONTAINER:-memory-index\}/)
  assert.match(refresh, /docker exec[^\n]*\$CONTAINER/)
  assert.match(refresh, /scripts\/memory\.mjs --build/)
  assert.match(refresh, /scripts\/recall\.mjs --build/)
  assert.match(refresh, /scripts\/memory\.mjs --maintenance/)
  assert.match(refresh, /memory-health\.mjs --record/)
})
