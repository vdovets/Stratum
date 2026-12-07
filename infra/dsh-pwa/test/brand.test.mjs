/**
 * Тесты брендинга PWA: без браузера и без DSH-процесса — проверяем то, что можно
 * проверить здесь: подмену метки в index.html, состав ассетов (размеры PNG читаются
 * из IHDR), маршруты и ответы 200/HEAD/304.
 *
 * Запуск: cd infra/dsh-pwa && npm test
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'

import { APPLE_TITLE, ASSETS, SPLASHES, apply, brandIndex, loadAssets } from '../index.js'

const ASSET_DIR = path.join(import.meta.dirname, '..', 'assets')

/** Размеры PNG из заголовка IHDR: 8 байт сигнатуры, 4 длины, 4 «IHDR», затем ширина и высота. */
function pngSize(bytes) {
  assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG', 'не PNG по сигнатуре')
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

/** Минимальный ctx: запоминает маршруты и taps, как это сделал бы cordis. */
function fakeCtx() {
  const routes = []
  const taps = []
  const disposers = []
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
      tapIndex(transform) {
        taps.push(transform)
        return () => {}
      },
    },
  }
  return { ctx, routes, taps, disposers }
}

test('brandIndex заменяет штатную метку DSH нашей', () => {
  const dsh = '<head>\n    <meta name="apple-mobile-web-app-title" content="DSH" />\n  </head>'
  const out = brandIndex(dsh)
  assert.match(out, new RegExp(`content="${APPLE_TITLE}"`))
  assert.doesNotMatch(out, /content="DSH"/)
  assert.equal(out.match(/apple-mobile-web-app-title/g).length, 1, 'метка должна остаться одна')
})

test('brandIndex вставляет метку, если DSH её убрал', () => {
  const out = brandIndex('<html><head><meta charset="utf-8" /></head></html>')
  assert.equal(out.match(/apple-mobile-web-app-title/g).length, 1)
  assert.match(out, /<head>\s*<meta name="apple-mobile-web-app-title"/)
})

test('brandIndex не трогает остальной HTML', () => {
  const dsh = '<head><title>DeepSeek Harness</title><link rel="manifest" href="./manifest.webmanifest" /></head><body><div id="root"></div></body>'
  const out = brandIndex(dsh)
  assert.ok(out.includes('<title>DeepSeek Harness</title>'))
  assert.ok(out.includes('href="./manifest.webmanifest"'))
  assert.ok(out.includes('<div id="root"></div>'))
})

test('brandIndex меняет иконки вкладки DSH на наш знак', () => {
  const dsh = '<head><link rel="icon" type="image/svg+xml" href="./favicon-dark.svg" media="(prefers-color-scheme: dark)" />'
    + '<link rel="icon" type="image/svg+xml" href="./favicon.svg" media="(prefers-color-scheme: light)" /></head>'
  const out = brandIndex(dsh)
  assert.equal(out.match(/<link rel="icon"/g).length, 2, 'две ссылки: svg и ico')
  assert.match(out, /href="\/favicon.svg"/)
  assert.match(out, /href="\/favicon.ico"/)
  assert.doesNotMatch(out, /favicon-dark\.svg/, 'штатные иконки DSH должны исчезнуть')
})

test('brandIndex добавляет иконки, если DSH их убрал', () => {
  const out = brandIndex('<html><head></head></html>')
  assert.match(out, /href="\/favicon.svg"/)
  assert.match(out, /href="\/favicon.ico"/)
})

test('манифест: имя «Стратум», standalone, иконки из ASSETS', () => {
  const manifest = JSON.parse(new TextDecoder().decode(loadAssets(ASSET_DIR).get('/manifest.webmanifest').bytes))
  assert.equal(manifest.name, 'Стратум')
  assert.equal(manifest.short_name, 'Стратум')
  assert.equal(manifest.display, 'standalone')
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/)
  assert.equal(manifest.start_url, './')
  const purposes = manifest.icons.map((icon) => `${icon.src}:${icon.sizes}:${icon.purpose}`)
  assert.deepEqual(purposes, [
    'icon-192.png:192x192:any',
    'icon-512.png:512x512:any',
    'icon-maskable-512.png:512x512:maskable',
    'icon-monochrome-512.png:512x512:monochrome',
  ])
  // Каждая иконка манифеста должна реально отдаваться нашим маршрутом.
  const routes = new Set(ASSETS.map(([route]) => route))
  for (const icon of manifest.icons) assert.ok(routes.has(`/${icon.src}`), `нет маршрута для ${icon.src}`)
})

test('brandIndex добавляет экраны запуска iPhone', () => {
  const out = brandIndex('<html><head></head></html>')
  assert.equal((out.match(/apple-touch-startup-image/g) || []).length, SPLASHES.length)
  assert.match(out, /\(device-width: 393px\) and \(device-height: 852px\) and \(-webkit-device-pixel-ratio: 3\) and \(orientation: portrait\)/)
  for (const [w, h] of SPLASHES) assert.match(out, new RegExp(`apple-splash-${w}-${h}\\.png`))
})

test('PNG: размеры по IHDR и у каждого файла свой ETag', () => {
  const assets = loadAssets(ASSET_DIR)
  const sizes = {
    '/icon-192.png': [192, 192],
    '/icon-512.png': [512, 512],
    '/icon-maskable-512.png': [512, 512],
    '/apple-touch-icon.png': [180, 180],
    '/icon-monochrome-512.png': [512, 512],
    ...Object.fromEntries(SPLASHES.map(([w, h]) => [`/apple-splash-${w}-${h}.png`, [w, h]])),
  }
  for (const [route, expected] of Object.entries(sizes)) {
    assert.deepEqual(pngSize(assets.get(route).bytes), expected, route)
    assert.match(assets.get(route).type, /^image\/png/)
  }
  const etags = new Set([...assets.values()].map((asset) => asset.etag))
  assert.equal(etags.size, assets.size, 'ETag должны различаться')
})

test('apply: восемнадцать точных маршрутов, tapIndex и ответы 200 / HEAD / 304', async () => {
  const { ctx, routes, taps } = fakeCtx()
  apply(ctx, { assetsDir: ASSET_DIR })

  const types = Object.fromEntries(ASSETS.map(([route, , type]) => [route, type]))
  assert.equal(types['/favicon.svg'], 'image/svg+xml')
  assert.equal(types['/favicon.ico'], 'image/x-icon')
  assert.deepEqual(routes.map((route) => route.kind), Array(ASSETS.length).fill('exact'))
  assert.deepEqual(routes.map((route) => route.path), ASSETS.map(([route]) => route))
  assert.equal(taps.length, 1, 'tapIndex должен быть один')
  assert.match(taps[0]('<head><meta name="apple-mobile-web-app-title" content="DSH" /></head>'), /Стратум/)

  const manifest = routes.find((route) => route.path === '/manifest.webmanifest')
  const get = await manifest.resource(new Request('https://agents.offlinenet.io/manifest.webmanifest'))
  assert.equal(get.status, 200)
  assert.equal(get.headers.get('content-type'), 'application/manifest+json')
  assert.equal(get.headers.get('cache-control'), 'no-cache')
  assert.equal(JSON.parse(await get.text()).name, 'Стратум')

  const head = await manifest.resource(new Request('https://agents.offlinenet.io/manifest.webmanifest', { method: 'HEAD' }))
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('etag'), get.headers.get('etag'))
  assert.equal(await head.text(), '', 'у HEAD не должно быть тела')

  const notModified = await manifest.resource(new Request('https://agents.offlinenet.io/manifest.webmanifest', {
    headers: { 'if-none-match': get.headers.get('etag') },
  }))
  assert.equal(notModified.status, 304)
})

test('apply читает ассеты сразу: битый каталог падает при загрузке, а не на запросе', () => {
  assert.throws(() => apply(fakeCtx().ctx, { assetsDir: path.join(ASSET_DIR, 'нет-такого') }), /ENOENT/)
})
