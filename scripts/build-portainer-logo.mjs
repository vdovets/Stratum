#!/usr/bin/env node
/**
 * @file scripts/build-portainer-logo.mjs
 * @role Логотип для шапки Portainer: 155×55 (как просит поле «Custom logo») и @2x.
 * @exports — (CLI)
 * @uses Playwright/Chromium из образа stratum/journal-tests:1.0 — там есть шрифты,
 *       которые нужны для надписи; resvg в контейнере агента без шрифтов.
 *
 * Запуск на хосте (образ уже есть, он же рендерит OG-обложки журнала):
 *   sudo docker run --rm -v /srv/stratum/volume:/workspace -w /workspace \
 *     stratum/journal-tests:1.0 node scripts/build-portainer-logo.mjs
 *
 * Результат: infra/pwa/assets/portainer-logo.png (155×55) и
 * portainer-logo@2x.png (310×110) — файлы в git, руками не правятся.
 * Публичный URL после выкладки заглушки: https://stratum.is/icons/portainer-logo.png
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const ASSETS = path.join(ROOT, 'infra/pwa/assets');
const ICON = fs.readFileSync(path.join(ASSETS, 'icon-192.png')).toString('base64');

const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; background: transparent; }
  body {
    width: 155px; height: 55px; box-sizing: border-box;
    display: flex; align-items: center; gap: 11px;
    font-family: 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif;
  }
  img { width: 42px; height: 42px; border-radius: 10px; display: block; }
  .brand { font-size: 17px; letter-spacing: 2px; font-weight: 600; color: #0d1631; }
</style></head><body>
  <img src="data:image/png;base64,${ICON}" alt="">
  <span class="brand">STRATUM</span>
</body></html>`;

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true });

for (const [scale, file] of [[1, 'portainer-logo.png'], [2, 'portainer-logo@2x.png']]) {
  const page = await browser.newPage({ viewport: { width: 155, height: 55 }, deviceScaleFactor: scale });
  await page.setContent(HTML, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(ASSETS, file), omitBackground: true });
  await page.close();
  console.log(`${file}\t${fs.statSync(path.join(ASSETS, file)).size} B`);
}

await browser.close();
