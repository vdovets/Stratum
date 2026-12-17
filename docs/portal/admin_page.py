#!/usr/bin/env python3
"""Live-страница «Админ» портала core.offlinenet.io.

Данные — статический JSON `/admin/status.json`, который раз в 60 секунд пишет
host-сборщик `stratum-dispatcher-collect.py` (0 ИИ, тот же таймер, что у
«Диспетчерской»). Страница только читает; секретов в JSON нет: ОС, ядро, патчи,
ufw/fail2ban/auditd и systemd-таймеры.

Исключение из правила «в портале нет JS» — см. JS_PAGES в test_portal.py.
"""
SHELL_TITLE = 'Админ'
SHELL_SUBTITLE = 'ОС, ядро, патчи, firewall и автоматика · обновление раз в 30 секунд'
REFRESH_MS = 30000

LEAD = ('<p class=lead>Административная сводка stratum без ИИ: версия ОС и ядро, '
        'доступные обновления и unattended-upgrades, Trivy/restore-drill, '
        'ufw и его правила, fail2ban/auditd, systemd-таймеры и установленные '
        'служебные скрипты. Данные пишет <code>stratum-dispatcher-collect.timer</code> '
        'раз в 60 секунд; страница сама обновляется и ничего не меняет.</p>')

STYLE = """
<style>
  .admin-page { --ap-line: var(--line); --ap-soft: #f4f2ec; --ap-ink: var(--ink); }
  .admin-page .ap-bar { display:flex; flex-wrap:wrap; gap:10px; align-items:baseline;
    border:1px solid var(--ap-line); background:#fff; padding:9px 12px; margin:0 0 12px;
    font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); }
  .admin-page .ap-bar b { color:var(--ap-ink); font-weight:normal; }
  .admin-page .ap-bar button { font:11px/1.3 ui-monospace,Consolas,monospace; padding:4px 8px; border:1px solid var(--line); background:#fff; color:var(--ink); cursor:pointer; }
  .admin-page .ap-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin:0 0 14px; }
  .admin-page .ap-tile { border:1px solid var(--ap-line); background:#fff; padding:9px 11px; }
  .admin-page .ap-tile .k { font:10px/1.3 ui-monospace,Consolas,monospace; color:var(--muted);
    text-transform:uppercase; letter-spacing:.8px; }
  .admin-page .ap-tile .v { font:16px/1.25 Georgia,serif; margin-top:3px; overflow-wrap:anywhere; }
  .admin-page .ap-tile .s { font:10.5px/1.35 ui-monospace,Consolas,monospace; color:var(--muted); margin-top:2px; }
  .admin-page .ap-tile.bad { border-color:#b44; box-shadow:inset 3px 0 0 #b44; }
  .admin-page .ap-tile.warn { border-color:#a90; box-shadow:inset 3px 0 0 #a90; }
  .admin-page .ap-card { border:1px solid var(--ap-line); background:#fff; padding:10px 12px; margin:0 0 14px; }
  .admin-page .ap-card h2 { margin:0 0 6px; }
  .admin-page table { width:100%; border-collapse:collapse; font:11.5px/1.4 ui-monospace,Consolas,monospace; }
  .admin-page td, .admin-page th { border-top:1px solid var(--ap-line); padding:5px 6px; vertical-align:top; }
  .admin-page td.num { text-align:right; white-space:nowrap; }
  .admin-page .ap-note { font:10.5px/1.45 ui-monospace,Consolas,monospace; color:var(--muted); margin:5px 0 0; }
  .admin-page .ap-alerts { list-style:none; margin:0 0 12px; padding:0; }
  .admin-page .ap-alerts li { border:1px solid #a90; background:#fffaf0; padding:6px 9px; margin:0 0 6px;
    font:11.5px/1.45 ui-monospace,Consolas,monospace; }
  .admin-page .ap-ok { color:#246b3c; }
  .admin-page .ap-bad { color:#8a1f1f; }
  .admin-page .ap-noscript { border:1px solid #a33; background:#fff4f4; color:#7a1f1f;
    padding:10px 12px; font:12px/1.5 ui-monospace,Consolas,monospace; }
</style>
"""

BODY = """
<div class="admin-page">
  <div class="ap-bar">
    <span>сбор: <b id="a-ts">загрузка…</b></span>
    <span class="sp"></span>
    <button id="a-recheck" type="button">Проверить доступ</button>
    <span>источник: <b>/admin/status.json</b></span>
  </div>
  <noscript><div class="ap-noscript">Для живой сводки нужен JavaScript.</div></noscript>
  <ul class="ap-alerts" id="a-alerts"></ul>
  <p class="ap-note" id="a-access">—</p>
  <div class="ap-grid">
    <div class="ap-tile" id="t-os"><div class="k">ОС</div><div class="v" id="a-os">—</div><div class="s" id="a-host">—</div></div>
    <div class="ap-tile" id="t-kernel"><div class="k">Ядро</div><div class="v" id="a-kernel">—</div><div class="s" id="a-arch">—</div></div>
    <div class="ap-tile" id="t-uptime"><div class="k">Uptime</div><div class="v" id="a-uptime">—</div><div class="s" id="a-boot">—</div></div>
    <div class="ap-tile" id="t-apt"><div class="k">Обновления apt</div><div class="v" id="a-apt">—</div><div class="s" id="a-apt-sub">—</div></div>
    <div class="ap-tile" id="t-reboot"><div class="k">Перезагрузка</div><div class="v" id="a-reboot">—</div><div class="s" id="a-reboot-sub">—</div></div>
    <div class="ap-tile" id="t-ufw"><div class="k">ufw</div><div class="v" id="a-ufw">—</div><div class="s" id="a-ufw-sub">—</div></div>
    <div class="ap-tile" id="t-f2b"><div class="k">fail2ban</div><div class="v" id="a-f2b">—</div><div class="s" id="a-f2b-sub">—</div></div>
    <div class="ap-tile" id="t-audit"><div class="k">auditd</div><div class="v" id="a-audit">—</div><div class="s" id="a-audit-sub">—</div></div>
    <div class="ap-tile" id="t-certs"><div class="k">Сертификаты</div><div class="v" id="a-certs">—</div><div class="s" id="a-certs-sub">—</div></div>
  </div>

  <div class="ap-card">
    <h2>Система и патчи</h2>
    <table>
      <thead><tr><th scope="col">Поле</th><th scope="col">Значение</th></tr></thead>
      <tbody id="a-host-rows"></tbody>
    </table>
    <p class="ap-note">Обновления безопасности ставятся <code>unattended-upgrades</code>; полный <code>apt upgrade</code> — скриптом <code>host-patch-upgrade.sh --apply</code> (бэкап и откат).</p>
  </div>

  <div class="ap-card">
    <h2>Firewall — самообучение (только рекомендации)</h2>
    <p class="ap-note" id="a-fw-note">—</p>
    <p class="ap-note" id="a-fw-ports">—</p>
    <ul class="ap-alerts" id="a-fw-recs"></ul>
  </div>

  <div class="ap-card">
    <h2>Firewall (ufw)</h2>
    <p class="ap-note">Авто-изменение правил ufw отключено. Порядок: проверить правила → тест доступа (SSH/HTTPS) → применять вручную; так не заблокируем себя.</p>
    <p class="ap-note" id="a-ufw-defaults">—</p>
    <table>
      <thead><tr><th scope="col">Куда</th><th scope="col">Действие</th><th scope="col">Направление</th><th scope="col">Откуда</th></tr></thead>
      <tbody id="a-ufw-rows"></tbody>
    </table>
  </div>

  <div class="ap-card">
    <h2>Fail2ban</h2>
    <table>
      <thead><tr><th scope="col">Jail</th><th scope="col">Сейчас бан</th><th scope="col">Всего бан</th><th scope="col">Сейчас failed</th><th scope="col">Всего failed</th></tr></thead>
      <tbody id="a-f2b-rows"></tbody>
    </table>
    <p class="ap-note" id="a-audit-note">—</p>
  </div>

  <div class="ap-card">
    <h2>Автоматика (systemd-таймеры)</h2>
    <table>
      <thead><tr><th scope="col">Таймер</th><th scope="col">Состояние</th><th scope="col">Включён</th><th scope="col">Последний</th><th scope="col">Следующий</th><th scope="col">Сервис</th></tr></thead>
      <tbody id="a-timers"></tbody>
    </table>
    <p class="ap-note" id="a-scripts">—</p>
  </div>
</div>
<script>
(function () {
  var REFRESH_MS = __REFRESH_MS__;
  function el(id) { return document.getElementById(id); }
  function txt(id, value) { var node = el(id); if (node) node.textContent = (value === null || value === undefined || value === '') ? '—' : String(value); }
  function fmt(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    return d.toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
  }
  function fmtUptime(sec) {
    if (sec === null || sec === undefined) return '—';
    var d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    return (d ? d + ' д ' : '') + h + ' ч ' + m + ' мин';
  }
  function fillRows(tbodyId, rows) {
    var node = el(tbodyId); if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
    for (var i = 0; i < rows.length; i++) {
      var tr = document.createElement('tr');
      for (var j = 0; j < rows[i].length; j++) {
        var td = document.createElement('td');
        td.textContent = (rows[i][j] === null || rows[i][j] === undefined || rows[i][j] === '') ? '—' : String(rows[i][j]);
        tr.appendChild(td);
      }
      node.appendChild(tr);
    }
    if (!rows.length) {
      var empty = document.createElement('tr');
      var cell = document.createElement('td');
      cell.colSpan = 6; cell.textContent = 'нет данных';
      empty.appendChild(cell); node.appendChild(empty);
    }
  }
  function setTile(id, bad, warn) {
    var node = el(id); if (!node) return;
    node.className = 'ap-tile' + (bad ? ' bad' : (warn ? ' warn' : ''));
  }
  function load() {
    fetch('/admin/status.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (d) {
        var h = d.host || {}, p = d.patches || {}, fw = d.firewall || {}, u = fw.ufw || {}, f = fw.fail2ban || {}, a = fw.auditd || {}, au = p.unattended_upgrades || {}, certs = d.certificates || {}, cl = certs.certs || [], fl = fw.learning || {};
        txt('a-ts', fmt(d.ts));
        txt('a-os', h.os); txt('a-host', h.hostname);
        txt('a-kernel', h.kernel); txt('a-arch', (h.arch || '') + ' · ' + (h.cpus || '—') + ' CPU');
        txt('a-uptime', fmtUptime(h.uptime_s)); txt('a-boot', 'с ' + fmt(h.boot_time));
        txt('a-apt', p.upgradable === null || p.upgradable === undefined ? '—' : String(p.upgradable));
        txt('a-apt-sub', 'security: ' + (p.security === null || p.security === undefined ? '—' : p.security) + ' · проверено ' + fmt(p.checked_at));
        setTile('t-apt', (p.security || 0) > 0, (p.upgradable || 0) > 0);
        txt('a-reboot', p.reboot_required ? 'требуется' : 'не требуется');
        txt('a-reboot-sub', 'unattended-upgrades: ' + (au.active || '—') + ' / ' + (au.enabled || '—'));
        setTile('t-reboot', !!p.reboot_required, false);
        txt('a-ufw', (u.status || '—') + ' · ' + (u.rules_count === undefined ? '—' : u.rules_count) + ' правил');
        txt('a-ufw-sub', 'in: ' + (u.default_incoming || '—') + ' · out: ' + (u.default_outgoing || '—'));
        setTile('t-ufw', u.status !== 'active', false);
        txt('a-f2b', (f.active || '—') + ' · ' + ((f.jails || []).length) + ' jail');
        txt('a-f2b-sub', ((f.jails || []).map(function (j) { return j.name + ':' + (j.currently_banned === null || j.currently_banned === undefined ? '—' : j.currently_banned); })).join(' · '));
        setTile('t-f2b', f.active !== 'active', false);
        txt('a-audit', a.active || '—');
        txt('a-audit-sub', 'правил: ' + (a.rules_count === undefined ? '—' : a.rules_count));
        setTile('t-audit', a.active !== 'active', false);
        var minDays = null, certBad = false, certWarn = false, certParts = [];
        for (var ci = 0; ci < cl.length; ci++) {
          var c = cl[ci];
          if (!c.ok) { certBad = true; certParts.push(c.domain + ': ошибка'); continue; }
          if (minDays === null || c.days_left < minDays) minDays = c.days_left;
          if (c.days_left < 14) certBad = true; else if (c.days_left < 30) certWarn = true;
          certParts.push(c.domain + ': ' + c.days_left + ' дн.');
        }
        txt('a-certs', minDays === null ? '—' : String(minDays) + ' дн.');
        txt('a-certs-sub', certParts.join(' · ') || 'нет данных');
        setTile('t-certs', certBad, certWarn);
        var ac = d.access || {};
        txt('a-access', 'проверка доступа (' + fmt(ac.checked_at) + '): ' + ((ac.checks || []).map(function (c) { return c.name + '=' + (c.ok ? 'ok' : 'FAIL') + '(' + c.code + ')'; })).join(' · '));

        var hostRows = [
          ['ОС', h.os + (h.version_id ? ' (' + h.version_id + (h.codename ? ' ' + h.codename : '') + ')' : '')],
          ['Ядро', h.kernel + ' · ' + (h.arch || '—')],
          ['Хост', h.hostname],
          ['Загрузка', fmt(h.boot_time) + ' · uptime ' + fmtUptime(h.uptime_s)],
          ['Последнее обновление apt', p.last_apt_update ? fmt(p.last_apt_update) : '—'],
          ['Последнее обновление пакетов', p.last_upgrade || '—'],
          ['apt: доступно / security', String(p.upgradable) + ' / ' + String(p.security)],
          ['unattended-upgrades', (au.active || '—') + ' · ' + (au.enabled || '—') + ' · config: update=' + (au.config && au.config.periodic_update) + ', upgrade=' + (au.config && au.config.unattended_upgrade)],
          ['Trivy', p.trivy ? ('CRITICAL=' + p.trivy.critical + ', HIGH=' + p.trivy.high + ', fixable=' + p.trivy.fixable + ' · ' + fmt(p.trivy.at)) : 'нет отчёта'],
          ['Restore drill', p.restore_drill ? (p.restore_drill.result + ' · ' + p.restore_drill.at + ' · ' + p.restore_drill.seconds + ' с') : 'нет отчёта'],
          ['Бэкапы патчей', (p.patch_backups || []).join(', ') || 'нет'],
          ['NTP / часовой пояс', (h.ntp_synchronized === null || h.ntp_synchronized === undefined ? '—' : (h.ntp_synchronized ? 'синхронизирован' : 'НЕ синхронизирован')) + ' · ' + (h.timezone || '—')],
          ['Failed systemd units', (h.failed_units || []).join(', ') || 'нет'],
          ['Сервисы к перезапуску (needrestart)', (h.needrestart_services || []).join(', ') || 'нет'],
          ['Inode /', (h.inodes && h.inodes.used_pct !== undefined) ? (h.inodes.used_pct + '% занято, свободно ' + h.inodes.free + ' из ' + h.inodes.total) : '—'],
          ['Блочные устройства', (h.block_devices || []).join(' · ') || '—'],
          ['SMART', h.smart && h.smart.available ? 'доступен' : ((h.smart && h.smart.note) || '—')],
          ['SLO/burn-rate', (function () { var sl = (d.trends_slo || {}).slo || {}; return 'health ' + (sl.health_success_pct === null || sl.health_success_pct === undefined ? '—' : sl.health_success_pct + '%') + ' (burn ' + (sl.health_burn_rate === null || sl.health_burn_rate === undefined ? '—' : sl.health_burn_rate) + ') · http ' + (sl.http_success_pct === null || sl.http_success_pct === undefined ? '—' : sl.http_success_pct + '%') + ' (burn ' + (sl.http_burn_rate === null || sl.http_burn_rate === undefined ? '—' : sl.http_burn_rate) + '), samples ' + (sl.http_samples || 0); })()],
          ['Тренды 24ч', (function () { var t = (d.trends_slo || {}).trends || {}; if (!t.mem_available_gib_to) return '—'; return 'mem ' + t.mem_available_gib_from + '→' + t.mem_available_gib_to + ' GiB · swap ' + t.swap_used_gib_from + '→' + t.swap_used_gib_to + ' GiB · running ' + t.running_from + '→' + t.running_to + ' · рестартов ' + (t.restarting_sum || 0) + ', unhealthy ' + (t.unhealthy_sum || 0); })()],
          ['Сертификаты (мин. осталось)', minDays === null ? '—' : String(minDays) + ' дн. · проверено ' + fmt(certs.checked_at)]
        ];
        fillRows('a-host-rows', hostRows);

        txt('a-ufw-defaults', 'по умолчанию: in ' + (u.default_incoming || '—') + ', out ' + (u.default_outgoing || '—') + ', routed ' + (u.default_routed || '—') + ' · logging ' + (u.logging || '—'));
        fillRows('a-ufw-rows', (u.rules || []).map(function (r) { return [r.to, r.action, r.direction, r.from]; }));
        fillRows('a-f2b-rows', (f.jails || []).map(function (j) { return [j.name, j.currently_banned, j.total_banned, j.currently_failed, j.total_failed]; }));
        txt('a-audit-note', 'auditd: ' + (a.active || '—') + '/' + (a.enabled || '—') + ', правил ' + (a.rules_count === undefined ? '—' : a.rules_count) + '. Установленные скрипты: ' + ((d.automation && d.automation.scripts) || []).join(', '));
        txt('a-fw-note', 'авто-применение: ' + (fl.auto_apply ? 'да' : 'нет') + ' · ' + (fl.note || '') + ' · проверено ' + fmt(fl.checked_at));
        txt('a-fw-ports', 'публичные: ' + ((fl.public_ports || []).join(', ') || '—') + ' · внутренние: ' + ((fl.internal_ports || []).join(', ') || '—') + ' · разрешено ufw: ' + ((fl.ufw_allowed_ports || []).join(', ') || '—') + ' · разобрано блокировок: ' + (fl.blocks_analyzed === undefined ? '—' : fl.blocks_analyzed));
        var recBox = el('a-fw-recs'); if (recBox) {
          while (recBox.firstChild) recBox.removeChild(recBox.firstChild);
          var recs = fl.recommendations || [];
          for (var ri = 0; ri < recs.length; ri++) {
            var rli = document.createElement('li');
            rli.textContent = '• ' + recs[ri].title + ' — ' + (recs[ri].detail || '');
            recBox.appendChild(rli);
          }
          if (!recs.length) { var rli0 = document.createElement('li'); rli0.textContent = 'рекомендаций нет'; recBox.appendChild(rli0); }
        }
        fillRows('a-timers', ((d.automation && d.automation.timers) || []).map(function (t) { return [t.unit, t.active, t.enabled, fmt(t.last), fmt(t.next), t.activates || '—']; }));
        txt('a-scripts', 'Скрипты /usr/local/bin: ' + (((d.automation || {}).scripts) || []).join(', '));

        var box = el('a-alerts'); if (box) {
          while (box.firstChild) box.removeChild(box.firstChild);
          var alerts = d.alerts || [];
          for (var i = 0; i < alerts.length; i++) {
            var li = document.createElement('li');
            li.textContent = '⚠ ' + alerts[i].code + ': ' + alerts[i].message;
            box.appendChild(li);
          }
        }
      })
      .catch(function (e) { txt('a-ts', 'нет данных (' + e.message + ')'); });
  }
  var btn = el('a-recheck');
  if (btn) btn.addEventListener('click', function () { txt('a-ts', 'проверяю…'); load(); });
  load();
  setInterval(load, REFRESH_MS);
})();
</script>
"""


def page(shell):
    body = LEAD + STYLE + BODY.replace('__REFRESH_MS__', str(REFRESH_MS))
    return shell(SHELL_TITLE, SHELL_SUBTITLE, body, 'admin.html')
