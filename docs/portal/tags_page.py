#!/usr/bin/env python3
"""Страница «Теги» портала core.offlinenet.io.

Источник данных — `GET /tags/export` в мосте tgbridge: read-only JSON без токена
в браузере. Страница ходит на свой origin (`/tags/export`), а nginx портала
проксирует запрос внутрь `proxy_net` — токен живёт только на сервере.

Почему тут JS: данные должны обновляться раз в минуту, а страницы портала
собираются статически. Исключение сделано только для этой страницы и записано
в `docs/portal/README.md`; `test_portal.py` держит его явным (список JS_PAGES).

Ссылки: сессия — `?session=`, тема — `t.me/c/…`, сообщение — `t.me/c/…/<id>`;
адреса приходят в JSON от бота, страница их не изобретает.
"""

SHELL_TITLE = 'Теги'
SHELL_SUBTITLE = 'теги агента · темы, сообщения и аудит · обновление раз в минуту'

# Порог обновления — требование задания: изменение тега видно не позже минуты.
REFRESH_MS = 60000

LEAD = ('<p class=lead>Теги агента в одном месте: облако с counts, страницы тегов, '
        'последние сообщения с хэштегами и аудит «кто поставил». Магазин один — '
        'мост <code>tgbridge</code>; страница только читает. Поставить или снять тег — '
        'в Telegram (<code>/tag</code>, <code>/untag</code>) или в окне тегов DSH.</p>')

STYLE = """
<style>
  .tags-page { --tw-line: var(--line); --tw-soft: #f4f2ec; --tw-chip: #fff; --tw-ink: var(--ink);
    color-scheme: light dark; }
  .tags-page .tw-bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center;
    border:1px solid var(--tw-line); background:#fff; padding:10px 12px; margin:0 0 14px; }
  .tags-page .tw-bar label { font:10.5px/1.4 ui-monospace,Consolas,monospace; color:var(--muted);
    text-transform:uppercase; letter-spacing:.8px; }
  .tags-page .tw-bar input[type=search] { flex:1 1 220px; min-width:160px; font:13px/1.4 Georgia,serif;
    padding:5px 8px; border:1px solid var(--tw-line); background:#fff; color:var(--tw-ink); }
  .tags-page .tw-bar select { font:12px/1.4 ui-monospace,Consolas,monospace; padding:5px 6px;
    border:1px solid var(--tw-line); background:#fff; color:var(--tw-ink); }
  .tags-page .tw-bar button { font:11.5px/1.4 ui-monospace,Consolas,monospace; padding:5px 10px;
    border:1px solid var(--accent); background:var(--accent); color:#fff; cursor:pointer; }
  .tags-page .tw-bar button:hover { filter:brightness(1.12); }
  .tags-page .tw-bar button:focus-visible, .tags-page .tw-bar input:focus-visible,
  .tags-page .tw-bar select:focus-visible, .tags-page .chip:focus-visible,
  .tags-page a:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
  .tags-page .tw-stamp { font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); margin-left:auto; }
  .tags-page .tw-grid { display:grid; grid-template-columns:260px minmax(0,1fr); gap:20px; align-items:start; }
  .tags-page .tw-cloud { border:1px solid var(--tw-line); background:#fff; padding:10px 12px;
    position:sticky; top:12px; }
  .tags-page .tw-cloud h2 { margin:0 0 8px; }
  .tags-page .chip { display:inline-flex; gap:5px; align-items:baseline; font:11px/1.6 ui-monospace,Consolas,monospace;
    border:1px solid var(--tw-line); background:var(--tw-chip); color:var(--tw-ink); padding:1px 7px;
    margin:0 4px 4px 0; cursor:pointer; touch-action:manipulation; }
  .tags-page .chip .n { color:var(--muted); }
  .tags-page .chip[aria-pressed=true] { background:var(--accent); border-color:var(--accent); color:#fff; }
  .tags-page .chip[aria-pressed=true] .n { color:#dbe4ef; }
  .tags-page .chip.auto { border-style:dashed; }
  .tags-page .tw-tagline { font:12px/1.5 ui-monospace,Consolas,monospace; color:var(--muted);
    border-bottom:1px solid var(--tw-line); padding:0 0 8px; margin:0 0 12px; }
  .tags-page .tw-group { margin:16px 0 4px; font:10.5px/1.4 ui-monospace,Consolas,monospace;
    text-transform:uppercase; letter-spacing:1px; color:var(--muted); }
  .tags-page .tw-row { border-top:1px solid var(--tw-line); padding:8px 0; display:grid;
    grid-template-columns:minmax(0,1fr) auto; gap:8px; align-items:baseline; }
  .tags-page .tw-row .t { font-size:14px; }
  .tags-page .tw-row .m { color:var(--muted); font:11px/1.4 ui-monospace,Consolas,monospace; }
  .tags-page .tw-row .chips { grid-column:1 / -1; margin-top:2px; }
  .tags-page .tw-row .chip { cursor:default; font-size:10.5px; padding:0 5px; }
  .tags-page .tw-msg { border-top:1px solid var(--tw-line); padding:7px 0; }
  .tags-page .tw-msg .when { font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); margin-right:6px; }
  .tags-page .tw-msg .snip { font-size:13.5px; }
  .tags-page .tw-msg .where { font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); }
  .tags-page .empty { border:1px dashed var(--tw-line); padding:14px; color:var(--muted);
    font:12px/1.5 ui-monospace,Consolas,monospace; }
  .tags-page .tw-noscript { border:1px solid #a33; background:#fff4f4; color:#7a1f1f;
    padding:10px 12px; font:12px/1.5 ui-monospace,Consolas,monospace; }
  @media (max-width:860px) {
    .tags-page .tw-grid { grid-template-columns:1fr; }
    .tags-page .tw-cloud { position:static; }
  }
  @media (max-width:720px) {
    .tags-page .tw-bar { gap:6px; padding:8px 10px; }
    .tags-page .tw-bar input[type=search] { flex-basis:100%; }
    /* На телефоне цель нажатия — не меньше 44 px: чип был 20 px. */
    .tags-page .chip { padding:8px 11px; font-size:12.5px; margin:0 6px 6px 0; }
    .tags-page .tw-row .t, .tags-page .tw-msg .snip { overflow-wrap:anywhere; }
    .tags-page .tw-stamp { margin-left:0; flex-basis:100%; }
    .tags-page .tw-row { grid-template-columns:1fr; }
  }
  /* Тёмная тема — весь экран, включая каркас портала: класс ставит JS (по ОС
     или кнопкой). Так тема проверяется одним кликом, без DevTools. */
  html.tags-dark { color-scheme:dark; }
  html.tags-dark body { background:#14181d; color:#e6e3da; }
  html.tags-dark header, html.tags-dark footer { border-color:#3a3f47; }
  html.tags-dark .sub, html.tags-dark footer, html.tags-dark .lead,
  html.tags-dark .meta, html.tags-dark .navtitle, html.tags-dark .sidenav summary { color:#9aa3ad; }
  html.tags-dark a { color:#8fb0d4; }
  html.tags-dark .sidenav { border-color:#3a3f47; }
  html.tags-dark .sidenav li.active a { color:#e6e3da; }
  html.tags-dark td, html.tags-dark th, html.tags-dark .tw-bar,
  html.tags-dark .tw-cloud, html.tags-dark .tw-row, html.tags-dark .tw-msg { border-color:#3a3f47; }
  html.tags-dark code { background:#242a31; color:#e6e3da; }
  html.tags-dark .tags-page { --tw-line:#3a3f47; --tw-soft:#22262c; --tw-chip:#242a31; --tw-ink:#e6e3da; }
  html.tags-dark .tags-page .tw-bar, html.tags-dark .tags-page .tw-cloud,
  html.tags-dark .tags-page .tw-bar input[type=search],
  html.tags-dark .tags-page .tw-bar select, html.tags-dark .tags-page .chip { background:#1b1f25; color:#e6e3da; }
  html.tags-dark .tags-page .tw-bar button { background:#8fb0d4; border-color:#8fb0d4; color:#14171b; }
  html.tags-dark .tags-page .tw-noscript { background:#2a1a1a; color:#f0c0c0; border-color:#a33; }
  html.tags-dark .tags-page .chip[aria-pressed=true] { background:#8fb0d4; border-color:#8fb0d4; color:#14171b; }
  html.tags-dark .tags-page .tw-soft { background:#1b1f25; }
</style>
"""

SCRIPT = """
<script>
(function () {
  'use strict';
  var REFRESH_MS = %(refresh)d;
  var root = document.getElementById('tags');
  if (!root) return;
  var q = document.getElementById('tw-q');
  var areaSel = document.getElementById('tw-area');
  var statusSel = document.getElementById('tw-status');
  var typeSel = document.getElementById('tw-type');
  var stamp = document.getElementById('tw-stamp');
  var cloud = document.getElementById('tw-cloud');
  var main = document.getElementById('tw-main');
  var refreshBtn = document.getElementById('tw-refresh');
  var themeBtn = document.getElementById('tw-theme');
  var data = null;
  var selected = '';
  var loadedAt = 0;
  var failed = false;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function plural(n, one, few, many) {
    var a = Math.abs(n) %% 100, b = a %% 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    if (b >= 2 && b <= 4) return few;
    return many;
  }

  function stampText() {
    if (!loadedAt) return 'загрузка…';
    var sec = Math.max(0, Math.round((Date.now() - loadedAt) / 1000));
    if (failed) return 'нет связи · данные от ' + new Date(loadedAt).toLocaleTimeString('ru-RU');
    return 'обновлено ' + (sec < 5 ? 'только что' : sec + ' с назад') + ' · раз в минуту';
  }

  function tickStamp() { stamp.textContent = stampText(); }

  function chip(tag, count, auto, pressed) {
    var b = el('button', 'chip' + (auto ? ' auto' : ''));
    b.type = 'button';
    b.appendChild(el('span', '', '#' + tag));
    if (count !== undefined && count !== null) b.appendChild(el('span', 'n', String(count)));
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    b.addEventListener('click', function () { select(pressed ? '' : tag, true); });
    return b;
  }

  function topicHasTag(topic, tag) {
    if (!tag) return true;
    return (topic.tags || []).indexOf(tag) >= 0 || (topic.auto || []).indexOf(tag) >= 0;
  }

  function messagesOf(tag) {
    if (!data) return [];
    return (data.messages || []).filter(function (m) { return !tag || m.tag === tag; });
  }

  function topicsView() {
    if (!data) return [];
    var needle = (q.value || '').trim().toLowerCase();
    var area = areaSel.value;
    var status = statusSel.value;
    return (data.topics || []).filter(function (t) {
      if (!topicHasTag(t, selected)) return false;
      if (area && t.area !== area) return false;
      if (status && t.status !== status) return false;
      if (needle) {
        var hay = [t.title, t.area, (t.tags || []).join(' '), (t.auto || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(needle) < 0) return false;
      }
      return true;
    });
  }

  function row(topic) {
    var wrap = el('div', 'tw-row');
    var title = el('div', 't');
    var href = topic.sessionUrl || topic.topicUrl || '';
    if (href) {
      var a = el('a', '', topic.title || ('Тема ' + topic.threadId));
      a.href = href;
      a.rel = 'noopener';
      title.appendChild(a);
    } else {
      title.textContent = topic.title || ('Тема ' + topic.threadId);
    }
    var meta = el('div', 'm', (topic.threadId ? '#' + topic.threadId : 'General')
      + (topic.area ? ' · ' + topic.area : '') + ' · ' + (topic.status === 'active' ? 'актив' : 'архив'));
    var chips = el('div', 'chips');
    (topic.tags || []).forEach(function (tag) { chips.appendChild(chip(tag)); });
    (topic.auto || []).forEach(function (tag) { chips.appendChild(chip(tag, null, true)); });
    wrap.appendChild(title);
    wrap.appendChild(meta);
    wrap.appendChild(chips);
    return wrap;
  }

  function renderMessages(list) {
    if (!list.length) {
      main.appendChild(el('div', 'empty', 'Сообщений с этим тегом в индексе пока нет: бот индексирует только явные хэштеги в том, что видел сам.'));
      return;
    }
    main.appendChild(el('div', 'tw-group', 'Сообщения (сниппеты индекса)'));
    list.forEach(function (m) {
      var box = el('div', 'tw-msg');
      var when = el('span', 'when', new Date(m.ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }));
      var snip = el('span', 'snip');
      if (m.url) {
        var a = el('a', '', m.snippet);
        a.href = m.url;
        a.rel = 'noopener';
        snip.appendChild(a);
      } else {
        snip.textContent = m.snippet;
      }
      var where = el('span', 'where', ' · #' + m.tag + (m.topicTitle ? ' · ' + m.topicTitle : ''));
      box.appendChild(when);
      box.appendChild(snip);
      box.appendChild(where);
      main.appendChild(box);
    });
  }

  function renderEvents(tag) {
    if (!data) return;
    var list = (data.events || []).filter(function (e) { return !tag || e.tag === tag; }).slice(0, 15);
    if (!list.length) return;
    main.appendChild(el('div', 'tw-group', 'Аудит: кто и когда'));
    list.forEach(function (e) {
      var line = el('div', 'tw-msg');
      var when = el('span', 'when', new Date(e.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }));
      var what = (e.action || '') + (e.tag ? ' #' + e.tag : '') + (e.source ? ' · ' + e.source : '');
      var by = e.by ? ' · ' + e.by : '';
      line.appendChild(when);
      line.appendChild(el('span', 'snip', what + by));
      main.appendChild(line);
    });
  }

  function render() {
    if (!data) return;
    var tagText = selected ? '#' + selected : 'все теги';
    var type = typeSel.value;
    var list = type === 'messages' ? [] : topicsView();
    var msgs = type === 'topics' ? [] : messagesOf(selected);
    main.textContent = '';
    var line = el('div', 'tw-tagline');
    line.textContent = '🏷 ' + tagText + ' · ' + list.length + ' ' + plural(list.length, 'тема', 'темы', 'тем')
      + ' · ' + msgs.length + ' ' + plural(msgs.length, 'сообщение', 'сообщения', 'сообщений')
      + (data.totals ? ' · всего в магазине: ' + data.totals.manual + ' ' + plural(data.totals.manual, 'ручная метка', 'ручных метки', 'ручных меток') + ', ' + data.totals.messages + ' ' + plural(data.totals.messages, 'сообщение', 'сообщения', 'сообщений') : '');
    main.appendChild(line);

    if (!list.length && type !== 'messages') {
      main.appendChild(el('div', 'empty', selected
        ? 'С этим тегом пока нет тем. Тег мог быть снят или тема переименована — обновите страницу.'
        : 'Тем с тегами пока нет. Поставьте тег в теме: /tag <тег> в Telegram.'));
    } else {
      ['active', 'archive'].forEach(function (bucket) {
        var part = list.filter(function (t) { return t.status === bucket; });
        if (!part.length) return;
        main.appendChild(el('div', 'tw-group', bucket === 'active' ? 'Активные' : 'Архив'));
        part.slice(0, 60).forEach(function (t) { main.appendChild(row(t)); });
        if (part.length > 60) main.appendChild(el('div', 'empty', 'и ещё ' + (part.length - 60) + ' — сузьте фильтр'));
      });
    }
    renderMessages(msgs.slice(0, 40));
    if (msgs.length > 40) main.appendChild(el('div', 'empty', 'и ещё ' + (msgs.length - 40) + ' сообщений — сузьте фильтр'));
    renderEvents(selected);
  }

  function renderCloud() {
    cloud.textContent = '';
    cloud.appendChild(el('h2', '', 'облако тегов'));
    if (!data || !data.tags.length) {
      cloud.appendChild(el('div', 'empty', 'Ручных тегов пока нет.'));
    } else {
      data.tags.slice(0, 80).forEach(function (t) {
        cloud.appendChild(chip(t.tag, t.count, false, t.tag === selected));
      });
    }
    var auto = data && data.auto ? data.auto : null;
    if (auto) {
      cloud.appendChild(el('h2', '', 'авто-теги'));
      var chips = el('div', '');
      ['актив', 'архив'].forEach(function (tag) {
        var n = auto.status ? auto.status[tag] : 0;
        if (n) chips.appendChild(chip(tag, n, true, tag === selected));
      });
      Object.keys(auto.areas || {}).forEach(function (tag) {
        chips.appendChild(chip(tag, auto.areas[tag], true, tag === selected));
      });
      cloud.appendChild(chips);
    }
    if (selected) {
      var reset = el('button', 'chip', '× сбросить');
      reset.type = 'button';
      reset.setAttribute('aria-pressed', 'false');
      reset.addEventListener('click', function () { select('', true); });
      cloud.appendChild(reset);
    }
  }

  function fillSelects() {
    if (!data) return;
    var areas = {};
    (data.topics || []).forEach(function (t) { if (t.area) areas[t.area] = true; });
    Object.keys(data.auto && data.auto.areas ? data.auto.areas : {}).forEach(function (a) { areas[a] = true; });
    var keep = areaSel.value;
    while (areaSel.options.length > 1) areaSel.remove(1);
    Object.keys(areas).sort().forEach(function (a) {
      var o = document.createElement('option');
      o.value = a;
      o.textContent = a;
      areaSel.appendChild(o);
    });
    areaSel.value = keep && areas[keep] ? keep : '';
  }

  function select(tag, updateHash) {
    selected = String(tag || '').toLowerCase().replace(/^#+/, '');
    if (tag && !selected) selected = '';
    if (updateHash && window.history && history.replaceState) {
      history.replaceState(null, '', selected ? '#tag=' + encodeURIComponent(selected) : location.pathname);
    }
    renderCloud();
    render();
  }

  function fromHash() {
    var m = /(?:^#|&)tag=([^&]+)/.exec(location.hash || '');
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return ''; }
  }

  function load() {
    return fetch('/tags/export', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (body) {
        if (!body || body.ok !== true) throw new Error('bad body');
        data = body;
        loadedAt = Date.now();
        failed = false;
        fillSelects();
        renderCloud();
        render();
        tickStamp();
      })
      .catch(function () {
        failed = true;
        // Данные не стираем: показываем то, что уже было, и честный штамп.
        if (!data) {
          main.textContent = '';
          main.appendChild(el('div', 'empty', 'Данные обновляются: мост tgbridge не ответил. Страница не падает и повторит запрос через минуту.'));
        }
        tickStamp();
      });
  }

  // Тема: сохранённый выбор → иначе системная. Класс на <html> красит весь экран.
  function applyTheme(mode) {
    var dark = mode === 'dark';
    document.documentElement.classList.toggle('tags-dark', dark);
    themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    themeBtn.textContent = dark ? 'светлее' : 'темнее';
  }
  var saved = null;
  try { saved = localStorage.getItem('tags-theme'); } catch (e) { saved = null; }
  var systemDark = false;
  try { systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { systemDark = false; }
  applyTheme(saved || (systemDark ? 'dark' : 'light'));
  themeBtn.addEventListener('click', function () {
    var dark = document.documentElement.classList.contains('tags-dark');
    try { localStorage.setItem('tags-theme', dark ? 'light' : 'dark'); } catch (e) { /* без памяти */ }
    applyTheme(dark ? 'light' : 'dark');
  });

  q.addEventListener('input', render);
  areaSel.addEventListener('change', render);
  statusSel.addEventListener('change', render);
  typeSel.addEventListener('change', render);
  refreshBtn.addEventListener('click', function () { load(); });
  window.addEventListener('hashchange', function () { select(fromHash(), false); });

  select(fromHash(), false);
  load();
  setInterval(load, REFRESH_MS);
  setInterval(tickStamp, 5000);
}());
</script>
"""

BODY = """
<div class="tags-page" id="tags">
""" + LEAD + STYLE + """
  <div class="tw-bar">
    <label for="tw-q">поиск</label>
    <input id="tw-q" type="search" placeholder="тег, тема или слово из сообщения" autocomplete="off">
    <label for="tw-area">область</label>
    <select id="tw-area"><option value="">все</option></select>
    <label for="tw-status">статус</label>
    <select id="tw-status"><option value="">все</option><option value="active">активные</option><option value="archive">архив</option></select>
    <label for="tw-type">тип</label>
    <select id="tw-type"><option value="">всё</option><option value="topics">темы</option><option value="messages">сообщения</option></select>
    <button id="tw-refresh" type="button">Обновить</button>
    <button id="tw-theme" type="button" aria-label="Тёмная тема" aria-pressed="false" title="Тёмная тема">темнее</button>
    <span id="tw-stamp" class="tw-stamp" role="status" aria-live="polite">загрузка…</span>
  </div>
  <div class="tw-grid">
    <aside class="tw-cloud" id="tw-cloud" aria-label="облако тегов"></aside>
    <section id="tw-main" aria-label="темы и сообщения"></section>
  </div>
  <noscript>
    <p class="tw-noscript">Странице нужен JavaScript: данные приходят из бота раз в минуту.
    Те же данные видны в Telegram — <code>/tags</code> в теме или в General, <code>/find &lt;текст&gt;</code>.</p>
  </noscript>
</div>
""" + (SCRIPT % {'refresh': REFRESH_MS})


def page(shell):
    return shell(SHELL_TITLE, SHELL_SUBTITLE, BODY, 'tags.html')
