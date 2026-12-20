import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, inject, stripImageBlocks, VISION_NOTE } from '../index.js'

function makeEnv({ root, config = {} } = {}) {
  const handlers = new Map()
  const guards = []
  const routes = []
  const disposers = []
  const tools = {
    definitions() {
      return [{ name: 'read_image' }, { name: 'read' }, { name: 'bash' }]
    },
    guard(fn) {
      guards.push(fn)
      return () => { const i = guards.indexOf(fn); if (i >= 0) guards.splice(i, 1) }
    },
  }
  const ctx = {
    tools,
    on(event, fn, opts) { handlers.set(event, { fn, opts }) },
    effect(fn) {
      const d = fn()
      if (typeof d === 'function') disposers.push(d)
      return d
    },
    connection: { fetch: { register(route) { routes.push(route); return () => {} } } },
    logger: { info() {}, warn() {} },
  }
  apply(ctx, { root, allowFile: 'var/vision-guard.json', ...config })
  return { tools, handlers, guards, routes, disposers }
}

function rootDir() {
  return mkdtempSync(join(tmpdir(), 'vision-guard-'))
}

test('default: read_image скрыт из схемы и запрещён guard-ом; read остаётся', () => {
  assert.deepEqual(inject, ['tools', 'connection'])
  const env = makeEnv({ root: rootDir() })
  assert.deepEqual(env.tools.definitions().map((d) => d.name), ['read', 'bash'])
  assert.match(String(env.guards[0]({ name: 'read_image' })), /заблокирован runtime-барьером/)
  assert.equal(env.guards[0]({ name: 'read' }), undefined)
  assert.match(String(env.guards[0]({ name: 'write', arguments: { file_path: '/workspace/var/token-tweaks.json' } })), /запрещено runtime-барьером/);
  assert.match(String(env.guards[0]({ name: 'bash', arguments: { command: 'sed -i s/x/y var/token-tweaks.json' } })), /запрещено runtime-барьером/);
  assert.equal(env.guards[0]({ name: 'bash', arguments: { command: 'cat var/token-tweaks.json' } }), undefined);
  assert.equal(env.guards[0]({ name: 'write', arguments: { file_path: '/workspace/tmp/ok.txt' } }), undefined);
  assert.equal(env.guards[0]({ name: 'write', arguments: { file_path: '/workspace/AGENTS.md', content: 'правило про token-tweaks.json и vision-guard.json' } }), undefined);
  assert.equal(env.guards[0]({ name: 'bash', arguments: { command: 'cat var/token-tweaks.json' } }), undefined);
  assert.match(String(env.guards[0]({ name: 'bash', arguments: { command: 'f=var/token-tweak?json; echo x > $f' } })), /запрещено runtime-барьером/);
})

test('pre-step: картинка пользователя проходит к модели, прочие поля сохраняются', async () => {
  const env = makeEnv({ root: rootDir() })
  const h = env.handlers.get('agent/pre-step')
  assert.equal(h.opts.prepend, true)
  const msg = {
    role: 'user',
    meta: { keep: true },
    content: [{ type: 'text', text: 'что на картинке?' }, { type: 'image', attachment: { id: 'a1' } }],
  }
  const decision = { kind: 'enter', messages: [msg], startsRequestSeries: true }
  const out = await h.fn({ signal: { aborted: false } }, async () => decision)
  assert.equal(out.startsRequestSeries, true)
  assert.equal(out.messages[0].meta.keep, true)
  assert.equal(out.messages[0].content[0].text, 'что на картинке?')
  assert.equal(out.messages[0].content[1].type, 'image')
  assert.equal(out.messages[0], msg, 'сообщение пользователя не копируется')
  assert.equal(stripImageBlocks([msg]).removed, 0)
  const rejected = await h.fn({ signal: { aborted: false } }, async () => ({ kind: 'reject' }))
  assert.equal(rejected.kind, 'reject')
})

test('pre-step: image-блок не из user-сообщения заменяется текстовым барьером', async () => {
  const env = makeEnv({ root: rootDir() })
  const h = env.handlers.get('agent/pre-step')
  const msg = {
    role: 'assistant',
    meta: { keep: true },
    content: [{ type: 'text', text: 'скриншот' }, { type: 'image', attachment: { id: 'a1' } }],
  }
  const decision = { kind: 'enter', messages: [msg], startsRequestSeries: true }
  const out = await h.fn({ signal: { aborted: false } }, async () => decision)
  assert.equal(out.startsRequestSeries, true)
  assert.equal(out.messages[0].meta.keep, true)
  assert.equal(out.messages[0].content[1].type, 'text')
  assert.equal(out.messages[0].content[1].text, VISION_NOTE)
  assert.equal(decision.messages[0].content[1].type, 'image', 'вход не мутирован')
  assert.equal(stripImageBlocks([msg]).removed, 1)
})

test('allow: файл/маршрут открывают read_image; маркер защищает POST; until истекает', async () => {
  const root = rootDir()
  const env = makeEnv({ root })
  const stateRoute = env.routes.find((r) => r.path === '/api/stratum-vision-guard/state')
  const allowRoute = env.routes.find((r) => r.path === '/api/stratum-vision-guard/allow')
  const before = await (await stateRoute.fetch(new Request('http://x/api/stratum-vision-guard/state'))).json()
  assert.equal(before.active, true)
  assert.equal(before.source, 'default')

  const forbidden = await allowRoute.fetch(new Request('http://x/api/stratum-vision-guard/allow', {
    method: 'POST', body: JSON.stringify({ allow: true }),
  }))
  assert.equal(forbidden.status, 403)

  const ok = await allowRoute.fetch(new Request('http://x/api/stratum-vision-guard/allow', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-stratum-vision-guard': '1' },
    body: JSON.stringify({ allow: true, until: '2099-01-01T00:00:00Z' }),
  }))
  assert.equal(ok.status, 200)
  const after = await ok.json()
  assert.equal(after.active, false)
  assert.equal(after.source, 'file')
  assert.equal(env.tools.definitions().some((d) => d.name === 'read_image'), true)
  assert.equal(env.guards[0]({ name: 'read_image' }), undefined)
  const msg = { role: 'user', content: [{ type: 'image', attachment: { id: 'a1' } }] }
  const step = await env.handlers.get('agent/pre-step').fn({ signal: { aborted: false } }, async () => ({ kind: 'enter', messages: [msg] }))
  assert.equal(step.messages[0].content[0].type, 'image')

  writeFileSync(join(root, 'var', 'vision-guard.json'), JSON.stringify({ allow: true, until: '2000-01-01T00:00:00Z' }))
  const expired = await (await stateRoute.fetch(new Request('http://x/api/stratum-vision-guard/state'))).json()
  assert.equal(expired.active, true)
  assert.equal(expired.source, 'expired')
})

test('config: allow открывает, enabled:false отключает барьер', () => {
  const openEnv = makeEnv({ root: rootDir(), config: { allow: true } })
  assert.equal(openEnv.tools.definitions().some((d) => d.name === 'read_image'), true)
  assert.equal(openEnv.guards[0]({ name: 'read_image' }), undefined)
  const offEnv = makeEnv({ root: rootDir(), config: { enabled: false } })
  assert.equal(offEnv.tools.definitions().some((d) => d.name === 'read_image'), true)
  assert.equal(offEnv.guards[0]({ name: 'read_image' }), undefined)
})

test('config: allowUserImages:false — строгий режим, картинка user тоже заменяется', async () => {
  const env = makeEnv({ root: rootDir(), config: { allowUserImages: false } })
  const h = env.handlers.get('agent/pre-step')
  const msg = { role: 'user', content: [{ type: 'image', attachment: { id: 'a1' } }] }
  const out = await h.fn({ signal: { aborted: false } }, async () => ({ kind: 'enter', messages: [msg] }))
  assert.equal(out.messages[0].content[0].type, 'text')
  assert.equal(out.messages[0].content[0].text, VISION_NOTE)
})

test('token-tweaks: галка visionGuard выключает и снова включает барьер без рестарта', async () => {
  const root = rootDir()
  mkdirSync(join(root, 'var'), { recursive: true })
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ visionGuard: false }))
  const env = makeEnv({ root })
  assert.equal(env.tools.definitions().some((d) => d.name === 'read_image'), true)
  const stateRoute = env.routes.find((r) => r.path === '/api/stratum-vision-guard/state')
  let s = await (await stateRoute.fetch(new Request('http://x/api/stratum-vision-guard/state'))).json()
  assert.equal(s.active, false)
  assert.equal(s.source, 'tweak')
  writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ visionGuard: true }))
  assert.equal(env.tools.definitions().some((d) => d.name === 'read_image'), false)
  s = await (await stateRoute.fetch(new Request('http://x/api/stratum-vision-guard/state'))).json()
  assert.equal(s.active, true)
})

test('bash guard: чтение и упоминание видны, реальная запись в файл состояния — нет', () => {
  const env = makeEnv({ root: rootDir() })
  const g = (command) => env.guards[0]({ name: 'bash', arguments: { command } })
  for (const command of [
    'head -5 /root/.dsh/AGENTS.md 2>&1',
    'cat /root/.dsh/profiles/web/package.json 2>/dev/null',
    'grep -rl "vision-guard" /workspace 2>/dev/null',
    'ls /root/.dsh/skills 2>&1',
    'cat var/token-tweaks.json',
  ]) assert.equal(g(command), undefined, `ложный отказ: ${command}`)
  for (const command of [
    'echo x > /workspace/var/token-tweaks.json',
    'cp /tmp/x /workspace/var/vision-guard.json',
    'sed -i s/x/y /workspace/var/vision-guard.json',
    "node -e \"require('fs').writeFileSync('/workspace/var/token-tweaks.json','x')\"",
  ]) assert.match(String(g(command)), /запрещено runtime-барьером/, `пропущена запись: ${command}`)
})

test('dispose: фильтр выключается, даже если сверху уже другой wrapper', () => {
  const env = makeEnv({ root: rootDir() })
  assert.equal(env.tools.definitions().some((d) => d.name === 'read_image'), false)
  const prev = env.tools.definitions
  env.tools.definitions = function (...args) { return prev.apply(this, args) }
  env.disposers[0]()
  assert.equal(env.tools.definitions().some((d) => d.name === 'read_image'), true)
})
