/**
 * @stratum/pwa-brand — брендинг PWA «Стратум» для DSH-web.
 *
 * Чего не хватает штатному DSH: манифест отдаёт «DeepSeek Harness / DSH», иконки —
 * логотип DSH, а метка на домашнем экране iOS берётся из
 * `apple-mobile-web-app-title` в index.html. Плагин закрывает три вещи:
 *
 * 1. Отдаёт свои файлы по точным путям (`/manifest.webmanifest`,
 *    `/apple-touch-icon.png`, `/icon-*.png`, `/favicon.svg`, `/favicon.ico`).
 *    Точный маршрут в webserver сильнее fallback-места, поэтому файлы из dist DSH
 *    замещаются, сам DSH не патчится.
 * 2. Правит метку домашнего экрана и иконки вкладки: заменяет
 *    `apple-mobile-web-app-title` и штатные `<link rel="icon">` светлой/тёмной темы
 *    на наш знак во время отрисовки index.html (`tapIndex`), не трогая остальной HTML.
 * 3. Ничего не читает из сети, не пишет на диск, не знает секретов: только
 *    отдача файлов из `assets/` рядом с этим модулем.
 *
 * Ассеты генерируются `scripts/build-brand-icons.mjs` из `infra/pwa/stratum-icon.svg`
 * и `infra/pwa/stratum-mark.svg`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const name = 'stratum-pwa-brand'
export const inject = ['webServer']

/** Метка домашнего экрана. Короткая: iOS обрезает длинные подписи. */
export const APPLE_TITLE = 'Стратум'
/**
 * Экраны запуска iOS: [ширина px, высота px, dpr, ширина css, высота css].
 * Media-запрос требует css-размеры и dpr — iOS берёт первую подходящую ссылку.
 */
export const SPLASHES = [
  [1320, 2868, 3, 440, 956],
  [1290, 2796, 3, 430, 932],
  [1284, 2778, 3, 428, 926],
  [1242, 2688, 3, 414, 896],
  [1206, 2622, 3, 402, 874],
  [1179, 2556, 3, 393, 852],
  [1170, 2532, 3, 390, 844],
  [1125, 2436, 3, 375, 812],
  [828, 1792, 2, 414, 896],
  [750, 1334, 2, 375, 667],
]

/**
 * Точные маршруты: путь запроса → файл в `assets/` и MIME.
 * Пути совпадают с теми, что ссылает штатный index.html и наш манифест.
 */
/**
 * Точные маршруты: путь запроса → файл в `assets/` и MIME.
 * Пути совпадают с теми, что ссылает штатный index.html и наш манифест.
 */
export const ASSETS = [
  ['/manifest.webmanifest', 'manifest.webmanifest', 'application/manifest+json'],
  ['/apple-touch-icon.png', 'apple-touch-icon.png', 'image/png'],
  ['/icon-192.png', 'icon-192.png', 'image/png'],
  ['/icon-512.png', 'icon-512.png', 'image/png'],
  ['/icon-maskable-512.png', 'icon-maskable-512.png', 'image/png'],
  ['/favicon.svg', 'favicon.svg', 'image/svg+xml'],
  ['/favicon.ico', 'favicon.ico', 'image/x-icon'],
  ['/icon-monochrome-512.png', 'icon-monochrome-512.png', 'image/png'],
  ...SPLASHES.map(([w, h]) => [`/apple-splash-${w}-${h}.png`, `apple-splash-${w}-${h}.png`, 'image/png']),
]

const DEFAULT_ASSETS_DIR = path.join(import.meta.dirname, 'assets')
const APPLE_TITLE_RE = /<meta\s+name="apple-mobile-web-app-title"[^>]*>/
/** Штатные иконки DSH — две (светлая и тёмная). Заменяем обе одной нашей. */
const ICON_LINK_RE = /<link\s+rel="icon"[^>]*>/gi
const ICON_TAGS = '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n    <link rel="icon" sizes="any" href="/favicon.ico" />'
/** Ссылки экранов запуска: без них iOS показывает белый экран до загрузки приложения. */
const SPLASH_TAGS = SPLASHES.map(([w, h, dpr, cw, ch]) =>
  `<link rel="apple-touch-startup-image" href="/apple-splash-${w}-${h}.png" media="(device-width: ${cw}px) and (device-height: ${ch}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" />`
).join('\n    ')
/** Вставить тег сразу после `<head>`: поведение не зависит от версии DSH. */
function afterHead(html, tag) {
  return html.replace(/<head[^>]*>/i, (open) => `${open}\n    ${tag}`)
}

/**
 * Заменить метку домашнего экрана в index.html.
 * Если штатного тега нет (DSH его убрал или переименовал) — вставить свой сразу
 * после `<head>`, чтобы поведение не зависело от версии DSH.
 * @param html — исходный index.html из dist DSH.
 * @returns тот же html с нашей меткой.
 */
export function brandIndex(html) {
  const tag = `<meta name="apple-mobile-web-app-title" content="${APPLE_TITLE}" />`
  // Сначала убираем штатные иконки, затем ставим свои сразу после <head>: так
  // работает и случай двух ссылок DSH (светлая/тёмная), и случай, когда их нет.
  let out = html.replace(ICON_LINK_RE, '')
  out = afterHead(out, `${ICON_TAGS}\n    ${SPLASH_TAGS}`)
  out = APPLE_TITLE_RE.test(out) ? out.replace(APPLE_TITLE_RE, tag) : afterHead(out, tag)
  return out
}

/**
 * Прочитать ассеты в память: иконки, манифест, favicon, экраны запуска (~1.7 МБ).
 * Отдача из памяти — чтобы запрос иконки не читал диск, и чтобы ошибка в файле
 * была видна при загрузке плагина.
 * @param dir — каталог с ассетами (по умолчанию `assets/` рядом с модулем).
 * @returns Map: путь маршрута → { bytes, type, etag }.
 */
export function loadAssets(dir = DEFAULT_ASSETS_DIR) {
  const loaded = new Map()
  for (const [route, file, type] of ASSETS) {
    const bytes = fs.readFileSync(path.join(dir, file))
    loaded.set(route, { bytes, type, etag: `W/"${createHash('sha1').update(bytes).digest('base64url')}"` })
  }
  return loaded
}

/** Ответ на GET/HEAD с валидатором: повторный запрос с тем же ETag — 304. */
function respond(asset, request) {
  const headers = { 'content-type': asset.type, 'cache-control': 'no-cache', etag: asset.etag }
  if (request.headers.get('if-none-match') === asset.etag) return new Response(null, { status: 304, headers })
  return new Response(request.method === 'HEAD' ? null : asset.bytes, { status: 200, headers })
}

/**
 * @param ctx — контекст плагина; нужен сервис `webServer`.
 * @param config — необязательный `{ assetsDir }` для проверок и стендов.
 */
export function apply(ctx, config = {}) {
  const assets = loadAssets(config?.assetsDir ?? DEFAULT_ASSETS_DIR)
  for (const [route, asset] of assets) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: route,
      resource: async (request) => respond(asset, request),
    }))
  }
  ctx.effect(() => ctx.webServer.tapIndex(brandIndex))
}
