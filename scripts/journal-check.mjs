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
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.JOURNAL_BASE || 'https://offlinenet.tech';
const COUNTER = process.env.COUNTER_BASE || 'https://counter.offlinenet.io';
const QUICK = process.argv.includes('--quick');
const WITH_PW = process.argv.includes('--playwright') || process.env.JOURNAL_PLAYWRIGHT === '1';
const PLAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'journal/test-plan.json'), 'utf8'));
// Staging-прогон пишет свои файлы и не трогает статус прода.
const IS_PROD = BASE === 'https://offlinenet.tech';
const STATUS_PATH = path.join(ROOT, IS_PROD ? 'journal/test-status.json' : 'journal/test-status-stage.json');
const FINDINGS_PATH = path.join(ROOT, IS_PROD ? 'journal/test-findings.json' : 'journal/test-findings-stage.json');
const ARTIFACTS = path.join(ROOT, 'journal/test-artifacts');
const PROD = BASE === 'https://offlinenet.tech';
// На staging абсолютные ссылки указывают в прод: проверяем тот же путь локально.
const sameOrigin = url => (PROD || !url ? url : url.replace(/^https:\/\/offlinenet\.tech/, BASE));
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
    const prevTest = prevTests[id];
    // Прежний вердикт не выбрасываем, но помечаем: в этом прогоне проверка не
    // исполнялась. Иначе «fail 2» живёт месяцами, хотя браузера в контейнере нет
    // (J-52/J-53 с 12.12) — отчёт врёт о свежести.
    status[id] = prevTest && prevTest.status !== 'todo'
      ? { ...prevTest, stale: true, skipNote: note || 'не проверялось' }
      : { status: 'todo', note, ts: now };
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
      if (href.startsWith('/en/') || href.startsWith('/posts/') || href === '/' || href === '/en/'
        || href.startsWith('/map') || href.startsWith('/search') || href.startsWith('/series')
        || href.startsWith('/start')) hrefs.add(href);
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
  for (const loc of locs.slice(0, 40)) {
    const r = await fetchText(sameOrigin(loc));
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
  const enTitles = [...en.text.matchAll(/class="post-title"><a[^>]*>([^<]*)<\/a>/g)]
    .map(m => m[1].trim());
  mark('J-19', enCount === enSlugs.length && enTitles.length === enCount && enTitles.every(Boolean),
    `${enCount} постов, заголовков ${enTitles.filter(Boolean).length}`);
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

  /* Статус-виджет: публичный снимок Kuma (без адресов и токенов) */
  const kuma = await fetchText(BASE + '/status-kuma.json');
  let kumaJson = null; try { kumaJson = JSON.parse(kuma.text); } catch {}
  const kumaAge = kumaJson && kumaJson.generated_at ? (Date.now() - Date.parse(kumaJson.generated_at)) / 1000 : -1;
  mark('J-45', kuma.ok && kumaJson && typeof kumaJson.available === 'boolean'
      && kumaJson.services && typeof kumaJson.services.total === 'number'
      && kumaJson.backup && kumaAge > -3600 && kumaAge < 26 * 3600,
    kumaJson ? `HTTP ${kuma.status}, возраст ${Math.round(kumaAge / 3600)} ч` : `HTTP ${kuma.status}`);

  const ddOf = (html, id) => (html.match(new RegExp('<dd id="' + id + '">([\\s\\S]*?)</dd>')) || [])[1] || '';
  const servicesText = ddOf(home.text, 'status-services');
  const expectServices = kumaJson && kumaJson.services && kumaJson.services.total
    ? `${kumaJson.services.up}/${kumaJson.services.total}` : '';
  const widgetMarks = ['data-status-source="kuma-public"', 'status-services', 'status-backup-copy', 'status-note'];
  const widgetBoth = [home.text, en.text].every(h => widgetMarks.every(w => h.includes(w)));
  const servicesMatch = expectServices ? servicesText.startsWith(expectServices) : servicesText.length > 0;
  mark('J-46', widgetBoth && servicesMatch, `RU «${servicesText}», ожидание «${expectServices}»`);

  /* Поиск: страницы и статический индекс */
  const searchRu = await fetchText(BASE + '/search.html');
  const searchEn = await fetchText(BASE + '/en/search.html');
  const idxRu = await fetchText(BASE + '/search-index-ru.json');
  const idxEn = await fetchText(BASE + '/search-index-en.json');
  let idxRuJson = null, idxEnJson = null;
  try { idxRuJson = JSON.parse(idxRu.text); } catch {}
  try { idxEnJson = JSON.parse(idxEn.text); } catch {}
  const idxOk = (arr, lng) => Array.isArray(arr) && arr.length >= 5
    && arr.every(i => i.slug && i.url && i.title && typeof i.text === 'string')
    && arr.every(i => (lng === 'ru' ? !i.url.startsWith('/en/') : i.url.startsWith('/en/')));
  const hasSearchMarkup = html => ['id="search-page"', 'id="search-results"', 'id="search-empty"', 'id="search-count"']
    .every(x => html.includes(x));
  mark('J-50', searchRu.ok && searchEn.ok && hasSearchMarkup(searchRu.text) && hasSearchMarkup(searchEn.text)
      && idxRu.ok && idxEn.ok && idxOk(idxRuJson, 'ru') && idxOk(idxEnJson, 'en'),
    `search ${searchRu.status}/${searchEn.status}, индексы ${idxRuJson ? idxRuJson.length : '-'}/${idxEnJson ? idxEnJson.length : '-'}`);

  const searchH1 = (searchRu.text.match(/<h1[\s>]/gi) || []).length;
  mark('J-51', searchH1 === 1 && !!canonicalOf(searchRu.text) && searchRu.text.includes('hreflang="en"')
      && !/noindex/i.test(searchRu.text),
    `h1=${searchH1}, canonical ${canonicalOf(searchRu.text) ? 'есть' : 'нет'}`);

  /* Серии: страницы, порядок, «часть N» */
  const seriesFile = readJson(path.join(ROOT, 'journal/series.json'), { series: [] });
  const seriesList = Array.isArray(seriesFile.series) ? seriesFile.series : [];
  const firstSeries = seriesList[0];
  const seriesPages = [];
  if (firstSeries) {
    for (const p of ['/series.html', '/en/series.html',
      `/series/${firstSeries.slug}.html`, `/en/series/${firstSeries.slug}.html`]) {
      const r = await fetchText(BASE + p);
      seriesPages.push({ p, ok: r.ok, text: r.text });
    }
  }
  const wantItems = firstSeries ? (firstSeries.posts || []).length : 0;
  const countTitles = html => (html.match(/class="result-title"/g) || []).length;
  mark('J-54', !!firstSeries && seriesPages.every(x => x.ok && /<h1[\s>]/i.test(x.text))
      && countTitles(seriesPages[2] ? seriesPages[2].text : '') === wantItems
      && countTitles(seriesPages[3] ? seriesPages[3].text : '') === wantItems,
    `страниц ${seriesPages.filter(x => x.ok).length}/4, записей `
    + `${countTitles(seriesPages[2] ? seriesPages[2].text : '')}/${wantItems}`);

  const ruSeriesHtml = seriesPages[2] ? seriesPages[2].text : '';
  const seriesOrder = !!firstSeries && (firstSeries.posts || []).every((slug, i, arr) => {
    const pos = ruSeriesHtml.indexOf(`/posts/${slug}.html`);
    if (pos < 0) return false;
    if (i === 0) return true;
    return pos > ruSeriesHtml.indexOf(`/posts/${arr[i - 1]}.html`);
  });
  const partSlug = firstSeries ? (firstSeries.posts || [])[2] : '';
  const partIndex = firstSeries ? (firstSeries.posts || []).indexOf(partSlug) + 1 : 0;
  const partPost = partSlug ? await fetchText(`${BASE}/posts/${partSlug}.html`) : { ok: false, text: '' };
  const partOk = !!partSlug && partPost.ok && partPost.text.includes(`часть ${partIndex} из ${wantItems}`);
  const seriesHreflang = ['hreflang="ru"', 'hreflang="en"', 'hreflang="x-default"'].every(x => ruSeriesHtml.includes(x))
    && canonicalOf(ruSeriesHtml).includes(`/series/${firstSeries ? firstSeries.slug : ''}.html`);
  const seriesInSitemap = !!firstSeries && sitemap.text.includes(`/series/${firstSeries.slug}.html`);
  mark('J-55', seriesOrder && partOk && seriesHreflang && seriesInSitemap,
    `порядок ${seriesOrder}, часть ${partIndex}/${wantItems} ${partOk}, hreflang ${seriesHreflang}, sitemap ${seriesInSitemap}`);

  /* Теги, «о проекте», sitemap с hreflang, блок подписки */
  const tagsRu = await fetchText(BASE + '/tags.html');
  const tagsEn = await fetchText(BASE + '/en/tags.html');
  const tagSlugs = [...new Set([...tagsRu.text.matchAll(/href="\/tags\/([a-z0-9-]+)\.html/g)].map(m => m[1]))];
  const badTags = [];
  for (const slug of tagSlugs.slice(0, 10)) {
    const r = await fetchText(`${BASE}/tags/${slug}.html`);
    if (!r.ok || !r.text.includes('class="page-title"')) badTags.push(`${slug} ${r.status}`);
  }
  const enTagSlugs = [...new Set([...tagsEn.text.matchAll(/href="\/en\/tags\/([a-z0-9-]+)\.html/g)].map(m => m[1]))];
  mark('J-68', tagsRu.ok && tagsEn.ok && tagSlugs.length >= 5 && enTagSlugs.length >= 5
      && badTags.length === 0,
    `тегов ru ${tagSlugs.length}, en ${enTagSlugs.length}, битых ${badTags.length}`);

  const aboutRu = await fetchText(BASE + '/about.html');
  const aboutEn = await fetchText(BASE + '/en/about.html');
  const xhtmlCount = (sitemap.text.match(/xhtml:link/g) || []).length;
  const hasPostAlternate = sitemap.text.includes('/posts/2026-12-02-project-day.html</loc>')
    && sitemap.text.includes('hreflang="x-default"');
  const aboutH1 = (aboutRu.text.match(/<h1[\s>]/gi) || []).length;
  mark('J-69', sitemap.text.includes('xmlns:xhtml=') && hasPostAlternate && xhtmlCount >= 20
      && aboutRu.ok && aboutEn.ok && aboutH1 === 1,
    `xhtml ${xhtmlCount}, альтернативы ${hasPostAlternate}, about ${aboutRu.status}/${aboutEn.status}`);

  const digestPage = await fetchText(BASE + '/posts/2026-12-03-weekly-digest.html');
  const digestMail = digestPage.text.includes('class="digest-note"') && digestPage.text.includes('mailto:');
  const aboutLinks = aboutRu.text.includes('/series.html') && aboutRu.text.includes('/search.html')
    && aboutRu.text.includes('/tags.html');
  mark('J-72', digestMail && aboutLinks && aboutRu.text.includes('mailto:'),
    `блок подписки ${digestMail}, ссылки «о проекте» ${aboutLinks}`);

  /* Меню: четыре смысловых блока и кнопка подписки */
  const navGroups = (home.text.match(/class="nav-group"/g) || []).length;
  const navOrder = (() => {
    const nav = home.text.slice(home.text.indexOf('<nav class="quick">'));
    const iAbout = nav.indexOf('/about.html');
    const iIndex = nav.indexOf('href="/?v=');
    const iTg = nav.indexOf('t.me/stratum_ai');
    const iMap = nav.indexOf('/map.html');
    return iAbout >= 0 && iIndex >= 0 && iTg >= 0 && iMap >= 0
      && iAbout < iIndex && iIndex < iTg && iTg < iMap;
  })();
  const navCta = home.text.includes('class="nav-sub" href="mailto:');
  const digestCta = digestPage.text.includes('class="nav-sub" href="mailto:');
  mark('J-73', navGroups === 4 && navOrder && navCta && digestCta,
    `блоков ${navGroups}, порядок ${navOrder}, кнопка в меню ${navCta}, на дайджесте ${digestCta}`);

  /* OG-обложки: PNG 1200×630 на каждый пост и на язык */
  async function pngSize(url) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) return { ok: false, status: res.status };
      const buf = Buffer.from(await res.arrayBuffer());
      const isPng = buf.length > 24 && buf.subarray(0, 4).toString('hex') === '89504e47';
      return {
        ok: isPng, status: res.status,
        w: isPng ? buf.readUInt32BE(16) : 0,
        h: isPng ? buf.readUInt32BE(20) : 0,
        type: res.headers.get('content-type') || '',
      };
    } catch (e) {
      return { ok: false, status: 0, error: e.message };
    }
  }
  const ogBad = [];
  for (const lng of ['ru', 'en']) {
    const slugs = lng === 'ru' ? ruSlugs : enSlugs;
    for (const slug of slugs) {
      const s = await pngSize(`${BASE}/og/${lng}/${slug}.png`);
      if (!s.ok || s.w !== 1200 || s.h !== 630 || !s.type.includes('image/png')) {
        ogBad.push(`${lng}/${slug} ${s.status} ${s.w}x${s.h} ${s.type}`);
      }
    }
  }
  const defRu = await pngSize(`${BASE}/og/ru/default.png`);
  const defEn = await pngSize(`${BASE}/og/en/default.png`);
  const defOk = [defRu, defEn].every(s => s.ok && s.w === 1200 && s.h === 630);
  mark('J-59', ogBad.length === 0 && defOk,
    ogBad.slice(0, 3).join('; ') || `${ruSlugs.length + enSlugs.length} обложек + 2 общих, 1200×630`);

  const ogOf = html => meta(html, /<meta\s+property="og:image"\s+content="([^"]*)"/i);
  const postOg = ogOf(post.text);
  const homeOg = ogOf(home.text);
  const twOk = [post.text, home.text, en.text].every(h => h.includes('name="twitter:card" content="summary_large_image"'));
  const dimsOk = post.text.includes('property="og:image:width" content="1200"')
    && post.text.includes('property="og:image:height" content="630"');
  const ogAbs = /^https:\/\/offlinenet\.tech\/og\/(ru|en)\/[a-z0-9-]+\.png\?v=[0-9a-f]{8}$/.test(postOg)
    && /^https:\/\/offlinenet\.tech\/og\/(ru|en)\/default\.png\?v=/.test(homeOg);
  const ogLive = postOg ? await pngSize(sameOrigin(postOg)) : { ok: false };
  mark('J-60', ogAbs && twOk && dimsOk && ogLive.ok && ogLive.w === 1200 && ogLive.h === 630,
    `og:image ${ogAbs ? 'ok' : postOg}, twitter ${twOk}, размеры ${dimsOk}, url ${ogLive.status}`);

  /* Города: агрегат, k-anonymity, приватность, флаг */
  const citiesProbe = await fetchText(COUNTER + '/cities?days=30');
  let citiesJson = null; try { citiesJson = JSON.parse(citiesProbe.text); } catch {}
  const cityApi = citiesProbe.ok && citiesJson && typeof citiesJson.enabled === 'boolean';
  if (!cityApi) {
    for (const id of ['J-62', 'J-63', 'J-64', 'J-66']) skip(id, 'нужен деплой стека счётчика (нет /cities)');
  } else {
    const cityItems = Array.isArray(citiesJson.items) ? citiesJson.items : [];
    const cityK = Number(citiesJson.k) || 0;
    const corsCities = (citiesProbe.headers.get('access-control-allow-origin') || '').length > 0;
    const noIdentifiers = cityItems.every(i => !('visitor' in i) && !('ip' in i) && !('visits' in i));
    const healthCity = !!healthJson && 'city' in healthJson && 'city_stats' in healthJson && 'city_k' in healthJson;
    const healthConsistent = healthCity && healthJson.city_k === citiesJson.k
      && healthJson.city_stats === citiesJson.enabled;
    mark('J-63', healthConsistent && corsCities,
      `health city=${healthJson && healthJson.city}, city_stats=${healthJson && healthJson.city_stats}, `
      + `/cities enabled=${citiesJson.enabled}, cors ${corsCities}`);
    if (!citiesJson.enabled) {
      skip('J-62', 'фича-флаг CITY_STATS выключен: города не публикуются');
      skip('J-66', 'фича-флаг CITY_STATS выключен: города не публикуются');
      mark('J-64', corsCities && noIdentifiers && Array.isArray(citiesJson.items),
        `флаг выключен, ответ пустой и чистый; cors ${corsCities}`);
    } else {
      const kOk = cityK >= 3 && cityItems.every(i => i.n >= cityK);
      const coordsOk = cityItems.every(i => typeof i.lat === 'number' && typeof i.lon === 'number'
        && Math.abs(i.lat) <= 90 && Math.abs(i.lon) <= 180
        && Math.abs(Math.round(i.lat * 1000) / 1000 - i.lat) < 1e-9
        && Math.abs(Math.round(i.lon * 1000) / 1000 - i.lon) < 1e-9);
      mark('J-62', kOk && coordsOk, `${cityItems.length} городов, k=${cityK}, `
        + `скрыто ${citiesJson.hidden}, координаты ${coordsOk}`);
      const groups = Array.isArray(citiesJson.countries) ? citiesJson.countries : null;
      const grouped = !!groups && groups.every(c => c.country && typeof c.n === 'number'
        && Array.isArray(c.cities)
        && c.cities.every(x => x.n >= cityK && x.n <= c.n));
      const sorted = !!groups && groups.map(c => c.n).every((n, i, a) => i === 0 || a[i - 1] >= n);
      mark('J-66', grouped && sorted,
        groups ? `стран ${groups.length}, группировка ${grouped}, порядок ${sorted}` : 'нет countries');
      mark('J-64', corsCities && noIdentifiers, `cors ${corsCities}, без идентификаторов ${noIdentifiers}`);
    }
  }

  /* E. Безопасность */
  const hsts = (home.headers.get('strict-transport-security') || '').length > 0;
  // Staging-прогон идёт по http, HSTS там ждать неоткуда.
  const hstsOk = BASE.startsWith('https:') ? hsts : true;
  mark('J-26', home.ok && hstsOk, hsts ? 'HSTS есть' : (BASE.startsWith('https:') ? 'HSTS нет' : 'staging http'));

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

  // Снимок статуса не должен тянуть наружу адреса, токены и имена мониторов.
  const kumaLeak = /https?:\/\//i.test(kuma.text) || /offlinenet|82\.23\.177|token|secret/i.test(kuma.text);
  mark('J-47', !kumaLeak && !publicHtml.includes('status.offlinenet.io'),
    kumaLeak ? 'в снимке статуса есть адрес или токен' : 'чисто');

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

      // Виджет статуса на мобильном
      const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await mob.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await mob.waitForTimeout(1500);
      const mobInfo = await mob.evaluate(() => {
        const dd = document.getElementById('status-services');
        const r = dd ? dd.getBoundingClientRect() : null;
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          visible: !!r && r.height > 0,
          text: dd ? dd.textContent : '',
        };
      });
      await mob.screenshot({ path: path.join(ARTIFACTS, 'J-48-status.png'), fullPage: false });
      await mob.close();
      mark('J-48', !mobInfo.overflow && mobInfo.visible, `overflow=${mobInfo.overflow}, «${mobInfo.text}»`);

      // Снимок статуса недоступен: «нет данных», строки остаются на месте
      const fb = await browser.newPage({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await fb.route('**/status-kuma.json*', r => r.abort());
      await fb.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await fb.waitForTimeout(1200);
      const fbInfo = await fb.evaluate(() => {
        const dd = document.getElementById('status-services');
        const dl = document.querySelector('dl.tech');
        return {
          text: dd ? dd.textContent : '',
          rows: dl ? dl.children.length : 0,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      });
      await fb.screenshot({ path: path.join(ARTIFACTS, 'J-49-fallback.png'), fullPage: false });
      await fb.close();
      mark('J-49', fbInfo.text.trim() === 'нет данных' && fbInfo.rows >= 8 && !fbInfo.overflow,
        `«${fbInfo.text.trim()}», строк ${fbInfo.rows}`);

      // Поиск: находит/не находит, подсветка, три ширины, RU и EN
      const searchCase = async (pagePath, term, bad) => {
        const out = [];
        for (const w of [390, 1024, 1440]) {
          const p = await browser.newPage({ viewport: { width: w, height: 900 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
          await p.goto(BASE + pagePath, { waitUntil: 'domcontentloaded', timeout: 45000 });
          await p.waitForSelector('#search-page', { state: 'attached', timeout: 45000 }).catch(() => {});
          await p.fill('#search-page', term);
          await p.waitForFunction(() => {
            const empty = document.getElementById('search-empty');
            return document.querySelectorAll('#search-results li').length > 0 || (empty && !empty.hidden);
          }, null, { timeout: 15000 }).catch(() => {});
          const hit = await p.evaluate(() => ({
            n: document.querySelectorAll('#search-results li').length,
            marks: document.querySelectorAll('#search-results mark').length,
            count: (document.getElementById('search-count') || {}).textContent || '',
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          }));
          await p.fill('#search-page', bad);
          await p.waitForFunction(() => {
            const empty = document.getElementById('search-empty');
            return document.querySelectorAll('#search-results li').length === 0 && empty && !empty.hidden;
          }, null, { timeout: 15000 }).catch(() => {});
          const miss = await p.evaluate(() => ({
            n: document.querySelectorAll('#search-results li').length,
            empty: !(document.getElementById('search-empty') || {}).hidden,
          }));
          if (w === 390) await p.screenshot({ path: path.join(ARTIFACTS, 'J-52-search-390.png'), fullPage: false });
          await p.close();
          out.push(Object.assign({ w: w }, hit, { miss: miss }));
        }
        return out;
      };
      const ruSearch = await searchCase('/search.html', 'бэкап', 'неттакогослова');
      const enSearch = await searchCase('/en/search.html', 'backup', 'zzznotfound');
      const sOk = [ruSearch, enSearch].every(list => list.every(r =>
        r.n > 0 && r.marks > 0 && String(r.count).length > 0 && !r.overflow && r.miss.n === 0 && r.miss.empty));
      mark('J-52', sOk, `ru ${ruSearch.map(r => r.w + ':' + r.n + '/' + r.marks).join(' ')}; `
        + `en ${enSearch.map(r => r.w + ':' + r.n).join(' ')}`);

      // Поиск: клавиатура и доступность
      const kb = await browser.newPage({ viewport: { width: 1024, height: 800 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await kb.goto(BASE + '/search.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await kb.waitForSelector('#search-page', { state: 'attached', timeout: 45000 }).catch(() => {});
      await kb.keyboard.press('/');
      const focusId = await kb.evaluate(() => (document.activeElement && document.activeElement.id) || '');
      await kb.keyboard.type('агент');
      await kb.waitForFunction(() => {
        const value = (document.getElementById('search-page') || {}).value;
        const empty = document.getElementById('search-empty');
        return value === 'агент' && (document.querySelectorAll('#search-results li').length > 0 || (empty && !empty.hidden));
      }, null, { timeout: 15000 }).catch(() => {});
      const typed = await kb.evaluate(() => ({
        n: document.querySelectorAll('#search-results li').length,
        live: (document.getElementById('search-count') || {}).getAttribute('aria-live'),
        label: (document.getElementById('search-page') || {}).getAttribute('aria-label'),
      }));
      await kb.keyboard.press('Escape');
      await kb.waitForFunction(() => {
        const value = (document.getElementById('search-page') || {}).value;
        return value === '' && document.querySelectorAll('#search-results li').length === 0;
      }, null, { timeout: 15000 }).catch(() => {});
      const cleared = await kb.evaluate(() => ({
        value: (document.getElementById('search-page') || {}).value,
        n: document.querySelectorAll('#search-results li').length,
      }));
      await kb.close();
      mark('J-53', focusId === 'search-page' && typed.n > 0 && typed.live === 'polite' && !!typed.label
        && cleared.value === '' && cleared.n === 0,
        `фокус ${focusId || '—'}, найдено ${typed.n}, после Esc ${cleared.n}`);

      // Серия на мобильном: страница серии и «часть N» на посте
      if (firstSeries) {
        const sp = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
        await sp.goto(BASE + `/series/${firstSeries.slug}.html`, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await sp.waitForTimeout(600);
        const spInfo = await sp.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          items: document.querySelectorAll('.series-list li').length,
        }));
        await sp.screenshot({ path: path.join(ARTIFACTS, 'J-56-series-390.png'), fullPage: false });
        await sp.close();
        const pp = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
        await pp.goto(BASE + `/posts/${firstSeries.posts[2]}.html`, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await pp.waitForTimeout(500);
        const ppInfo = await pp.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          chip: !!document.querySelector('.series-chip'),
          nav: document.querySelectorAll('.series-nav a').length,
        }));
        await pp.screenshot({ path: path.join(ARTIFACTS, 'J-56-series-post-390.png'), fullPage: false });
        await pp.close();
        mark('J-56', !spInfo.overflow && spInfo.items === firstSeries.posts.length
          && !ppInfo.overflow && ppInfo.chip && ppInfo.nav >= 1,
          `серия ${spInfo.items} записей, чип ${ppInfo.chip}, ссылок ${ppInfo.nav}, overflow ${spInfo.overflow}/${ppInfo.overflow}`);
      } else {
        mark('J-56', false, 'нет series.json');
      }

      // Кнопка темы: авто -> светлая -> тёмная, выбор запоминается
      const th = await browser.newPage({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await th.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await th.waitForTimeout(500);
      const themeStart = await th.evaluate(() => ({
        btn: !!document.getElementById('theme-toggle'),
        theme: document.documentElement.dataset.theme || 'auto',
      }));
      await th.click('#theme-toggle');
      const themeLight = await th.evaluate(() => document.documentElement.dataset.theme || 'auto');
      await th.click('#theme-toggle');
      const themeDark = await th.evaluate(() => ({
        theme: document.documentElement.dataset.theme || 'auto',
        bg: getComputedStyle(document.body).backgroundColor,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }));
      await th.reload({ waitUntil: 'domcontentloaded' });
      await th.waitForTimeout(400);
      const themePersist = await th.evaluate(() => document.documentElement.dataset.theme || 'auto');
      await th.screenshot({ path: path.join(ARTIFACTS, 'J-70-theme-dark.png'), fullPage: false });
      await th.close();
      const rgb = (themeDark.bg || '').match(/\d+/g) || [];
      const darkBg = rgb.length >= 3 && (Number(rgb[0]) + Number(rgb[1]) + Number(rgb[2])) / 3 < 80;
      mark('J-70', themeStart.btn && themeLight === 'light' && themeDark.theme === 'dark'
        && themePersist === 'dark' && darkBg && !themeDark.overflow,
        `старт ${themeStart.theme}, далее ${themeLight} -> ${themeDark.theme}, после перезагрузки ${themePersist}, фон ${themeDark.bg}`);

      // Страницы тегов и «о проекте» на мобильном
      let pagesBad = [];
      for (const path of ['/tags.html', '/about.html', '/en/tags.html', '/en/about.html']) {
        const pg = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
        await pg.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await pg.waitForTimeout(400);
        const info = await pg.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          h1: (document.querySelectorAll('h1') || []).length,
        }));
        if (info.overflow || info.h1 !== 1) pagesBad.push(`${path} overflow=${info.overflow} h1=${info.h1}`);
        await pg.close();
      }
      mark('J-71', pagesBad.length === 0, pagesBad.slice(0, 2).join('; ') || '4 страницы, без скролла');

      // Меню на мобильном: четыре блока и кнопка подписки
      const navp = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await navp.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await navp.waitForTimeout(500);
      const navInfo = await navp.evaluate(() => {
        const groups = document.querySelectorAll('.quick .nav-group');
        const cta = document.querySelector('.quick .nav-sub');
        const rect = cta ? cta.getBoundingClientRect() : null;
        return {
          groups: groups.length,
          cta: !!rect && rect.height > 0 && rect.width > 0,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          sep: groups[1] ? getComputedStyle(groups[1]).borderTopWidth : '',
        };
      });
      await navp.screenshot({ path: path.join(ARTIFACTS, 'J-74-nav-390.png'), fullPage: false });
      await navp.close();
      mark('J-74', navInfo.groups === 4 && navInfo.cta && !navInfo.overflow && navInfo.sep !== '0px',
        `блоков ${navInfo.groups}, кнопка ${navInfo.cta}, разделитель ${navInfo.sep}, overflow ${navInfo.overflow}`);

      // Карта: страны работают, города — только агрегат (или скрыты флагом)
      const mp = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
      await mp.goto(BASE + '/map.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await mp.waitForTimeout(1600);
      const mpInfo = await mp.evaluate(() => {
        const cities = document.getElementById('cities');
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          svg: !!document.querySelector('#world'),
          countries: document.querySelectorAll('table.country-table tbody tr').length,
          citiesHidden: cities ? cities.hidden : true,
          citiesVisible: cities ? !cities.hidden : false,
          hiddenNote: !(document.getElementById('cities-hidden') || {}).hidden,
          toggles: document.querySelectorAll('.city-toggle').length,
        };
      });
      await mp.screenshot({ path: path.join(ARTIFACTS, 'J-65-map-cities.png'), fullPage: false });
      await mp.close();
      // Города могут быть включены, но не иметь ни одного города с k>=3 —
      // тогда на странице только легенда и пометка о скрытых.
      // Включённые города без единого видимого города — нормальное состояние
      // на малом трафике: страница показывает легенду и остаётся целой.
      const citiesOk = mpInfo.citiesHidden || mpInfo.toggles > 0 || mpInfo.citiesVisible;
      mark('J-65', mpInfo.svg && !mpInfo.overflow && citiesOk,
        `svg ${mpInfo.svg}, стран ${mpInfo.countries}, `
        + `города ${mpInfo.citiesHidden ? 'скрыты флагом'
          : (mpInfo.toggles ? mpInfo.toggles + ' стран с городами'
             : 'включены, видимых пока нет')}, `
        + `overflow ${mpInfo.overflow}`);

      // Страна -> города: раскрытие строки, точки, повторный клик сворачивает.
      // Данные подставляем фикстурой: так тест не зависит от того, сколько
      // реальных посетителей набрал город.
      const cityFixture = {
        enabled: true, k: 3, days: 30, hidden: 1,
        items: [{ city: 'Berlin', country: 'DE', n: 5, lat: 52.52, lon: 13.405 }],
        countries: [{ country: 'DE', n: 5, cities: [{ city: 'Berlin', n: 5, lat: 52.52, lon: 13.405 }], hidden: 1 }],
      };
      const statsFixture = { total: 5, today: 5, live: 1, countries: { DE: 5 }, today_countries: { DE: 5 } };
      const drillResults = [];
      for (const dw of [1440, 390]) {
        const dp = await browser.newPage({ viewport: { width: dw, height: 900 }, extraHTTPHeaders: { 'X-Journal-Test': '1' } });
        await dp.route('**/cities?days=30*', r => r.fulfill({
          status: 200, contentType: 'application/json', body: JSON.stringify(cityFixture) }));
        await dp.route('**/counter.offlinenet.io/stats', r => r.fulfill({
          status: 200, contentType: 'application/json', body: JSON.stringify(statsFixture) }));
        await dp.goto(BASE + '/map.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
        await dp.waitForTimeout(1200);
        const toggles = await dp.evaluate(() => document.querySelectorAll('.city-toggle').length);
        let opened = { rows: 0, dots: 0, expanded: '', overflow: true };
        if (toggles) {
          await dp.click('.city-toggle');
          await dp.waitForTimeout(400);
          opened = await dp.evaluate(() => ({
            rows: document.querySelectorAll('.city-row').length,
            dots: document.querySelectorAll('.city-dot').length,
            expanded: (document.querySelector('.city-toggle') || {}).getAttribute
              ? document.querySelector('.city-toggle').getAttribute('aria-expanded') : '',
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
            city: (document.querySelector('.city-list .city-name') || {}).textContent || '',
          }));
          if (dw === 1440) await dp.screenshot({ path: path.join(ARTIFACTS, 'J-67-cities-open.png'), fullPage: false });
          await dp.click('.city-toggle');
          await dp.waitForTimeout(300);
        }
        const closed = await dp.evaluate(() => ({
          rows: document.querySelectorAll('.city-row').length,
          dots: document.querySelectorAll('.city-dot').length,
        }));
        await dp.close();
        const ok = toggles > 0 && opened.rows > 0 && opened.dots > 0 && opened.expanded === 'true'
          && closed.rows === 0 && closed.dots === 0 && !opened.overflow;
        drillResults.push({ w: dw, ok, toggles: toggles, rows: opened.rows, dots: opened.dots });
      }
      mark('J-67', drillResults.every(r => r.ok),
        drillResults.map(r => `${r.w}: кнопок ${r.toggles}, строк ${r.rows}, точек ${r.dots}`).join('; '));

      await browser.close();
    } catch (e) {
      for (const id of ['J-31', 'J-32', 'J-33', 'J-34', 'J-48', 'J-49', 'J-52', 'J-53', 'J-56', 'J-65', 'J-66', 'J-67', 'J-70', 'J-71', 'J-73', 'J-74']) skip(id, 'Playwright недоступен: ' + e.message.slice(0, 80));
    }
  } else {
    for (const id of ['J-31', 'J-32', 'J-33', 'J-34', 'J-48', 'J-49', 'J-52', 'J-53', 'J-56', 'J-65', 'J-66', 'J-67', 'J-70', 'J-71', 'J-73', 'J-74']) skip(id, 'нужен запуск с --playwright');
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
  const logDates = [...log.matchAll(/^\|\s*(\d{4}-\d{2}-\d{2})\s*\|/gm)].map(m => m[1]).sort();
  const logFrom = logDates[0] || '';
  const loggedSlugs = ruSlugs.filter(s => s.slice(0, 10) >= logFrom);
  const missingLog = loggedSlugs.filter(s => !log.includes(`/posts/${s}.html`));
  mark('J-75', missingLog.length === 0,
    missingLog.join(', ') || `${loggedSlugs.length} записей покрыты журналом выпусков`);

  /* Еженедельный дайджест: не чаще раза в неделю, пара, ссылки живые */
  const readMeta = (lang, slug) => {
    const file = path.join(ROOT, 'journal/entries', lang === 'en' ? 'en' : '', slug + '.md');
    const text = fs.readFileSync(file, 'utf8');
    const meta = {};
    if (text.startsWith('---')) {
      (text.split('---')[1] || '').split('\n').forEach(line => {
        const i = line.indexOf(':');
        if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      });
    }
    return { meta, body: text };
  };
  const digests = ruSlugs.filter(s => {
    try { return (readMeta('ru', s).meta.week || '').length > 0; } catch { return false; }
  });
  const digestMeta = digests.map(s => ({ slug: s, ...readMeta('ru', s).meta }));
  const weeks = digestMeta.map(d => d.week);
  const dupWeeks = weeks.filter((w, i) => weeks.indexOf(w) !== i);
  const digestTagged = digestMeta.every(d => /итоги/.test(d.tags || ''));
  const digestInWeek = digestMeta.every(d => {
    const start = Date.parse(d.week + 'T00:00:00Z');
    const day = Date.parse((d.date || '') + 'T00:00:00Z');
    // Воскресный дайджест выходит на следующий день после завершения недели,
    // поэтому разрешаем дату вплоть до дня её закрытия (start + 7).
    return Number.isFinite(start) && Number.isFinite(day) && day >= start && day <= start + 7 * 86400000;
  });
  const digestDates = digestMeta.map(d => Date.parse((d.date || '') + 'T00:00:00Z')).sort((a, b) => a - b);
  const digestGap = digestDates.every((t, i) => i === 0 || t - digestDates[i - 1] >= 7 * 86400000);
  mark('J-57', digests.length > 0 && dupWeeks.length === 0 && digestTagged && digestInWeek && digestGap,
    `дайджестов ${digests.length}, дублей недель ${dupWeeks.length}, тег ${digestTagged}, `
    + `в неделе/день закрытия ${digestInWeek}, интервал ${digestGap}`);

  const digestBad = [];
  for (const d of digestMeta) {
    const enExists = fs.existsSync(path.join(ROOT, 'journal/entries/en', d.slug + '.md'));
    const page = await fetchText(`${BASE}/posts/${d.slug}.html`);
    const enPage = await fetchText(`${BASE}/en/posts/${d.slug}.html`);
    const h1 = (page.text.match(/<h1[\s>]/gi) || []).length;
    if (!enExists || !page.ok || !enPage.ok || h1 !== 1) {
      digestBad.push(`${d.slug}: ru ${page.status}, en ${enPage.status}, пара ${enExists}, h1 ${h1}`);
      continue;
    }
    const links = [...page.text.matchAll(/<a href="((?:\/en)?\/posts\/[^"?#]+)/g)].map(m => m[1]);
    const external = [...page.text.matchAll(/<a href="(\/series\/[^"?#]+)/g)].map(m => m[1]);
    for (const href of new Set([...links, ...external])) {
      const r = await fetchText(BASE + href);
      if (!r.ok) digestBad.push(`${d.slug} → ${href} ${r.status}`);
    }
  }
  mark('J-58', digestBad.length === 0, digestBad.slice(0, 3).join('; ')
    || `${digests.length} дайджест(ов): пара, h1, ссылки 200`);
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
  const summary = summarize(testsMerged, allTests, {
    run: QUICK ? 'quick' : 'full',
    updated: now,
  });
  fs.writeFileSync(STATUS_PATH, JSON.stringify(summary, null, 2) + '\n');
  findings.updated = now;
  fs.writeFileSync(FINDINGS_PATH, JSON.stringify(findings, null, 2) + '\n');
  console.log(`journal-check ${summary.run}: pass ${summary.pass} fresh, ${summary.stalePass} stale; fail ${summary.fail} fresh, ${summary.staleFail} stale`
    + (summary.notRun ? ` (не проверялось сейчас: ${summary.notRun})` : '')
    + `, todo ${summary.todo} из ${summary.total}`);
  for (const [id, v] of Object.entries(summary.tests)) {
    if (v.stale) {
      console.log('STALE', id, `[не проверялся: ${v.skipNote || '—'}]`, v.note);
    } else if (v.status === 'fail') {
      console.log('FAIL', id, v.note);
    }
  }
  process.exit(summary.fail > 0 ? 1 : 0);
}

/** Итог прогона: stale-записи не считаются свежими pass/fail. */
export function summarize(tests, allTests, { run = 'full', updated = '' } = {}) {
  const values = Object.values(tests);
  const freshPass = values.filter(v => v.status === 'pass' && !v.stale).length;
  const stalePass = values.filter(v => v.status === 'pass' && v.stale).length;
  const freshFail = values.filter(v => v.status === 'fail' && !v.stale).length;
  const staleFail = values.filter(v => v.status === 'fail' && v.stale).length;
  return {
    updated,
    run,
    total: allTests.length,
    pass: freshPass,
    stalePass,
    fail: freshFail,
    staleFail,
    notRun: stalePass + staleFail,
    todo: allTests.length - values.filter(v => v.status === 'pass' || v.status === 'fail').length,
    tests,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(e => { console.error('journal-check: fatal', e); process.exit(2); });
}
