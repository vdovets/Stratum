(function () {
  'use strict';
  const J = window.JOURNAL || {};
  const lang = J.lang || 'ru';
  const labels = J.labels || {};
  const posts = Array.isArray(J.posts) ? J.posts : [];
  const bySlug = Object.fromEntries(posts.map(p => [p.slug, p]));
  const list = document.getElementById('post-list');
  const isIndex = !!list;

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
        '<tr><td>' + r.name + '</td><td class="n">' + r.n + '</td></tr>').join('');
    }
    const empty = document.getElementById('map-empty');
    if (empty) empty.hidden = rows.length > 0;
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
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
    }
    if (stats) {
      setText('visits-total', stats.total);
      setText('visits-today', stats.today);
      setText('visits-live', stats.live);
      setText('big-total', stats.total);
      setText('big-today', stats.today);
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

  /* ---------- start ---------- */
  renderCalendar();
  if (isIndex) apply(false);
  hit().then(() => { loadMap(); loadTop(); });
})();
