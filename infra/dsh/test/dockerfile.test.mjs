import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Страж образа: файл живёт в репозитории, чтобы сборка была воспроизводимой.
// Проверяем три вещи, которые ломались на живом контейнере: незакреплённая
// версия ядра, отсутствующий pnpm и забытый uv/pwm.

const here = path.dirname(fileURLToPath(import.meta.url))
const dockerfile = path.join(here, '..', 'Dockerfile')

test('dsh version is pinned', async () => {
  const text = await readFile(dockerfile, 'utf8')
  assert.match(text, /npm install -g @deepseek-ai\/dsh@\d+\.\d+\.\d+(-rc\.\d+)?/)
  assert.doesNotMatch(text, /@deepseek-ai\/dsh(@latest)?\s/, 'ядро без версии — уедет при первой сборке')
})

test('pnpm comes with the image', async () => {
  const text = await readFile(dockerfile, 'utf8')
  // Штатный установщик плагинов зовёт pnpm напрямую: без него любая
  // установка бандла падает на spawn pnpm ENOENT (поймано 14.12).
  assert.match(text, /corepack enable pnpm|npm install -g pnpm@/)
  assert.match(text, /pnpm --version/, 'сборка должна проверять, что pnpm действительно есть')
})

test('the sensor toolchain is present', async () => {
  const text = await readFile(dockerfile, 'utf8')
  assert.match(text, /astral\.sh\/uv\/install\.sh/)
  assert.match(text, /perplexity-web-mcp-cli/)
})
