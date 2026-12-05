#!/usr/bin/env node
/**
 * @file scripts/build-pwa-icons.mjs
 * @role Собирает брендинг PWA «Стратум» из infra/pwa/stratum-icon.svg: манифест и PNG.
 * @exports — (CLI)
 * @uses @resvg/resvg-js (ставится в /tmp, в репозиторий не попадает)
 * @invariants Исходник один — SVG; всё остальное генерируется и перезаписывается целиком.
 *
 * Что получается в infra/dsh-pwa/assets (их отдаёт плагин @stratum/pwa-brand):
 *   manifest.webmanifest      name/short_name «Стратум», theme_color, иконки
 *   icon-192.png              purpose any
 *   icon-512.png              purpose any
 *   icon-maskable-512.png     purpose maskable: фон во весь квадрат, рисунок в 80 %
 *   apple-touch-icon.png      180×180, непрозрачный фон (iOS сам скругляет углы)
 *
 * Запуск (resvg нужен только здесь, в репозитории его нет):
 *   mkdir -p /tmp/iconbuild && cd /tmp/iconbuild && npm i @resvg/resvg-js@2
 *   NODE_PATH=/tmp/iconbuild/node_modules node scripts/build-pwa-icons.mjs
 *
 * Цвета взяты из палитры исходника: небо #0d1631, фон приложения #0b1226.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Resvg } = loadResvg();

const ROOT = path.resolve(import.meta.dirname, '..');
const SOURCE = path.join(ROOT, 'infra/pwa/stratum-icon.svg');
const OUT_DIR = path.join(ROOT, 'infra/dsh-pwa/assets');

const THEME_COLOR = '#0d1631';
const BACKGROUND_COLOR = '#0b1226';
const NAME = 'Стратум';

function loadResvg() {
  const hint = 'нужен @resvg/resvg-js: mkdir -p /tmp/iconbuild && cd /tmp/iconbuild && npm i @resvg/resvg-js@2, затем NODE_PATH=/tmp/iconbuild/node_modules node scripts/build-pwa-icons.mjs';
  for (const where of ['@resvg/resvg-js', '/tmp/iconbuild/node_modules/@resvg/resvg-js']) {
    try {
      return require(where);
    } catch {}
  }
  throw new Error(`build-pwa-icons: ${hint}`);
}

/** Внутренности SVG без внешнего тега — чтобы вложить рисунок в другой холст. */
function innerSvg(svg) {
  const open = svg.indexOf('>', svg.indexOf('<svg'));
  const close = svg.lastIndexOf('</svg>');
  if (open < 0 || close < 0) throw new Error('build-pwa-icons: во входном файле нет <svg>…</svg>');
  return svg.slice(open + 1, close);
}

/** Рисунок без подложки: фон в исходнике — первый <rect> с градиентом неба. */
function art(svg) {
  return innerSvg(svg).replace(/\s*<rect width="512" height="512" rx="\d+" fill="url\(#sky\)"\/>/, '');
}

/**
 * Тот же рисунок на подложке во весь квадрат: у maskable и apple-touch нет
 * скругления исходника, поэтому небо заливает кант целиком.
 * @param scale — сжатие рисунка вокруг центра (0.8 держит его в безопасной зоне).
 */
function flatSvg(svg, scale) {
  const art_g = scale === 1
    ? art(svg)
    : `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${art(svg)}
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="url(#sky)"/>${art_g}
</svg>`;
}

function renderPng(svg, size) {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: size } });
  return resvg.render().asPng();
}

function manifest() {
  return `${JSON.stringify({
    name: NAME,
    short_name: NAME,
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
    ],
  }, null, 2)}\n`;
}

const svg = fs.readFileSync(SOURCE, 'utf8');
fs.mkdirSync(OUT_DIR, { recursive: true });

const outputs = [
  ['manifest.webmanifest', manifest()],
  ['icon-192.png', renderPng(svg, 192)],
  ['icon-512.png', renderPng(svg, 512)],
  ['icon-maskable-512.png', renderPng(flatSvg(svg, 0.8), 512)],
  ['apple-touch-icon.png', renderPng(flatSvg(svg, 1), 180)],
];

for (const [file, content] of outputs) {
  fs.writeFileSync(path.join(OUT_DIR, file), content);
  const bytes = Buffer.isBuffer(content) ? content.length : Buffer.byteLength(content);
  console.log(`${file}\t${bytes} B`);
}
console.log(`готово: ${path.relative(ROOT, OUT_DIR)} (${NAME}, ${THEME_COLOR})`);
