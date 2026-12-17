#!/usr/bin/env python3
"""Live-страница «Диспетчерская» портала core.offlinenet.io.

Данные — статический JSON `/dispatcher/status.json`, который раз в 60 секунд
пишет host-сборщик `stratum-dispatcher-collect.py` (0 ИИ). Страница только читает;
секретов в JSON нет (только имена контейнеров, метрики и коды HTTP).

Исключение из правила «в портале нет JS»: данные должны обновляться без пересборки
портала; см. `docs/portal/README.md` и список JS_PAGES в `test_portal.py`.
"""
SHELL_TITLE = 'Диспетчерская'
SHELL_SUBTITLE = 'живое состояние сервера stratum · обновление раз в 30 секунд'
REFRESH_MS = 30000

LEAD = ('<p class=lead>Живой пульс сервера без ИИ: CPU/MEM/IO PSI, steal, RAM/swap/zswap, '
        'диск, контейнеры, qdisc/BBR, таймеры и бэкап. Данные собирает '
        '<code>stratum-dispatcher-collect.timer</code> раз в 60 секунд; страница тянет '
        '<code>/dispatcher/status.json</code> и сама обновляется. Ничего не меняет — '
        'только показывает и подсвечивает пороги.</p>')

STYLE = """
<style>
  .disp-page { --dp-line: var(--line); --dp-soft: #f4f2ec; --dp-ink: var(--ink); }
  .disp-page .dp-bar { display:flex; flex-wrap:wrap; gap:10px; align-items:baseline;
    border:1px solid var(--dp-line); background:#fff; padding:9px 12px; margin:0 0 12px;
    font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); }
  .disp-page .dp-bar b { color:var(--dp-ink); font-weight:normal; }
  .disp-page .dp-bar .sp { margin-left:auto; }
  .disp-page .dp-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(155px,1fr)); gap:10px; margin:0 0 14px; }
  .disp-page .dp-tile { border:1px solid var(--dp-line); background:#fff; padding:9px 11px; }
  .disp-page .dp-tile .k { font:10px/1.3 ui-monospace,Consolas,monospace; color:var(--muted);
    text-transform:uppercase; letter-spacing:.8px; }
  .disp-page .dp-tile .v { font:17px/1.25 Georgia,serif; margin-top:3px; }
  .disp-page .dp-tile .s { font:10.5px/1.35 ui-monospace,Consolas,monospace; color:var(--muted); margin-top:2px; }
  .disp-page .dp-tile.bad { border-color:#b44; box-shadow:inset 3px 0 0 #b44; }
  .disp-page .dp-tile.warn { border-color:#a90; box-shadow:inset 3px 0 0 #a90; }
  .disp-page .dp-cols { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:18px; align-items:start; }
  .disp-page .dp-cols.single { grid-template-columns:1fr; }
  .disp-page .dp-card { border:1px solid var(--dp-line); background:#fff; padding:10px 12px; margin:0 0 14px; }
  .disp-page .dp-card h2 { margin:0 0 6px; }
  .disp-page .dp-alerts { list-style:none; margin:0; padding:0; }
  .disp-page .dp-alerts li { border-top:1px solid var(--dp-line); padding:6px 0; font:12px/1.45 ui-monospace,Consolas,monospace; }
  .disp-page .dp-alerts li:first-child { border-top:0; }
  .disp-page .dp-alerts .sev-critical { color:#8a1f1f; }
  .disp-page .dp-alerts .sev-warning { color:#7a5a00; }
  .disp-page .dp-ok { color:#246b3c; font:12px/1.45 ui-monospace,Consolas,monospace; }
  .disp-page table { width:100%; border-collapse:collapse; font:11.5px/1.4 ui-monospace,Consolas,monospace; }
  .disp-page td, .disp-page th { border-top:1px solid var(--dp-line); padding:5px 6px; vertical-align:top; }
  .disp-page td.num { text-align:right; white-space:nowrap; }
  .disp-page .dp-note { font:10.5px/1.45 ui-monospace,Consolas,monospace; color:var(--muted); margin:5px 0 0; }
  .disp-page .dp-noscript { border:1px solid #a33; background:#fff4f4; color:#7a1f1f;
    padding:10px 12px; font:12px/1.5 ui-monospace,Consolas,monospace; }
  @media (max-width:860px) {
    .disp-page .dp-cols { grid-template-columns:1fr; }
    .disp-page .dp-bar .sp { margin-left:0; }
  }
</style>
"""

BODY = """
<div class="disp-page" id="disp">
""" + LEAD + STYLE + """
  <div class="dp-bar">
    <span>обновлено: <b id="dp-stamp">загрузка…</b></span>
    <span>следующее обновление: <b id="dp-next">—</b></span>
    <span class="sp"><a href="monitoring.html">мониторинг</a> · <a href="backup.html">бэкапы</a> · <a href="resources.html">сервер</a></span>
  </div>
  <noscript><p class="dp-noscript">Странице нужен JavaScript: она читает <code>/dispatcher/status.json</code> раз в 30 секунд. Без него смотрите <code>/var/lib/stratum/dispatcher/status.json</code> на хосте.</p></noscript>
  <div class="dp-grid" id="dp-tiles"></div>
  <div class="dp-card">
    <h2>алерты</h2>
    <ul class="dp-alerts" id="dp-alerts"></ul>
    <p class="dp-note">Пороги из второго мнения (17.12.2026): CPU PSI some avg300 &gt; 25%, MEM PSI some avg60 &gt; 5%, IO PSI some avg60 &gt; 20%; swap used &gt; 6 ГиБ; steal &gt; 5%; диск &gt; 85%; unhealthy/restarting/OOM; бэкап/таймеры. Тишина не означает «не измеряется» — смотри дату обновления.</p>
  </div>
  <div class="dp-cols">
    <div>
      <div class="dp-card">
        <h2>топ-10 по памяти</h2>
        <table><thead><tr><th>контейнер</th><th class="num">RAM</th><th class="num">swap</th><th class="num">лимит</th></tr></thead><tbody id="dp-top-mem"></tbody></table>
      </div>
      <div class="dp-card">
        <h2>топ по swap</h2>
        <table><thead><tr><th>контейнер</th><th class="num">RAM</th><th class="num">swap</th><th class="num">лимит</th></tr></thead><tbody id="dp-top-swap"></tbody></table>
        <p class="dp-note" id="dp-swap-note"></p>
      </div>
    </div>
    <div>
      <div class="dp-card">
        <h2>swap-устройства и zswap</h2>
        <table><thead><tr><th>устройство</th><th>тип</th><th class="num">размер</th><th class="num">занято</th><th class="num">prio</th></tr></thead><tbody id="dp-swap-dev"></tbody></table>
        <p class="dp-note" id="dp-zswap"></p>
        <p class="dp-note" id="dp-swapio"></p>
      </div>
      <div class="dp-card">
        <h2>система и контейнеры</h2>
        <table><thead><tr><th>параметр</th><th>значение</th></tr></thead><tbody id="dp-sys"></tbody></table>
        <p class="dp-note" id="dp-errors"></p>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  var REFRESH = 30000;
  var timer = null;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function bytes(b) {
    if (b === null || b === undefined) return '—';
    var u = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    var i = 0, v = Number(b);
    if (!isFinite(v)) return '—';
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i === 0 ? v : v.toFixed(v >= 10 ? 1 : 2)) + ' ' + u[i];
  }
  function num(v, d) { return v === null || v === undefined ? '—' : Number(v).toFixed(d === undefined ? 2 : d); }
  function psi(p) {
    if (!p) return '—';
    var s = p.some || {}, f = p.full || {};
    return num(s.avg10) + ' / ' + num(s.avg60) + ' / ' + num(s.avg300) + '%' + (f.avg60 !== undefined ? ' · full ' + num(f.avg60) + '%' : '');
  }
  function tile(label, value, sub, cls) {
    var d = el('div', 'dp-tile' + (cls ? ' ' + cls : ''));
    d.appendChild(el('div', 'k', label));
    d.appendChild(el('div', 'v', value));
    if (sub) d.appendChild(el('div', 's', sub));
    return d;
  }
  function row(cells) {
    var tr = document.createElement('tr');
    cells.forEach(function (c) {
      var td = el('td', c && c.cls ? c.cls : '', c && c.t !== undefined ? c.t : c);
      if (c && c.num) td.className = 'num';
      tr.appendChild(td);
    });
    return tr;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function render(d) {
    $('dp-stamp').textContent = (d.ts_msk || d.ts || '—') + ' · ' + (d.containers ? d.containers.running + ' running' : '');
    var h = d.host || {}, sw = d.swap || {}, ps = d.psi || {}, c = d.containers || {}, net = d.net || {};
    var tiles = $('dp-tiles'); clear(tiles);
    tiles.appendChild(tile('loadavg', (h.loadavg || []).join(' '), 'CPU ' + (h.cpus || '—') + ' · ' + (h.kernel || '')));
    tiles.appendChild(tile('RAM available', bytes(h.mem_available), 'занято ' + num(h.mem_used_pct, 1) + '% из ' + bytes(h.mem_total), (h.mem_available || 0) < 1073741824 ? 'bad' : ''));
    tiles.appendChild(tile('swap used', bytes(sw.used), num(sw.used_pct, 1) + '% из ' + bytes(sw.total) + ' · si/so ' + num(sw.swap_in_pages_per_s) + '/' + num(sw.swap_out_pages_per_s) + ' p/s', (sw.used || 0) > 6442450944 ? 'warn' : ''));
    tiles.appendChild(tile('CPU PSI', psi(ps.cpu), 'some avg10/60/300'));
    tiles.appendChild(tile('MEM PSI', psi(ps.memory), 'some avg10/60/300', (ps.memory && ps.memory.some && ps.memory.some.avg60 > 5) ? 'bad' : ''));
    tiles.appendChild(tile('IO PSI', psi(ps.io), 'some avg10/60/300', (ps.io && ps.io.some && ps.io.some.avg60 > 20) ? 'warn' : ''));
    tiles.appendChild(tile('steal', num(d.steal_pct) + '%', 'за интервал сбора', (d.steal_pct || 0) > 5 ? 'warn' : ''));
    tiles.appendChild(tile('диск /', num((d.disk || {}).used_pct, 1) + '%', bytes((d.disk || {}).used) + ' из ' + bytes((d.disk || {}).total), ((d.disk || {}).used_pct || 0) > 85 ? 'warn' : ''));
    tiles.appendChild(tile('qdisc / BBR', net.qdisc || '—', 'bbr=' + (net.bbr || '—') + ', default=' + (net.default_qdisc || '—'), net.qdisc !== 'fq' ? 'warn' : ''));
    tiles.appendChild(tile('zswap', ((sw.zswap || {}).params || {}).enabled || '—', 'comp=' + (((sw.zswap || {}).params || {}).compressor || '—') + ', pool=' + (((sw.zswap || {}).params || {}).max_pool_percent || '—') + '%', ((sw.zswap || {}).params || {}).enabled !== 'Y' ? 'warn' : ''));
    tiles.appendChild(tile('контейнеры', (c.running || 0) + ' running', (c.restarting || 0) + ' restarting · ' + (c.unhealthy || 0) + ' unhealthy · ' + (c.oom_killed || 0) + ' OOMKilled', (c.restarting || c.unhealthy || c.oom_killed) ? 'bad' : ''));
    tiles.appendChild(tile('HTTP', ((d.services || {}).agents_http || '—') + ' / ' + ((d.services || {}).plane_http || '—'), 'agents / plane', ['401', '403', '200', '301', '302'].indexOf((d.services || {}).agents_http) < 0 || ((d.services || {}).plane_http !== '200' && (d.services || {}).plane_http !== '401') ? 'warn' : ''));
    var al = $('dp-alerts'); clear(al);
    if (!(d.alerts || []).length) { al.appendChild(el('li', 'dp-ok', 'активных алертов нет (это не отменяет просмотр метрик выше)')); }
    else (d.alerts || []).forEach(function (a) { al.appendChild(el('li', 'sev-' + (a.severity || 'warning'), '[' + (a.severity || 'warning') + '] ' + (a.code || '') + ': ' + (a.message || ''))); });
    function fillTop(id, rows, emptyText) {
      var tb = $(id); clear(tb);
      if (!rows || !rows.length) { var trr = row([emptyText || '—']); trr.firstChild.colSpan = 4; tb.appendChild(trr); return; }
      rows.forEach(function (r) { tb.appendChild(row([r.name, { t: bytes((r.mem_mb || 0) * 1048576), num: true }, { t: bytes((r.swap_mb || 0) * 1048576), num: true }, { t: r.mem_limit_mb ? bytes(r.mem_limit_mb * 1048576) : '—', num: true }])); });
    }
    fillTop('dp-top-mem', c.top_mem, 'нет данных');
    fillTop('dp-top-swap', c.top_swap, 'swap не занят контейнерами');
    $('dp-swap-note').textContent = 'swap всего: ' + bytes(sw.total) + ', занято ' + bytes(sw.used) + ' (' + num(sw.used_pct, 1) + '%); порог алерта — 6 GiB. Сброс swap не входит в задачи диспетчерской.';
    var sd = $('dp-swap-dev'); clear(sd);
    var devs = sw.devices || [];
    if (!devs.length) { var tr0 = row(['swap-устройств нет']); tr0.firstChild.colSpan = 5; sd.appendChild(tr0); }
    else devs.forEach(function (x) { sd.appendChild(row([x.name, x.type, { t: bytes(x.size), num: true }, { t: bytes(x.used) + ' (' + num(x.used_pct, 1) + '%)', num: true }, { t: x.priority || '—', num: true }])); });
    var zs = (sw.zswap || {}).stats || {};
    $('dp-zswap').textContent = 'zswap: enabled=' + ((((sw.zswap || {}).params) || {}).enabled || '—') + ', compressor=' + ((((sw.zswap || {}).params) || {}).compressor || '—') + ', pool=' + ((((sw.zswap || {}).params) || {}).max_pool_percent || '—') + '%, shrinker=' + ((((sw.zswap || {}).params) || {}).shrinker_enabled || '—') + (zs.stored_pages !== undefined ? '; stored_pages=' + zs.stored_pages + ', pool_total=' + bytes(zs.pool_total_size) : '; stats — /sys/kernel/debug/zswap недоступен');
    $('dp-swapio').textContent = 'swap I/O: pswpin=' + (sw.pswpin === undefined ? '—' : sw.pswpin) + ', pswpout=' + (sw.pswpout === undefined ? '—' : sw.pswpout) + '; сейчас ' + num(sw.swap_in_pages_per_s) + ' / ' + num(sw.swap_out_pages_per_s) + ' стр/с.';
    var sy = $('dp-sys'); clear(sy);
    var sd2 = d.systemd || {};
    Object.keys(sd2).forEach(function (k) { sy.appendChild(row([k, { t: sd2[k], cls: /active|enabled/.test(sd2[k]) ? 'dp-ok' : '' }])); });
    var bk = d.backup || {};
    sy.appendChild(row(['backup last_rc', { t: bk.last_rc === null || bk.last_rc === undefined ? '—' : String(bk.last_rc) }]));
    sy.appendChild(row(['offsite', { t: bk.offsite && bk.offsite.set ? (bk.offsite.set + ' · частей ' + bk.offsite.parts + ' · ' + bytes(bk.offsite.bytes)) : '—' }]));
    sy.appendChild(row(['offsite age', { t: bk.offsite_age_h === null || bk.offsite_age_h === undefined ? '—' : num(bk.offsite_age_h, 1) + ' ч' }]));
    var rs = c.restarted && c.restarted.length ? c.restarted.map(function (r) { return r.name + '×' + r.restarts; }).join(', ') : '—';
    sy.appendChild(row(['restart counts', { t: rs }]));
    $('dp-errors').textContent = (d.errors || []).length ? ('ошибки сбора: ' + d.errors.join('; ')) : 'ошибки сбора: нет';
  }
  function load() {
    clearTimeout(timer);
    fetch('/dispatcher/status.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { render(d); })
      .catch(function (e) {
        $('dp-stamp').textContent = 'нет данных: ' + (e && e.message ? e.message : e);
        $('dp-tiles').innerHTML = '';
        $('dp-tiles').appendChild(tile('данных нет', '—', 'сборщик статуса ещё не отработал или страница открыта без авторизации'));
      })
      .then(function () {
        var n = new Date(Date.now() + REFRESH);
        $('dp-next').textContent = n.toLocaleTimeString('ru-RU');
        timer = setTimeout(load, REFRESH);
      });
  }
  load();
}());
</script>
"""


def page(shell):
    return shell(SHELL_TITLE, SHELL_SUBTITLE, BODY, 'dispatcher.html')
