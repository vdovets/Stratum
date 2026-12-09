#!/usr/bin/env node
/**
 * @file scripts/build-brand-icons.mjs
 * @role Один источник иконок Stratum: из двух SVG собирает весь набор — favicon
 *       (svh/ico/png 16–48), PWA-иконки, обложки ссылок и аватары площадок.
 * @exports — (CLI)
 * @uses @resvg/resvg-js (ставится в /tmp, в репозиторий не попадает)
 * @invariants Исходники — `infra/pwa/stratum-icon.svg` (полный) и
 *             `infra/pwa/stratum-mark.svg` (упрощённый для 16–32 px). Всё
 *             остальное генерируется и перезаписывается целиком; руками не правится.
 *
 * Что получается:
 *   infra/pwa/assets/                 мастер-набор, из него берут иконки портал и журнал
 *   infra/dsh-pwa/assets/             ассеты плагина @stratum/pwa-brand (вкладка и PWA DSH)
 *   projects/crypto/btc-dashboard/public/icons/  статика BTC-дашборда (нужна в docker-контексте)
 *
 * Запуск (resvg нужен только здесь, в репозитории его нет):
 *   mkdir -p /tmp/iconbuild && cd /tmp/iconbuild && npm i @resvg/resvg-js@2
 *   NODE_PATH=/tmp/iconbuild/node_modules node scripts/build-brand-icons.mjs
 *
 * Палитра — из исходника: небо #0d1631, фон приложения #0b1226, кольцо #cfe0ff.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Resvg } = loadResvg();

const ROOT = path.resolve(import.meta.dirname, '..');
const FULL_SVG = path.join(ROOT, 'infra/pwa/stratum-icon.svg');
const MARK_SVG = path.join(ROOT, 'infra/pwa/stratum-mark.svg');
// Вариант для агента: та же планета, но по кольцу летит ракета (просьба владельца 09.12).
const AGENT_SVG = path.join(ROOT, 'infra/pwa/stratum-agent-icon.svg');
const MASTER = path.join(ROOT, 'infra/pwa/assets');
const PLUGIN = path.join(ROOT, 'infra/dsh-pwa/assets');
const BTC = path.join(ROOT, 'projects/crypto/btc-dashboard/public/icons');

const THEME_COLOR = '#0d1631';
const BACKGROUND_COLOR = '#0b1226';
const RING = '#cfe0ff';

function loadResvg() {
  const hint = 'нужен @resvg/resvg-js: mkdir -p /tmp/iconbuild && cd /tmp/iconbuild && npm i @resvg/resvg-js@2, затем NODE_PATH=/tmp/iconbuild/node_modules node scripts/build-brand-icons.mjs';
  for (const where of ['@resvg/resvg-js', '/tmp/iconbuild/node_modules/@resvg/resvg-js']) {
    try {
      return require(where);
    } catch {}
  }
  throw new Error(`build-brand-icons: ${hint}`);
}

/** Внутренности SVG без внешнего тега — чтобы вложить рисунок в другой холст. */
function inner(svg) {
  const open = svg.indexOf('>', svg.indexOf('<svg'));
  const close = svg.lastIndexOf('</svg>');
  if (open < 0 || close < 0) throw new Error('build-brand-icons: во входном файле нет <svg>…</svg>');
  return svg.slice(open + 1, close);
}

/** Рисунок без подложки: фон в исходнике — первый <rect> с градиентом неба. */
function art(svg) {
  return inner(svg).replace(/\s*<rect width="512" height="512" rx="\d+" fill="url\(#sky\)"\/>/, '');
}

/**
 * Тот же рисунок на подложке во весь квадрат: у maskable, apple-touch, аватаров
 * и плиток нет скругления исходника, поэтому небо заливает кант целиком.
 * @param scale — сжатие рисунка вокруг центра (0.74–0.86 держит его в безопасной зоне).
 */
function flat(svg, scale) {
  const body = scale === 1
    ? art(svg)
    : `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${art(svg)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="url(#sky)"/>${body}
</svg>`;
}

function renderPng(svg, size) {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: size } });
  return resvg.render().asPng();
}

/** Вложить иконку целиком (со скруглённым фоном) в чужой холст. */
function embed(svg, { x, y, size }) {
  const scale = size / 512;
  return `<g transform="translate(${x} ${y}) scale(${scale})">${inner(svg)}</g>`;
}

/**
 * ICO из готовых PNG: формат «PNG в ICO» (Windows Vista+ и все браузеры).
 * @param entries — [{ size, png: Buffer }].
 */
function ico(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + 16 * entries.length;
  const dirs = entries.map(({ size, png }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([header, ...dirs, ...entries.map((e) => e.png)]);
}

/** Манифест сайта: иконки лежат в /icons, поэтому пути абсолютные. */
function siteManifest({ name, short, description, lang = 'ru', dir = 'ltr' }) {
  return `${JSON.stringify({
    name,
    short_name: short,
    description,
    lang,
    dir,
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: BACKGROUND_COLOR,
    theme_color: THEME_COLOR,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
    ],
  }, null, 2)}\n`;
}

/** Манифест плагина DSH: иконки лежат в корне, пути относительные. */
function pwaManifest() {
  return `${JSON.stringify({
    name: 'Стратум',
    short_name: 'Стратум',
    description: 'Агент Стратум: DeepSeek Harness за своим входом',
    lang: 'ru',
    dir: 'ltr',
    id: './',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: BACKGROUND_COLOR,
    theme_color: THEME_COLOR,
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: 'icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
    ],
  }, null, 2)}\n`;
}

/** Монохромный знак для закреплённых вкладок Safari: только силуэт, без градиентов. */
const maskIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <ellipse cx="256" cy="268" rx="206" ry="62" fill="none" stroke="#000" stroke-width="18"
           transform="rotate(-16 256 268)"/>
  <circle cx="256" cy="268" r="152" fill="#000"/>
</svg>
`;

/** Монохромный слой для тёмных иконок Android 13+: силуэт без фона (tint даёт система). */
const monochromeIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <circle cx="256" cy="268" r="152" fill="#fff"/>
  <ellipse cx="256" cy="268" rx="206" ry="62" fill="none" stroke="#fff" stroke-width="18"
           transform="rotate(-16 256 268)"/>
</svg>
`;

/** Windows-плитка (browserconfig.xml): старый Edge/плитки Windows. */
const browserConfig = `<?xml version="1.0" encoding="utf-8"?>
<browserconfig><msapplication><tile>
  <square150x150logo src="/icons/mstile-150x150.png"/>
  <TileColor>${THEME_COLOR}</TileColor>
</tile></msapplication></browserconfig>
`;

/**
 * Обложка для ссылок (Telegram, соцсети): знак слева, орбита и звёзды справа,
 * без текста — подпись карточка берёт из og:title/og:description.
 */
function ogCard(width, height) {
  const unit = height / 630;
  const iconSize = Math.round(392 * unit);
  const x = Math.round(96 * unit);
  const y = Math.round((height - iconSize) / 2);
  const stars = [
    [760, 128, 3], [980, 92, 2], [1080, 250, 3], [860, 300, 2],
    [1140, 470, 2], [700, 500, 2], [1010, 540, 3], [620, 200, 2],
  ].map(([sx, sy, r]) => `<circle cx="${sx}" cy="${sy}" r="${r}" fill="#eef3ff" opacity=".8"/>`).join('');
  const cx = Math.round(905 * unit);
  const cy = Math.round(318 * unit);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <radialGradient id="cardSky" cx="28%" cy="18%" r="88%">
      <stop offset="0%" stop-color="#16224a"/>
      <stop offset="55%" stop-color="#0a1124"/>
      <stop offset="100%" stop-color="#04070e"/>
    </radialGradient>
    <radialGradient id="cardGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#9fc4ff" stop-opacity=".28"/>
      <stop offset="70%" stop-color="#9fc4ff" stop-opacity=".04"/>
      <stop offset="100%" stop-color="#9fc4ff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#cardSky)"/>
  <circle cx="${x + iconSize / 2}" cy="${height / 2}" r="${iconSize * 0.95}" fill="url(#cardGlow)"/>
  ${stars}
  <ellipse cx="${cx}" cy="${cy}" rx="${Math.round(300 * unit)}" ry="${Math.round(96 * unit)}"
           fill="none" stroke="${RING}" stroke-opacity=".22" stroke-width="${Math.round(3 * unit)}"
           transform="rotate(-16 ${cx} ${cy})"/>
  <ellipse cx="${cx}" cy="${cy}" rx="${Math.round(228 * unit)}" ry="${Math.round(72 * unit)}"
           fill="none" stroke="#ffffff" stroke-opacity=".08" stroke-width="${Math.round(2 * unit)}"
           transform="rotate(-16 ${cx} ${cy})"/>
  <circle cx="${Math.round(1120 * unit)}" cy="${Math.round(206 * unit)}" r="${Math.round(10 * unit)}" fill="${RING}" opacity=".9"/>
  ${embed(fullSvg, { x, y, size: iconSize })}
</svg>`;
}

/**
 * Обложка 1280×640 без текста: звёздное поле слева, планета справа.
 *
 * Почему без надписи: resvg не рисует кириллицу без подстановки шрифтов,
 * а обложка нужна одинаково на любом устройстве (как apple-splash).
 * Звёзды считаются быстрым ГПСЧ с фиксированным зерном — сборка воспроизводима.
 * @param svg — исходник знака (обычный или с ракетой)
 */
function planetCover(svg, width, height) {
  const unit = height / 640;
  const scale = 1.05 * unit;
  const cx = width * 0.7;
  const cy = height / 2;
  let seed = 20261209;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const stars = Array.from({ length: 64 }, () => {
    const x = Math.round(24 + rnd() * (width * 0.52));
    const y = Math.round(24 + rnd() * (height - 48));
    const r = (0.6 + rnd() * 1.6).toFixed(1);
    const o = (0.15 + rnd() * 0.6).toFixed(2);
    return `<circle cx="${x}" cy="${y}" r="${r}" opacity="${o}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <radialGradient id="coverSky" cx="30%" cy="20%" r="90%">
      <stop offset="0%" stop-color="#16224a"/>
      <stop offset="55%" stop-color="#0a1124"/>
      <stop offset="100%" stop-color="#04070e"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#coverSky)"/>
  <g fill="#eef3ff">${stars}</g>
  <!-- art(), а не embed(): на обложке нужен рисунок без скруглённой подложки иконки,
       иначе поверх неба видна светлая плашка -->
  <g transform="translate(${cx} ${cy}) scale(${scale}) translate(-256 -268)">${art(svg)}</g>
</svg>`;
}

/**
 * Экран запуска iOS: тёмное небо и знак по центру. Без текста — iOS рисует его
 * до загрузки приложения, шрифты не нужны. Размеры — точные пиксели экрана.
 */
const SPLASH_SIZES = [
  [1320, 2868], [1290, 2796], [1284, 2778], [1242, 2688], [1206, 2622],
  [1179, 2556], [1170, 2532], [1125, 2436], [828, 1792], [750, 1334],
];

function splashCard(w, h) {
  const size = Math.round(Math.min(w * 0.34, h * 0.2));
  const cx = Math.round(w / 2);
  const cy = Math.round(h * 0.42);
  const stars = [
    [0.12, 0.09], [0.86, 0.07], [0.24, 0.2], [0.78, 0.24], [0.06, 0.38],
    [0.93, 0.42], [0.16, 0.62], [0.88, 0.66], [0.32, 0.82], [0.72, 0.86], [0.5, 0.94],
  ].map(([fx, fy], i) =>
    `<circle cx="${Math.round(w * fx)}" cy="${Math.round(h * fy)}" r="${i % 3 ? 2 : 3}" fill="#eef3ff" opacity=".55"/>`
  ).join('');
  // Фон — плоский цвет, а не градиент: PNG с плавным градиентом весит в разы
  // больше, а переход в приложение всё равно на #0b1226 (как в манифесте).
  const ring = `<ellipse cx="${cx}" cy="${cy}" rx="${Math.round(size * 1.62)}" ry="${Math.round(size * 0.5)}"
    fill="none" stroke="#9fc4ff" stroke-opacity=".12"
    stroke-width="${Math.max(2, Math.round(size * 0.012))}"
    transform="rotate(-16 ${cx} ${cy})"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#0b1226"/>
  ${ring}
  ${stars}
  ${embed(fullSvg, { x: cx - size / 2, y: cy - size / 2, size })}
</svg>`;
}

const fullSvg = fs.readFileSync(FULL_SVG, 'utf8');
const markSvg = fs.readFileSync(MARK_SVG, 'utf8');
const agentSvg = fs.readFileSync(AGENT_SVG, 'utf8');

const outputs = new Map();
const add = (dir, file, content) => outputs.set(path.join(dir, file), content);

// ——— мастер-набор инфраструктуры ———
add(MASTER, 'favicon.svg', markSvg);
add(MASTER, 'favicon-16.png', renderPng(markSvg, 16));
add(MASTER, 'favicon-32.png', renderPng(markSvg, 32));
add(MASTER, 'favicon-48.png', renderPng(fullSvg, 48));
add(MASTER, 'favicon.ico', ico([
  { size: 16, png: renderPng(markSvg, 16) },
  { size: 32, png: renderPng(markSvg, 32) },
  { size: 48, png: renderPng(fullSvg, 48) },
]));
add(MASTER, 'apple-touch-icon.png', renderPng(flat(fullSvg, 1), 180));
add(MASTER, 'icon-192.png', renderPng(fullSvg, 192));
add(MASTER, 'icon-512.png', renderPng(fullSvg, 512));
add(MASTER, 'icon-maskable-512.png', renderPng(flat(fullSvg, 0.8), 512));
add(MASTER, 'icon-monochrome-512.png', renderPng(monochromeIcon, 512));
add(MASTER, 'mask-icon.svg', maskIcon);
add(MASTER, 'browserconfig.xml', browserConfig);
add(MASTER, 'mstile-150x150.png', renderPng(flat(fullSvg, 0.86), 150));
add(MASTER, 'og-image.png', renderPng(ogCard(1200, 630), 1200));
add(MASTER, 'github-social-preview-1280x640.png', renderPng(ogCard(1280, 640), 1280));
add(MASTER, 'github-avatar-512.png', renderPng(flat(fullSvg, 0.82), 512));
add(MASTER, 'telegram-avatar-512.png', renderPng(flat(fullSvg, 0.74), 512));
// Аватар агента: та же планета с ракетой по кольцу — для бота @stratumagent_bot.
add(MASTER, 'telegram-avatar-agent-512.png', renderPng(flat(agentSvg, 0.74), 512));
// Обложки 1280×640 без текста: планета справа, звёзды слева (кириллица не рисуется).
add(MASTER, 'cover-owner-1280x640.png', renderPng(planetCover(fullSvg, 1280, 640), 1280));
add(MASTER, 'cover-agent-1280x640.png', renderPng(planetCover(agentSvg, 1280, 640), 1280));
// Обложка профиля Plane: там широкая полоса под фото (по макету ~4:1), а не карточка.
// Формат URL-поля `cover_image` — ссылка, поэтому файлы лежат на заглушке stratum.is.
add(MASTER, 'cover-plane-owner-1600x400.png', renderPng(planetCover(fullSvg, 1600, 400), 1600));
add(MASTER, 'cover-plane-agent-1600x400.png', renderPng(planetCover(agentSvg, 1600, 400), 1600));
add(MASTER, 'manifest.portal.json', siteManifest({
  name: 'Стратум · портал', short: 'Стратум', description: 'Внутренняя панель проекта Stratum',
}));
add(MASTER, 'manifest.journal.json', siteManifest({
  name: 'Журнал Stratum', short: 'Stratum', description: 'Бортжурнал проекта Stratum',
}));
add(MASTER, 'manifest.btc.json', siteManifest({
  name: 'BTC · Stratum', short: 'BTC', description: 'Дашборд биткоина проекта Stratum',
}));
add(MASTER, 'manifest.stub.json', siteManifest({
  name: 'Stratum', short: 'Stratum', description: 'Stratum — инфраструктура и агенты',
}));

// ——— плагин DSH: у него свои имена и свой манифест ———
add(PLUGIN, 'manifest.webmanifest', pwaManifest());
add(PLUGIN, 'apple-touch-icon.png', renderPng(flat(fullSvg, 1), 180));
add(PLUGIN, 'icon-192.png', renderPng(fullSvg, 192));
add(PLUGIN, 'icon-512.png', renderPng(fullSvg, 512));
add(PLUGIN, 'icon-maskable-512.png', renderPng(flat(fullSvg, 0.8), 512));
add(PLUGIN, 'icon-monochrome-512.png', renderPng(monochromeIcon, 512));
for (const [w, h] of SPLASH_SIZES) {
  add(PLUGIN, `apple-splash-${w}-${h}.png`, renderPng(splashCard(w, h), w));
}
add(PLUGIN, 'favicon.svg', markSvg);
add(PLUGIN, 'favicon.ico', outputs.get(path.join(MASTER, 'favicon.ico')));

// ——— BTC-дашборд: статика в docker-контексте, поэтому копии в репозитории ———
for (const file of ['favicon.svg', 'favicon-16.png', 'favicon-32.png', 'favicon-48.png',
  'favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png',
  'icon-maskable-512.png', 'icon-monochrome-512.png', 'mask-icon.svg']) {
  add(BTC, file, outputs.get(path.join(MASTER, file)));
}
add(BTC, 'site.json', outputs.get(path.join(MASTER, 'manifest.btc.json')));

for (const [file, content] of outputs) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  const bytes = Buffer.isBuffer(content) ? content.length : Buffer.byteLength(content);
  console.log(`${path.relative(ROOT, file)}\t${bytes} B`);
}
console.log(`готово: ${outputs.size} файлов (знак — stratum-mark.svg, полный — stratum-icon.svg)`);
