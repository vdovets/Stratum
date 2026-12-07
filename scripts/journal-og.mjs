#!/usr/bin/env node
/**
 * OG-обложки журнала: 1200×630 PNG на каждую запись и по одной «общей» карточке
 * на язык. Рендер — Playwright/Chromium в том же контейнере, что и браузерные
 * тесты (`stratum/journal-tests:1.0`); в рантайме сайта ничего тяжёлого нет:
 * картинки лежат рядом с HTML и отдаются как статика.
 *
 *   node scripts/journal-og.mjs            # в dist/og/<lang>/<slug>.png
 *   node scripts/journal-og.mjs --check    # только проверить, что файлы на месте
 *
 * Запускается из scripts/journal-deploy.sh после build.py и до выкладки.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JOURNAL = path.join(ROOT, 'journal');
const DIST = path.join(JOURNAL, 'dist');
const W = 1200;
const H = 630;
const CHECK = process.argv.includes('--check');

const BRAND = {
  ru: { brand: 'Журнал Stratum', tagline: 'бортжурнал проекта', site: 'offlinenet.tech' },
  en: { brand: 'Stratum Journal', tagline: 'the project log', site: 'offlinenet.tech' },
};

const FONT_STACK = "'Liberation Serif', Georgia, 'Times New Roman', serif";
const MONO = "'Liberation Mono', 'DejaVu Sans Mono', monospace";

/** Знак в шапке карточки: тот же файл, что на сайте — data-URI, без сети. */
const MARK = `data:image/png;base64,${fs.readFileSync(path.join(ROOT, 'infra/pwa/assets/icon-192.png')).toString('base64')}`;

function parseFront(text) {
  const meta = {};
  if (text.startsWith('---')) {
    const fm = text.split('---')[1] || '';
    fm.split('\n').forEach(line => {
      const i = line.indexOf(':');
      if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    });
  }
  return meta;
}

function entries(lang) {
  const dir = lang === 'en' ? path.join(JOURNAL, 'entries', 'en') : path.join(JOURNAL, 'entries');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(n => n.endsWith('.md')).sort().map(name => {
    const slug = name.slice(0, -3);
    const meta = parseFront(fs.readFileSync(path.join(dir, name), 'utf8'));
    return { slug, lang, title: meta.title || slug, date: meta.date || '', tags: meta.tags || '' };
  });
}

const fmtDate = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};

function cardHtml({ brand, tagline, site, title, kicker, meta, big }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: ${W}px; height: ${H}px; }
    body {
      background: #fbfaf7; color: #1c1c1c; padding: 64px 72px;
      display: flex; flex-direction: column; justify-content: space-between;
      font-family: ${FONT_STACK}; position: relative;
    }
    .top { display: flex; justify-content: space-between; align-items: center; }
    .brandwrap { display: flex; align-items: center; gap: 12px; }
    .mark { width: 42px; height: 42px; border-radius: 10px; display: block; }
    .brand { font-family: ${MONO}; font-size: 22px; letter-spacing: .6px; color: #2b4a6f; }
    .tagline { font-family: ${MONO}; font-size: 15px; color: #6b6b6b; }
    .title { font-size: ${big ? 76 : 64}px; line-height: 1.14; letter-spacing: -.4px; }
    .title.small { font-size: 44px; }
    .mid { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 24px 0; overflow: hidden; }
    .kicker { font-family: ${MONO}; font-size: 16px; text-transform: uppercase; letter-spacing: 1.6px; color: #6b6b6b; margin-bottom: 18px; }
    .foot { display: flex; justify-content: space-between; align-items: baseline; border-top: 1px solid #dcdcdc; padding-top: 18px; }
    .meta { font-family: ${MONO}; font-size: 17px; color: #6b6b6b; }
    .site { font-family: ${MONO}; font-size: 17px; color: #2b4a6f; }
    .rule { position: absolute; left: 0; top: 0; width: 8px; height: ${H}px; background: #2b4a6f; }
  </style></head><body>
    <span class="rule"></span>
    <div class="top"><div class="brandwrap"><img class="mark" src="${MARK}" alt=""><span class="brand">${brand}</span></div><span class="tagline">${tagline}</span></div>
    <div class="mid">
      ${kicker ? `<div class="kicker">${kicker}</div>` : ''}
      <div class="title" id="title">${title}</div>
    </div>
    <div class="foot"><span class="meta">${meta}</span><span class="site">${site}</span></div>
  </body></html>`;
}

async function fit(page) {
  return page.evaluate(() => {
    const el = document.getElementById('title');
    if (!el) return 0;
    let size = parseFloat(getComputedStyle(el).fontSize);
    const min = 30;
    while (el.scrollHeight > el.clientHeight + 2 && size > min) {
      size -= 3;
      el.style.fontSize = size + 'px';
    }
    return Math.round(size);
  });
}

async function main() {
  if (CHECK) {
    const missing = [];
    for (const lang of ['ru', 'en']) {
      for (const e of entries(lang)) {
        const f = path.join(DIST, 'og', lang, e.slug + '.png');
        if (!fs.existsSync(f)) missing.push(`${lang}/${e.slug}`);
      }
      if (!fs.existsSync(path.join(DIST, 'og', lang, 'default.png'))) missing.push(`${lang}/default`);
    }
    if (missing.length) {
      console.error('og: нет обложек — ' + missing.slice(0, 5).join(', '));
      process.exit(1);
    }
    console.log('og: все обложки на месте');
    return;
  }

  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  let made = 0;

  for (const lang of ['ru', 'en']) {
    const dir = path.join(DIST, 'og', lang);
    fs.mkdirSync(dir, { recursive: true });
    const b = BRAND[lang];

    // Общая карточка языка — для главной, карты, поиска и серий.
    await page.setContent(cardHtml({
      brand: b.brand, tagline: b.tagline, site: b.site,
      title: lang === 'ru' ? 'Что построили — и что из этого вышло' : 'What we built — and what came of it',
      kicker: '', meta: lang === 'ru' ? 'записи каждый день' : 'posts every day', big: false,
    }), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await fit(page);
    await page.screenshot({ path: path.join(dir, 'default.png') });
    made += 1;

    for (const e of entries(lang)) {
      const kicker = (e.tags || '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 3)
        .map(t => '#' + t).join('  ');
      await page.setContent(cardHtml({
        brand: b.brand, tagline: b.tagline, site: b.site,
        title: e.title, kicker, meta: `${fmtDate(e.date)} · ${b.brand}`, big: false,
      }), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await fit(page);
      await page.screenshot({ path: path.join(dir, e.slug + '.png') });
      made += 1;
    }
  }

  await browser.close();
  console.log(`og: ${made} обложек в ${path.relative(ROOT, path.join(DIST, 'og'))}`);
}

main().catch(e => { console.error('og: ' + e.message); process.exit(1); });
