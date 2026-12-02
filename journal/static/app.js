(function () {
  'use strict';
  const J = window.JOURNAL || {};
  const lang = J.lang || 'ru';
  const labels = J.labels || {};
  const posts = Array.isArray(J.posts) ? J.posts : [];
  const bySlug = Object.fromEntries(posts.map(p => [p.slug, p]));
  const list = document.getElementById('post-list');
  const isIndex = !!list;

  /* ---------- theme: авто -> светлая -> тёмная ---------- */
  const THEME_KEY = 'stratum-theme';
  const THEME_ORDER = ['auto', 'light', 'dark'];
  function storedTheme() {
    try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { return 'auto'; }
  }
  function applyTheme(mode) {
    const root = document.documentElement;
    if (mode === 'auto') delete root.dataset.theme;
    else root.dataset.theme = mode;
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    const word = labels.theme || 'theme';
    btn.textContent = mode === 'dark' ? '☾' : (mode === 'light' ? '☀' : '◐');
    btn.title = word + ': ' + mode;
    btn.setAttribute('aria-label', word + ': ' + mode);
    btn.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
  }
  function initTheme() {
    applyTheme(storedTheme());
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const idx = THEME_ORDER.indexOf(storedTheme());
      const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* приватный режим */ }
      applyTheme(next);
    });
  }
  initTheme();

  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmt = s => { const d = parse(s); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
  const monthKey = (y, m) => y + '-' + pad(m + 1);

  const qs = new URLSearchParams(location.search);
  const state = {
    view: null,
    from: qs.get('from') || null,
    to: qs.get('to') || null,
    month: qs.get('month') || null,
    tag: qs.get('tag') || null,
    q: qs.get('q') || '',
  };
  if (state.from) state.view = parse(state.from);
  else if (state.month) state.view = parse(state.month + '-01');
  if (!state.view) state.view = new Date();
  state.view = new Date(state.view.getFullYear(), state.view.getMonth(), 1);

  function params() {
    const p = new URLSearchParams();
    if (state.from) p.set('from', state.from);
    if (state.to) p.set('to', state.to);
    if (state.month) p.set('month', state.month);
    if (state.tag) p.set('tag', state.tag);
    if (state.q.trim()) p.set('q', state.q.trim());
    return p;
  }

  function navigate() {
    const p = params().toString();
    const sep = J.index.includes('?') ? '&' : '?';
    location.href = J.index + (p ? sep + p : '');
  }

  function matches(post) {
    if (state.month && !post.date.startsWith(state.month)) return false;
    if (state.from) {
      const to = state.to || state.from;
      if (post.date < state.from || post.date > to) return false;
    }
    if (state.tag && !(post.tags || []).includes(state.tag)) return false;
    const q = state.q.trim().toLowerCase();
    if (q) {
      const hay = [post.title, post.summary, (post.tags || []).join(' '), post.date]
        .join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function label() {
    if (state.q.trim()) return labels.search + ': «' + state.q.trim() + '»';
    if (state.tag) return '#' + state.tag;
    if (state.from) {
      const to = state.to && state.to !== state.from ? state.to : null;
      return to ? fmt(state.from) + ' — ' + fmt(to) : fmt(state.from);
    }
    if (state.month) {
      const [y, m] = state.month.split('-').map(Number);
      return J.months[m - 1] + ' ' + y;
    }
    return labels.all;
  }

  function apply(go) {
    if (!isIndex) { if (go) navigate(); return; }
    let shown = 0;
    list.querySelectorAll('li[data-slug]').forEach(li => {
      const post = bySlug[li.dataset.slug];
      const ok = post ? matches(post) : true;
      li.hidden = !ok;
      if (ok) shown++;
    });
    const empty = document.getElementById('empty');
    if (empty) empty.hidden = shown > 0;
    const lab = document.getElementById('filter-label');
    if (lab) lab.textContent = label();
    const reset = document.getElementById('cal-reset');
    if (reset) reset.hidden = !(state.from || state.tag || state.q.trim() || state.month);
    if (isIndex) {
      const p = params().toString();
      history.replaceState(null, '', location.pathname + (p ? '?' + p : ''));
    }
    markTags();
  }

  function markTags() {
    document.querySelectorAll('[data-tag]').forEach(a => {
      a.classList.toggle('active', a.dataset.tag === state.tag);
    });
  }

  /* ---------- calendar ---------- */
  function renderCalendar() {
    const cal = document.getElementById('calendar');
    if (!cal) return;
    const y = state.view.getFullYear();
    const m = state.view.getMonth();
    const first = new Date(y, m, 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7));
    const today = iso(new Date());

    let h = '<div class="cal-head">' +
      '<button type="button" data-act="prev-year" title="' + (labels.prevYear || '') + '">‹‹</button>' +
      '<button type="button" data-act="prev" title="' + (labels.prevMonth || '') + '">‹</button>' +
      '<button type="button" class="cal-title" data-act="month" title="' + (labels.wholeMonth || '') + '">' +
      J.months[m] + ' ' + y + '</button>' +
      '<button type="button" data-act="next" title="' + (labels.nextMonth || '') + '">›</button>' +
      '<button type="button" data-act="next-year" title="' + (labels.nextYear || '') + '">››</button>' +
      '</div><div class="cal-grid">';
    J.weekdays.forEach(d => { h += '<span class="cal-dow">' + d + '</span>'; });

    const from = state.from, to = state.to || state.from;
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const s = iso(d);
      const inMonth = d.getMonth() === m;
      const has = posts.some(p => p.date === s);
      const cls = ['cal-day'];
      if (!inMonth) cls.push('out');
      if (s === today) cls.push('today');
      if (has) cls.push('has');
      if (from && s === from) cls.push('sel');
      if (to && s === to) cls.push('sel');
      if (from && to && s > from && s < to) cls.push('in');
      h += '<button type="button" class="' + cls.join(' ') + '" data-date="' + s + '">' + d.getDate() + '</button>';
    }
    h += '</div><div class="cal-foot"><span id="filter-label" class="filter-label">' +
      label() + '</span><button type="button" class="reset" id="cal-reset" data-act="reset"' +
      ((state.from || state.tag || state.q.trim() || state.month) ? '' : ' hidden') + '>' +
      (labels.reset || '') + '</button></div>';
    cal.innerHTML = h;

    cal.onclick = ev => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.date) return pickDay(b.dataset.date);
      const act = b.dataset.act;
      if (act === 'prev') state.view = new Date(y, m - 1, 1);
      else if (act === 'next') state.view = new Date(y, m + 1, 1);
      else if (act === 'prev-year') state.view = new Date(y - 1, m, 1);
      else if (act === 'next-year') state.view = new Date(y + 1, m, 1);
      else if (act === 'month') { state.month = monthKey(y, m); state.from = state.to = null; apply(true); renderCalendar(); return; }
      else if (act === 'reset') {
        state.from = state.to = state.month = state.tag = null;
        state.q = '';
        const inp = document.getElementById('search');
        if (inp) inp.value = '';
        state.view = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        apply(true);
        renderCalendar();
        return;
      }
      renderCalendar();
    };
  }

  function scrollTop() {
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (e) { window.scrollTo(0, 0); }
  }

  function pickDay(s) {
    state.month = null;
    if (!state.from || (state.from && state.to)) {
      state.from = s; state.to = null;
    } else if (s === state.from) {
      state.from = null; state.to = null;
    } else {
      state.to = s;
      if (state.to < state.from) { const t = state.from; state.from = state.to; state.to = t; }
    }
    renderCalendar();
    apply(true);
    scrollTop();
  }

  /* ---------- tags and search ---------- */
  document.querySelectorAll('[data-tag]').forEach(a => {
    a.addEventListener('click', ev => {
      if (!isIndex) return; // обычная ссылка уведёт на индекс
      ev.preventDefault();
      const tag = a.dataset.tag;
      state.tag = state.tag === tag ? null : tag;
      state.from = state.to = state.month = null;
      apply(false);
      renderCalendar();
      scrollTop();
    });
  });

  document.querySelectorAll('.quick a').forEach(a => {
    a.addEventListener('click', ev => {
      const href = a.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.includes('#')) return;
      try {
        const u = new URL(href, location.href);
        if (u.pathname === location.pathname && !u.hash) {
          ev.preventDefault();
          scrollTop();
        }
      } catch (e) { /* обычная ссылка */ }
    });
  });

  const search = document.getElementById('search');
  if (search) {
    search.value = state.q;
    search.addEventListener('input', () => {
      state.q = search.value;
      apply(false);
    });
    const form = search.closest('form');
    if (form) form.addEventListener('submit', ev => {
      ev.preventDefault();
      state.q = search.value;
      apply(false);
    });
  }

  /* ---------- share ---------- */
  document.querySelectorAll('.share').forEach(btn => {
    btn.addEventListener('click', async () => {
      const url = btn.dataset.url;
      const title = btn.dataset.title || document.title;
      try {
        if (navigator.share) {
          await navigator.share({ title: title, url: url });
        } else {
          await navigator.clipboard.writeText(url);
          btn.textContent = btn.dataset.copied || 'OK';
          btn.classList.add('done');
        }
      } catch (e) { /* отмена или нет доступа — молча */ }
    });
  });

  /* ---------- visits ---------- */
  const COUNTER = J.counter || 'https://counter.offlinenet.io';
  const COUNTRIES = J.countries || '/countries.json';

  function dotSize(n) { return 5 + Math.min(12, Math.log2(n + 1) * 3); }

  function renderSmall(stats, countries) {
    const box = document.getElementById('map-dots');
    if (!box) return;
    box.innerHTML = '';
    Object.entries(stats.countries || {}).forEach(([code, n]) => {
      const c = countries[code];
      const cn = lang === 'ru' ? (c?.name_ru || c?.name) : c?.name;
      if (!c || code === 'ZZ' || !n) return;
      const el = document.createElement('span');
      el.className = 'dot';
      el.style.left = c.x + '%';
      el.style.top = c.y + '%';
      const size = dotSize(n);
      el.style.width = size + 'px';
      el.style.height = size + 'px';
      el.style.margin = (-size / 2) + 'px 0 0 ' + (-size / 2) + 'px';
      el.title = cn + ': ' + n;
      box.appendChild(el);
    });
  }

  function renderBig(stats, countries) {
    const svg = document.getElementById('world');
    if (!svg) return;
    const g = document.getElementById('map-points');
    if (!g) return;
    g.textContent = '';
    svg.querySelectorAll('path[data-iso]').forEach(p => {
      p.classList.toggle('visited', !!((stats.countries || {})[p.dataset.iso]));
    });
    const rows = [];
    Object.entries(stats.countries || {}).forEach(([code, n]) => {
      const c = countries[code];
      const cn = lang === 'ru' ? (c?.name_ru || c?.name) : c?.name;
      if (code === 'ZZ') { rows.push({ name: labels.unknown || 'Unknown', n: n, code: code }); return; }
      if (!c || !n) return;
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', (c.x * 10).toFixed(1));
      circle.setAttribute('cy', (c.y * 5).toFixed(1));
      circle.setAttribute('r', String(Math.min(14, dotSize(n) / 1.4)));
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = cn + ': ' + n;
      circle.appendChild(title);
      g.appendChild(circle);
      rows.push({ name: cn, n: n, code: code });
    });
    rows.sort((a, b) => b.n - a.n);
    const body = document.querySelector('.country-table tbody');
    if (body) {
      body.innerHTML = rows.map(r =>
        '<tr data-country="' + r.code + '"><td>' + r.name + '</td><td class="n">' + r.n + '</td></tr>').join('');
    }
    const empty = document.getElementById('map-empty');
    if (empty) empty.hidden = rows.length > 0;
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  /* ---------- status (публичный снимок Kuma, сделан на сборке) ---------- */
  function humanAge(sec) {
    const h = Math.floor(sec / 3600);
    if (h < 1) return lang === 'ru' ? 'меньше часа назад' : 'less than an hour ago';
    if (h < 48) return lang === 'ru' ? h + ' ч назад' : h + ' h ago';
    return lang === 'ru' ? Math.floor(h / 24) + ' дн. назад' : Math.floor(h / 24) + ' d ago';
  }

  function setStatusUnknown() {
    const no = labels.noData || '—';
    setText('status-services', no);
    setText('status-backup-copy', no);
    setText('status-note', no);
  }

  function applyStatus(d) {
    if (!d || !d.available || !d.services || !d.services.total) { setStatusUnknown(); return; }
    const s = d.services;
    let text = s.up + '/' + s.total;
    if (s.down > 0) text += ' · ' + s.down + ' ' + (labels.downShort || 'down');
    setText('status-services', text);
    const b = d.backup || {};
    if (b.state === 'down') setText('status-backup-copy', labels.backupFailed || 'failed');
    else if (b.state === 'up' && typeof b.age_sec === 'number') setText('status-backup-copy', humanAge(b.age_sec));
    else setText('status-backup-copy', labels.noData || '—');
    const when = String(d.generated_at || '').slice(11, 16);
    if (when) setText('status-note', (labels.statusAt || 'status at') + ' ' + when);
  }

  async function loadStatus() {
    if (!document.getElementById('status-services')) return;
    try {
      const r = await fetch(J.status, { cache: 'no-store' });
      if (!r.ok) throw new Error('status ' + r.status);
      applyStatus(await r.json());
    } catch (e) { setStatusUnknown(); }
  }

  async function loadMap() {
    let countries = null, stats = null;
    try {
      const r = await fetch(COUNTRIES, { cache: 'force-cache' });
      if (r.ok) countries = await r.json();
    } catch (e) { /* карта останется без точек */ }
    try {
      const r = await fetch(COUNTER + '/stats', { cache: 'no-store' });
      if (r.ok) stats = await r.json();
    } catch (e) { /* счётчик недоступен — показываем прочерки */ }
    if (!stats) {
      const e = document.getElementById('map-empty');
      if (e) e.hidden = false;
      setText('counter-state', labels.noData || '—');
    }
    if (stats) {
      setText('visits-total', stats.total);
      setText('visits-today', stats.today);
      setText('visits-live', stats.live);
      setText('big-total', stats.total);
      setText('big-today', stats.today);
      setText('counter-state', labels.counterOk || 'ok');
    }
    if (stats && countries) {
      renderSmall(stats, countries);
      renderBig(stats, countries);
    }
  }

  function hit() {
    try {
      return fetch(COUNTER + '/hit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          page: location.pathname,
          lang: lang,
          tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
        }),
      }).catch(() => {});
    } catch (e) { /* счётчик не должен ломать страницу */ return Promise.resolve(); }
  }

  async function loadTop() {
    if (!isIndex) return;
    const box = document.getElementById('popular');
    const listEl = document.getElementById('popular-list');
    if (!box || !listEl) return;
    try {
      const r = await fetch(COUNTER + '/top?days=30&limit=5', { cache: 'no-store' });
      if (!r.ok) return;
      const data = await r.json();
      const byUrl = Object.fromEntries(posts.map(p => [p.url, p]));
      const staticPages = lang === 'ru'
        ? { '/': 'Главная', '/start.html': labels.start, '/map.html': labels.map }
        : { '/en/': 'Stratum Journal', '/en/start.html': labels.start, '/en/map.html': labels.map };
      const labelFor = page => (byUrl[page] && byUrl[page].title) || staticPages[page] || '';
      const items = (data.items || []).filter(it => labelFor(it.page)).slice(0, 5);
      if (!items.length) return;
      listEl.innerHTML = items.map(it => {
        const base = byUrl[it.page] ? byUrl[it.page].url : it.page;
        const link = base + (J.asset ? (base.includes('?') ? '&' : '?') + 'v=' + J.asset : '');
        return '<li><a href="' + link + '">' + labelFor(it.page) + '</a> <span class="n">' + it.count + '</span></li>';
      }).join('');
      box.hidden = false;
    } catch (e) { /* популярное не критично */ }
  }

  /* ---------- search page ---------- */
  let searchDocs = null;

  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function tokens(q) {
    return q.trim().toLowerCase().split(/\s+/).filter(t => t.length > 0);
  }

  function highlight(text, toks) {
    if (!toks.length) return escHtml(text);
    const re = new RegExp(toks.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    let out = '', last = 0, m;
    while ((m = re.exec(text)) !== null) {
      out += escHtml(text.slice(last, m.index)) + '<mark>' + escHtml(m[0]) + '</mark>';
      last = m.index + m[0].length;
      if (!m[0].length) re.lastIndex++;
    }
    return out + escHtml(text.slice(last));
  }

  function snippet(text, toks) {
    if (!text) return '';
    const low = text.toLowerCase();
    let at = -1;
    toks.forEach(t => { const i = low.indexOf(t); if (i !== -1 && (at === -1 || i < at)) at = i; });
    if (at === -1) return text.slice(0, 160) + (text.length > 160 ? '…' : '');
    const start = Math.max(0, at - 70);
    const end = Math.min(text.length, at + 130);
    return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }

  function searchRun(q) {
    const listEl = document.getElementById('search-results');
    const countEl = document.getElementById('search-count');
    const emptyEl = document.getElementById('search-empty');
    if (!listEl) return;
    const toks = tokens(q);
    if (!toks.length) {
      listEl.innerHTML = '';
      if (countEl) countEl.textContent = '';
      if (emptyEl) emptyEl.hidden = true;
      return;
    }
    const hits = [];
    (searchDocs || []).forEach(d => {
      const title = d.title.toLowerCase();
      const summ = (d.summary || '').toLowerCase();
      const tags = (d.tags || []).join(' ').toLowerCase();
      const text = (d.text || '').toLowerCase();
      const hay = title + ' ' + summ + ' ' + tags + ' ' + d.date + ' ' + text;
      if (!toks.every(t => hay.includes(t))) return;
      let score = 0;
      toks.forEach(t => {
        if (title.includes(t)) score += 6;
        if (tags.includes(t)) score += 3;
        if (summ.includes(t)) score += 2;
        if (text.includes(t)) score += 1;
      });
      hits.push({ d, score });
    });
    hits.sort((a, b) => b.score - a.score || (a.d.date < b.d.date ? 1 : -1));
    listEl.innerHTML = hits.slice(0, 30).map(({ d }) => {
      const url = d.url + (J.asset ? (d.url.includes('?') ? '&' : '?') + 'v=' + J.asset : '');
      const meta = [escHtml(fmt(d.date))].concat((d.tags || []).map(t => '#' + escHtml(t))).join(' · ');
      return '<li><a class="result-title" href="' + url + '">' + highlight(d.title, toks) + '</a>' +
        '<div class="result-meta">' + meta + '</div>' +
        '<p class="result-text">' + highlight(snippet(d.summary || d.text, toks), toks) + '</p></li>';
    }).join('');
    if (countEl) countEl.textContent = hits.length ? (labels.found || 'found') + ': ' + hits.length : '';
    if (emptyEl) emptyEl.hidden = hits.length > 0;
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  function initSearch() {
    const input = document.getElementById('search-page');
    if (!input) return;
    const form = input.closest('form');
    const run = () => searchRun(input.value);
    input.value = new URLSearchParams(location.search).get('q') || '';
    input.addEventListener('input', run);
    if (form) form.addEventListener('submit', ev => { ev.preventDefault(); run(); });
    document.addEventListener('keydown', ev => {
      const tag = (ev.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || ev.target.isContentEditable;
      if (ev.key === '/' && !typing) { ev.preventDefault(); input.focus(); input.select(); }
      else if (ev.key === 'Escape') {
        if (input.value) { input.value = ''; run(); }
        input.blur();
      }
    });
    fetch(J.searchIndex, { cache: 'force-cache' })
      .then(r => (r.ok ? r.json() : []))
      .catch(() => [])
      .then(docs => {
        searchDocs = Array.isArray(docs) ? docs : [];
        const hint = document.getElementById('search-hint');
        if (hint && !searchDocs.length) hint.textContent = labels.noData || '';
        run();
      });
  }

  /* ---------- cities: страна -> её города ---------- */
  let cityData = null;
  let activeCountry = null;

  function clearCityDots() {
    const g = document.getElementById('map-points');
    if (g) g.querySelectorAll('.city-dot').forEach(n => n.remove());
  }

  function drawCityDots(code) {
    const g = document.getElementById('map-points');
    clearCityDots();
    const bucket = cityData && cityData.countries[code];
    if (!g || !bucket) return;
    bucket.cities.forEach(c => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      el.setAttribute('cx', ((c.lon + 180) / 360 * 1000).toFixed(1));
      el.setAttribute('cy', ((90 - c.lat) / 180 * 500).toFixed(1));
      el.setAttribute('r', String(Math.min(9, 3 + Math.log2(c.n + 1) * 2)));
      el.setAttribute('class', 'city-dot');
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      t.textContent = c.city + ': ' + c.n;
      el.appendChild(t);
      g.appendChild(el);
    });
  }

  function cityListHtml(code) {
    const bucket = cityData && cityData.countries[code];
    if (!bucket) return '';
    const items = bucket.cities.map(c =>
      '<li><span class="city-name">' + escHtml(c.city) + '</span> <span class="n">' + c.n + '</span></li>').join('');
    const hidden = bucket.hidden > 0
      ? '<li class="city-hidden">' + escHtml(labels.citiesHiddenShort || labels.citiesHidden || '') + bucket.hidden + '</li>' : '';
    return '<tr class="city-row" data-for="' + code + '"><td colspan="2"><ul class="city-list">'
      + items + hidden + '</ul></td></tr>';
  }

  function collapseCities() {
    document.querySelectorAll('.city-row').forEach(r => r.remove());
    document.querySelectorAll('.city-toggle[aria-expanded="true"]')
      .forEach(b => b.setAttribute('aria-expanded', 'false'));
    activeCountry = null;
    clearCityDots();
  }

  function toggleCountry(row) {
    const code = row && row.dataset ? row.dataset.country : '';
    if (!code) return;
    const wasOpen = activeCountry === code;
    collapseCities();
    if (wasOpen) return;
    const btn = row.querySelector('.city-toggle');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    row.insertAdjacentHTML('afterend', cityListHtml(code));
    activeCountry = code;
    drawCityDots(code);
  }

  function decorateCountries() {
    if (!cityData) return;
    document.querySelectorAll('table.country-table tbody tr[data-country]').forEach(row => {
      if (row.querySelector('.city-toggle')) return;
      const bucket = cityData.countries[row.dataset.country];
      if (!bucket || (!bucket.cities.length && !bucket.hidden)) return;
      const cell = row.querySelector('td');
      if (!cell) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'city-toggle';
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = labels.citiesOpen || 'cities';
      cell.appendChild(document.createTextNode(' '));
      cell.appendChild(btn);
    });
  }

  async function loadCities() {
    const box = document.getElementById('cities');
    if (!box) return;
    try {
      const r = await fetch(COUNTER + '/cities?days=30', { cache: 'no-store' });
      if (!r.ok) return;
      const data = await r.json();
      // Флаг на счётчике выключен или городов нет — карта остаётся по странам.
      if (!data.enabled || !Array.isArray(data.countries) || !data.countries.length) return;
      cityData = { countries: Object.fromEntries(data.countries.map(c => [c.country, c])) };
      const note = document.getElementById('cities-hidden');
      if (note && data.hidden > 0) {
        note.textContent = (labels.citiesHidden || '') + data.hidden;
        note.hidden = false;
      }
      box.hidden = false;
      decorateCountries();
      const table = document.querySelector('table.country-table');
      if (table && !table.dataset.drill) {
        table.dataset.drill = '1';
        table.addEventListener('click', ev => {
          const btn = ev.target.closest('button.city-toggle');
          if (!btn) return;
          ev.preventDefault();
          toggleCountry(btn.closest('tr'));
        });
      }
    } catch (e) { /* города не критичны: карта стран остаётся */ }
  }

  /* ---------- start ---------- */
  renderCalendar();
  if (isIndex) apply(false);
  if (J.page === 'search') initSearch();
  loadStatus();
  hit().then(() => { loadMap().then(loadCities); loadTop(); });
})();
