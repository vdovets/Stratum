#!/usr/bin/env node
/**
 * Проверка журнала Stratum: доступность, контент, ссылки, двуязычие, счётчик,
 * безопасность, редакция. Пишет journal/test-status.json и test-findings.json.
 *
 *   node scripts/journal-check.mjs            # полный авто-прогон
 *   node scripts/journal-check.mjs --quick    # перед выпуском
 *   node scripts/journal-check.mjs --playwright  # + визуальные (в контейнере)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.JOURNAL_BASE || 'https://offlinenet.tech';
const COUNTER = process.env.COUNTER_BASE || 'https://counter.offlinenet.io';
const QUICK = process.argv.includes('--quick');
const WITH_PW = process.argv.includes('--playwright') || process.env.JOURNAL_PLAYWRIGHT === '1';
const PLAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'journal/test-plan.json'), 'utf8'));
const STATUS_PATH = path.join(ROOT, 'journal/test-status.json');
const FINDINGS_PATH = path.join(ROOT, 'journal/test-findings.json');
const ARTIFACTS = path.join(ROOT, 'journal/test-artifacts');
const iso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const now = iso();

const allTests = PLAN.groups.flatMap(g => g.tests.map(t => ({ ...t, group: g.title })));
const testById = Object.fromEntries(allTests.map(t => [t.id, t]));
const prev = readJson(STATUS_PATH, {});
const prevTests = prev.tests || {};
const findings = readJson(FINDINGS_PATH, { items: [] });
const status = {};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function mark(id, ok, note = '') {
  if (!testById[id]) return;
  status[id] = { status: ok ? 'pass' : 'fail', note, ts: now };
  if (!ok) {
    const found = findings.items.find(x => x.id === id && x.status === 'open');
    if (found) {
      found.note = note; found.ts = now;
    } else {
      findings.items.push({
        id, title: testById[id].title, status: 'open', expected: testById[id].expect,
        got: note, found: now,
      });
    }
  } else {
    const open = findings.items.find(x => x.id === id && x.status === 'open');
    if (open) { open.status = 'fixed'; open.fixed = now; }
  }
}

function skip(id, note) {
  if (!status[id]) {
    const prev = prevTests[id];
    status[id] = prev && prev.status !== 'todo' ? prev : { status: 'todo', note, ts: now };
  }
}

async function fetchText(url, opts = {}) {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(opts.timeout || 15000),
      ...opts,
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, headers: res.headers, text, url: res.url };
  } catch (e) {
    return { ok: false, status: 0, headers: new Headers(), text: '', error: e.message, url };
  }
}

const meta = (html, re) => { const m = html.match(re); return m ? m[1] : ''; };
const titleOf = html => meta(html, /<title[^>]*>([\s\S]*?)<\/title>/i).trim();
const descOf = html => meta(html, /<meta\s+name="description"\s+content="([^"]*)"/i);
const canonicalOf = html => meta(html, /<link\s+rel="canonical"\s+href="([^"]*)"/i);
const linksOf = html => [...html.matchAll(/<a\s[^>]*href="([^"]+)"/gi)].map(m => m[1]);
const pathsOf = html => [...html.matchAll(/href="(\/[^"#?]+)"/g)].map(m => m[1]);
const strip = s => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

function setStatic(id, note) { status[id] = { status: 'todo', note, ts: now }; }

async function checkPage(id, url, expectText) {
  const r = await fetchText(url);
  if (!r.ok) return mark(id, false, `HTTP ${r.status} ${url}`);
  if (expectText && !r.text.includes(expectText)) return mark(id, false, `нет «${expectText}» на ${url}`);
  return mark(id, true, `HTTP ${r.status}`);
}

async function main() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const home = await fetchText(BASE + '/');
  const en = await fetchText(BASE + '/en/');

  /* A. Доступность */
  mark('J-01', home.ok && home.text.includes('Stratum'), `HTTP ${home.status}`);
  mark('J-02', en.ok && /Stratum Journal/i.test(en.text), `HTTP ${en.status}`);

  const ruSlugs = fs.readdirSync(path.join(ROOT, 'journal/entries')).filter(n => n.endsWith('.md')).map(n => n.slice(0, -3));
  const enSlugs = fs.readdirSync(path.join(ROOT, 'journal/entries/en')).filter(n => n.endsWith('.md')).map(n => n.slice(0, -3));
  let badPages = [];
  for (const slug of new Set([...ruSlugs, ...enSlugs])) {
    for (const p of [ `/posts/${slug}.html`, `/en/posts/${slug}.html` ]) {
      const r = await fetchText(BASE + p);
      if (!r.ok) badPages.push(`${p} ${r.status}`);
    }
  }
  mark('J-03', badPages.length === 0, badPages.join('; ') || 'все записи 200');

  const map = await fetchText(BASE + '/map.html');
  const enMap = await fetchText(BASE + '/en/map.html');
  mark('J-04', map.ok && enMap.ok && map.text.includes('id="world"') && map.text.includes('country-table'),
    `map ${map.status}, en ${enMap.status}`);

  const assets = [
    ['/style.css', 'text/css'], ['/app.js', 'javascript'], ['/world.svg', 'image/svg+xml'], ['/countries.json', 'application/json'],
  ];
  let badAssets = [];
  for (const [p, type] of assets) {
    const r = await fetchText(BASE + p);
    if (!r.ok || !(r.headers.get('content-type') || '').includes(type)) badAssets.push(`${p} ${r.status} ${r.headers.get('content-type')}`);
  }
  mark('J-05', badAssets.length === 0, badAssets.join('; ') || 'ассеты 200');

  const feed = await fetchText(BASE + '/feed.xml');
  const enFeed = await fetchText(BASE + '/en/feed.xml');
  const sitemap = await fetchText(BASE + '/sitemap.xml');
  const robots = await fetchText(BASE + '/robots.txt');
  mark('J-06', feed.ok && enFeed.ok && sitemap.ok && robots.ok && robots.text.includes('Sitemap:'),
    `feed ${feed.status}, ${enFeed.status}, sitemap ${sitemap.status}, robots ${robots.status}`);

  const health = await fetchText(COUNTER + '/health');
  let healthJson = null; try { healthJson = JSON.parse(health.text); } catch {}
  mark('J-07', health.ok && healthJson && healthJson.ok && healthJson.geo, `HTTP ${health.status}, geo ${healthJson && healthJson.geo}`);

  const stats = await fetchText(COUNTER + '/stats');
  let statsJson = null; try { statsJson = JSON.parse(stats.text); } catch {}
  mark('J-08', stats.ok && statsJson && typeof statsJson.total === 'number', `HTTP ${stats.status}`);

  /* B. Контент и SEO */
  mark('J-09', titleOf(home.text).length > 5 && descOf(home.text).length > 20, titleOf(home.text));
  const ogOk = ['og:title', 'og:description', 'og:url'].every(p => home.text.includes(`property="${p}"`));
  mark('J-10', !!canonicalOf(home.text) && ogOk, canonicalOf(home.text));
  const hreflang = ['hreflang="ru"', 'hreflang="en"', 'hreflang="x-default"'].every(x => home.text.includes(x));
  mark('J-11', hreflang && /<html\s+lang="(ru|en)"/i.test(home.text), 'hreflang + lang');
  const post = await fetchText(BASE + '/posts/2026-12-02-project-day.html');
  const h1 = (post.text.match(/<h1[\s>]/gi) || []).length;
  mark('J-12', post.ok && h1 === 1, `h1=${h1}`);

  const hrefs = new Set();
  for (const html of [home.text, en.text, post.text]) {
    for (const href of pathsOf(html)) {
      if (href.startsWith('//')) continue;
      if (href.startsWith('/en/') || href.startsWith('/posts/') || href === '/' || href === '/en/' || href.startsWith('/map')) hrefs.add(href);
    }
  }
  const broken = [];
  for (const href of [...hrefs].slice(0, 40)) {
    const r = await fetchText(BASE + href);
    if (!r.ok) broken.push(`${href} ${r.status}`);
  }
  mark('J-13', broken.length === 0, broken.join('; ') || `${hrefs.size} ссылок`);

  const locs = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const badLocs = [];
  for (const loc of locs.slice(0, 30)) {
    const r = await fetchText(loc);
    if (!r.ok) badLocs.push(`${loc} ${r.status}`);
  }
  mark('J-14', locs.length >= 10 && badLocs.length === 0, `${locs.length} URL, битых ${badLocs.length}`);

  mark('J-15', /<rss[^>]*>/.test(feed.text) && /<channel>/.test(feed.text) && (feed.text.match(/<item>/g) || []).length >= 5,
    `item=${(feed.text.match(/<item>/g) || []).length}`);
  mark('J-16', robots.ok && /Allow:\s*\//.test(robots.text) && /Sitemap:\s*https/.test(robots.text), `HTTP ${robots.status}`);

  const start = await fetchText(BASE + '/start.html');
  const enStart = await fetchText(BASE + '/en/start.html');
  const startH1 = (start.text.match(/<h1[\s>]/gi) || []).length;
  mark('J-41', start.ok && enStart.ok && startH1 === 1,
    `start ${start.status}/${enStart.status}, h1=${startH1}`);

  /* C. Двуязычие */
  const ruSet = new Set(ruSlugs), enSet = new Set(enSlugs);
  const missing = [...ruSet].filter(s => !enSet.has(s)).concat([...enSet].filter(s => !ruSet.has(s)));
  mark('J-17', missing.length === 0, missing.join(', ') || `${ruSet.size} пар`);

  const enPost = await fetchText(BASE + '/en/posts/2026-12-02-project-day.html');
  const ruPost = await fetchText(BASE + '/posts/2026-12-02-project-day.html');
  mark('J-18', ruPost.text.includes('/en/posts/2026-12-02-project-day.html') && enPost.text.includes('/posts/2026-12-02-project-day.html'),
    'переключатели ведут на пару');
  const enCount = (en.text.match(/class="post-title"/g) || []).length;
  mark('J-19', enCount === enSlugs.length, `${enCount} постов`);
  const journal = (home.text.match(/window\.JOURNAL = (\{[\s\S]*?\});<\/script>/) || [])[1];
  let journalJson = null; try { journalJson = JSON.parse(journal); } catch {}
  mark('J-20', journalJson && journalJson.lang === 'ru' && journalJson.months && journalJson.months.length === 12,
    journalJson ? journalJson.lang : 'нет JSON');

  /* D. Счётчик и карта */
  const opt = await fetch(COUNTER + '/hit', {
    method: 'OPTIONS',
    headers: { Origin: BASE, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  mark('J-21', opt && opt.status === 204 && (opt.headers.get('access-control-allow-origin') || '').length > 0,
    opt ? `HTTP ${opt.status}` : 'нет ответа');

  const before = statsJson ? statsJson.total : 0;
  const botHit = await fetchText(COUNTER + '/hit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'curl/8.5.0' },
    body: JSON.stringify({ page: '/__check__', lang: 'ru' }),
  });
  const afterStats = await fetchText(COUNTER + '/stats');
  let afterJson = null; try { afterJson = JSON.parse(afterStats.text); } catch {}
  mark('J-22', botHit.ok && afterJson && afterJson.total === before, `total ${before} -> ${afterJson && afterJson.total}`);

  const countries = await fetchText(BASE + '/countries.json');
  let countriesJson = null; try { countriesJson = JSON.parse(countries.text); } catch {}
  const countryCount = countriesJson ? Object.keys(countriesJson).length : 0;
  const badCentroid = countriesJson ? Object.values(countriesJson).filter(c => !(c.x >= 0 && c.x <= 100 && c.y >= 0 && c.y <= 100)).length : 1;
  mark('J-23', countryCount > 100 && badCentroid === 0, `${countryCount} стран, плохих ${badCentroid}`);

  const svg = await fetchText(BASE + '/world.svg');
  const isoCount = (svg.text.match(/data-iso=/g) || []).length;
  mark('J-24', svg.ok && isoCount > 150 && svg.text.includes('fill="#e9e4d9"'), `${isoCount} путей, fill ${svg.text.includes('fill="#e9e4d9"')}`);

  const sum = statsJson ? Object.values(statsJson.countries || {}).reduce((a, b) => a + b, 0) : -1;
  mark('J-25', statsJson && sum === statsJson.total, `сумма ${sum}, total ${statsJson && statsJson.total}`);
  mark('J-42', statsJson && typeof statsJson.live === 'number', `live ${statsJson && statsJson.live}`);
  const top = await fetchText(COUNTER + '/top?days=30&limit=5');
  let topJson = null; try { topJson = JSON.parse(top.text); } catch {}
  mark('J-43', top.ok && topJson && Array.isArray(topJson.items), `items ${topJson && topJson.items && topJson.items.length}`);

  /* E. Безопасность */
  const hsts = (home.headers.get('strict-transport-security') || '').length > 0;
  mark('J-26', home.ok && hsts, hsts ? 'HSTS есть' : 'HSTS нет');

  const publicHtml = [home.text, en.text, post.text, map.text, enMap.text].join('\n');
  const internal = ['core.offlinenet.io', 'agents.offlinenet.io', 'infra.offlinenet.io', 'logs.offlinenet.io', '82.23.177.216'];
  const foundInternal = internal.filter(x => publicHtml.includes(x));
  mark('J-27', foundInternal.length === 0, foundInternal.join(', ') || 'чисто');
  const secretRe = [/PRIVATE KEY/, /TELEGRAM_BOT_TOKEN/, /FTP_PASS\s*=/, /PORTRAINER|PORTAINER/];
  const secrets = secretRe.filter(re => re.test(publicHtml)).map(String);
  mark('J-28', secrets.length === 0, secrets.join(', ') || 'нет секретов');

  const portal = await fetchText('https://core.offlinenet.io/incidents.html');
  mark('J-29', portal.status === 401, `HTTP ${portal.status}`);
  const missingPage = await fetchText(BASE + '/no-such-page-please');
  mark('J-30', missingPage.status === 404, `HTTP ${missingPage.status}`);

  /* F. Визуальные */
  if (WITH_PW) {
    try {
      const require = createRequire(import.meta.url);
      const { chromium } = require('playwright');
      const browser = await chromium.launch({ headless: true });
      const errors = [];
      const pages = [
        { id: 'J-31', w: 1440, h: 900, url: '/' },
        { id: 'J-32', w: 1024, h: 768, url: '/en/' },
        { id: 'J-33', w: 390, h: 844, url: '/posts/2026-12-02-project-day.html' },
      ];
      for (const p of pages) {
        const page = await browser.newPage({ viewport: { width: p.w, height: p.h }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
        page.on('console', m => { if (m.type() === 'error') errors.push(`${p.url}: ${m.text()}`); });
        page.on('requestfailed', r => errors.push(`${p.url}: ${r.url()}`));
        await page.goto(BASE + p.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForTimeout(1500);
        const info = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          calendar: !!document.querySelector('#calendar .cal-grid'),
          map: !!document.querySelector('#map-dots'),
        }));
        await page.screenshot({ path: path.join(ARTIFACTS, `${p.id}-${p.w}.png`), fullPage: false });
        await page.close();
        mark(p.id, !info.overflow, `overflow=${info.overflow}, calendar=${info.calendar}, map=${info.map}`);
      }
      // Мобильная карта
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await page.goto(BASE + '/map.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(1500);
      const mapInfo = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > window.innerWidth + 1, hasSvg: !!document.querySelector('#world') }));
      await page.screenshot({ path: path.join(ARTIFACTS, 'J-33-map.png'), fullPage: false });
      await page.close();
      mark('J-33', !mapInfo.overflow && mapInfo.hasSvg, `map overflow=${mapInfo.overflow}, svg=${mapInfo.hasSvg}`);
      // Тёмная тема: системная, без переключателя
      const dark = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await dark.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await dark.waitForTimeout(1500);
      const darkInfo = await dark.evaluate(() => ({ overflow: document.documentElement.scrollWidth > window.innerWidth + 1, dark: window.matchMedia('(prefers-color-scheme: dark)').matches }));
      await dark.screenshot({ path: path.join(ARTIFACTS, 'J-44-dark.png'), fullPage: false });
      await dark.close();
      mark('J-44', !darkInfo.overflow, `overflow=${darkInfo.overflow}, dark=${darkInfo.dark}`);
      mark('J-34', errors.length === 0, errors.slice(0, 4).join('; ') || '0 ошибок');
      await browser.close();
    } catch (e) {
      for (const id of ['J-31', 'J-32', 'J-33', 'J-34']) skip(id, 'Playwright недоступен: ' + e.message.slice(0, 80));
    }
  } else {
    for (const id of ['J-31', 'J-32', 'J-33', 'J-34']) skip(id, 'нужен запуск с --playwright');
  }
  skip('J-35', 'ручная проверка в Telegram in-app');

  /* G. Редакция */
  const log = (() => { try { return fs.readFileSync(path.join(ROOT, 'journal/editorial-log.md'), 'utf8'); } catch { return ''; } })();
  mark('J-36', /\d{4}-\d{2}-\d{2}/.test(log), 'журнал выпусков есть');
  const today = now.slice(0, 10);
  const todayPosts = ruSlugs.filter(s => s.startsWith(today)).length;
  mark('J-37', todayPosts <= 4, `${todayPosts} постов за ${today}`);
  const dup = ruSlugs.filter((s, i) => ruSlugs.indexOf(s) !== i);
  mark('J-38', dup.length === 0, dup.join(', ') || 'слаги уникальны');
  skip('J-39', 'ручной: publish.py --dry-run');
  skip('J-40', 'ручной: stats после публикации');

  /* Сохранить */
  for (const t of allTests) if (!status[t.id]) skip(t.id, 'не проверялось');
  const testsMerged = { ...prevTests };
  for (const t of allTests) {
    if (t.mode === 'manual' && !status[t.id]) {
      // сохранить прежний ручной статус
      continue;
    }
    testsMerged[t.id] = status[t.id];
  }
  const values = Object.values(testsMerged);
  const summary = {
    updated: now,
    run: QUICK ? 'quick' : 'full',
    total: allTests.length,
    pass: values.filter(v => v.status === 'pass').length,
    fail: values.filter(v => v.status === 'fail').length,
    todo: allTests.length - values.filter(v => v.status === 'pass' || v.status === 'fail').length,
    tests: testsMerged,
  };
  fs.writeFileSync(STATUS_PATH, JSON.stringify(summary, null, 2) + '\n');
  findings.updated = now;
  fs.writeFileSync(FINDINGS_PATH, JSON.stringify(findings, null, 2) + '\n');
  console.log(`journal-check ${summary.run}: pass ${summary.pass}, fail ${summary.fail}, todo ${summary.todo} из ${summary.total}`);
  for (const [id, v] of Object.entries(summary.tests)) if (v.status === 'fail') console.log('FAIL', id, v.note);
  process.exit(summary.fail > 0 ? 1 : 0);
}

main().catch(e => { console.error('journal-check: fatal', e); process.exit(2); });
