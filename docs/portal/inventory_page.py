#!/usr/bin/env python3
"""Страницы «Инвентаризация» и «Движок инвентаризации» портала.

Механика — docs/inventory-system.md; движок — docs/inventory-engine.md.
Снимок — docs/recon/inventory.json (производный). JS только у страницы с
кнопкой (исключение записано в docs/portal/README.md и test_portal.py).
"""
import html
import json
import os

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
SNAPSHOT = os.path.join(REPO, 'docs', 'recon', 'inventory.json')
MECHANICS = os.path.join(REPO, 'docs', 'inventory-system.md')
ENGINE = os.path.join(REPO, 'docs', 'inventory-engine.md')


def _snapshot():
    try:
        with open(SNAPSHOT, encoding='utf-8') as fh:
            return json.load(fh)
    except Exception:
        return None


def _initial(snapshot):
    if not isinstance(snapshot, dict):
        return {'ok': False, 'summary': None, 'modules': [], 'lastRun': None,
                'schedule': {'enabled': False, 'intervalMinutes': 1440}, 'nextRun': None}
    totals = snapshot.get('totals') or {}
    return {
        'ok': True,
        'lastRun': snapshot.get('generatedAt'),
        'generatedAt': snapshot.get('generatedAt'),
        'commit': snapshot.get('commit') or '',
        'summary': {
            'files': totals.get('files', 0),
            'bytes': totals.get('bytes', 0),
            'modules': totals.get('modules', 0),
            'pages': totals.get('pages', 0),
            'entities': totals.get('entities', 0),
            'hash': totals.get('hash', ''),
            'byType': totals.get('byType') or {},
        },
        'modules': snapshot.get('modules') or [],
        'schedule': {'enabled': False, 'intervalMinutes': 1440},
        'nextRun': None,
    }


def _modules_html(modules):
    items = []
    for m in modules:
        items.append(
            '<li><b>%s</b> <code>%s</code> · v%s · файлов %s · хеш <code>%s</code> · %s</li>' % (
                html.escape(str(m.get('name', '—'))),
                html.escape(str(m.get('id', '—'))),
                html.escape(str(m.get('version', '—'))),
                html.escape(str(m.get('files', 0))),
                html.escape(str(m.get('hash', ''))[:12]),
                html.escape(str(m.get('status', '—'))[:120]),
            ))
    return '<ul class=inv-modules id=inv-modules>' + ''.join(items) + '</ul>'


def _controls(initial):
    s = initial.get('summary') or {}
    last = html.escape(str(initial.get('lastRun') or '—'))
    return (
        '<div class="inv-bar" data-inventory-controls>'
        '<button id="inv-run" type="button">Провести инвентаризацию</button>'
        '<label class="inv-check"><input id="inv-schedule" type="checkbox"> Вкл. регламент</label>'
        '<label class="inv-when">Когда: <select id="inv-interval">'
        '<option value="60">каждый час</option>'
        '<option value="360">каждые 6 часов</option>'
        '<option value="1440" selected>раз в сутки</option>'
        '<option value="10080">раз в неделю</option>'
        '</select></label>'
        '<span class="inv-meta">Последняя: <b id="inv-last">%s</b></span>'
        '<span class="inv-meta">Следующая: <b id="inv-next">—</b></span>'
        '<span class="inv-status" id="inv-status" role="status" aria-live="polite">сохранённый снимок</span>'
        '</div>'
        '<p class="inv-sum">Файлов: <b id="inv-files">%s</b> · байт: <b id="inv-bytes">%s</b> · '
        'модулей: <b id="inv-modules-count">%s</b> · страниц: <b id="inv-pages">%s</b> · '
        'сущностей реестра: <b id="inv-entities">%s</b> · хеш проекта: <code id="inv-hash">%s</code></p>'
        % (
            last,
            html.escape(str(s.get('files', 0))),
            html.escape(str(s.get('bytes', 0))),
            html.escape(str(s.get('modules', 0))),
            html.escape(str(s.get('pages', 0))),
            html.escape(str(s.get('entities', 0))),
            html.escape(str(s.get('hash', ''))[:16] or '—'),
        )
    )


STYLE = """
<style>
  .inv-bar { display:flex; flex-wrap:wrap; gap:10px; align-items:center; border:1px solid var(--line);
    background:#fff; padding:12px 14px; margin:12px 0 8px; }
  .inv-bar button { font:12px/1.4 ui-monospace,Consolas,monospace; padding:7px 12px;
    border:1px solid var(--accent); background:var(--accent); color:#fff; cursor:pointer; }
  .inv-bar button:disabled { opacity:.6; cursor:wait; }
  .inv-bar input[type=checkbox] { margin-right:4px; }
  .inv-bar select { font:12px/1.4 ui-monospace,Consolas,monospace; padding:5px 6px;
    border:1px solid var(--line); background:#fff; color:var(--ink); }
  .inv-bar label { font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); }
  .inv-meta { font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); }
  .inv-meta b { color:var(--ink); font-weight:600; }
  .inv-status { font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); margin-left:auto; }
  .inv-sum { font:12px/1.6 ui-monospace,Consolas,monospace; color:var(--muted); margin:6px 0 12px; }
  .inv-sum code { color:var(--ink); }
  .inv-modules { list-style:none; margin:8px 0 16px; padding:0; display:grid; gap:5px; }
  .inv-modules li { font:12px/1.5 ui-monospace,Consolas,monospace; border:1px solid var(--line);
    padding:6px 8px; background:#fff; }
  .inv-bar button:focus-visible, .inv-bar input:focus-visible, .inv-bar select:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
  @media (prefers-color-scheme: dark) {
    .inv-bar, .inv-modules li, .inv-bar select { background:#1b1f27; border-color:#3a4250; color:#e8ecf2; }
    .inv-meta b, .inv-sum code { color:#e8ecf2; }
  }
</style>
"""

SCRIPT = """
<script>
(function(){
  var initial = __INITIAL__;
  var state = initial;
  function byId(id){ return document.getElementById(id); }
  function fmt(iso){
    if(!iso) return '—';
    try { return new Date(iso).toLocaleString('ru-RU', {dateStyle:'short', timeStyle:'short'}); }
    catch(e){ return String(iso); }
  }
  function status(text){ var el=byId('inv-status'); if(el) el.textContent=text; }
  function setSummary(summary){
    if(!summary) return;
    var map = {
      'inv-files': summary.files, 'inv-bytes': summary.bytes,
      'inv-modules-count': summary.modules, 'inv-pages': summary.pages,
      'inv-entities': summary.entities
    };
    Object.keys(map).forEach(function(id){ var el=byId(id); if(el && map[id]!==undefined) el.textContent=String(map[id]); });
    var hash=byId('inv-hash'); if(hash && summary.hash) hash.textContent=String(summary.hash).slice(0,16);
  }
  function setModules(modules){
    var list=byId('inv-modules'); if(!list || !Array.isArray(modules)) return;
    while(list.firstChild) list.removeChild(list.firstChild);
    modules.forEach(function(m){
      var li=document.createElement('li');
      var b=document.createElement('b'); b.textContent=String(m.name||'—'); li.appendChild(b);
      li.appendChild(document.createTextNode(' '));
      var id=document.createElement('code'); id.textContent=String(m.id||'—'); li.appendChild(id);
      li.appendChild(document.createTextNode(' · v'+String(m.version||'—')+' · файлов '+String(m.files||0)+' · хеш '));
      var h=document.createElement('code'); h.textContent=String(m.hash||'').slice(0,12); li.appendChild(h);
      li.appendChild(document.createTextNode(' · '+String(m.status||'—').slice(0,120)));
      list.appendChild(li);
    });
  }
  function render(s){
    if(!s) return;
    state = s;
    if(s.lastRun) { var last=byId('inv-last'); if(last) last.textContent=fmt(s.lastRun); }
    if(s.summary) setSummary(s.summary);
    if(Array.isArray(s.modules)) setModules(s.modules);
    var sch=s.schedule||{enabled:false, intervalMinutes:1440};
    var chk=byId('inv-schedule'); if(chk) chk.checked=!!sch.enabled;
    var sel=byId('inv-interval'); if(sel && sch.intervalMinutes) sel.value=String(sch.intervalMinutes);
    var nxt=byId('inv-next'); if(nxt) nxt.textContent=s.nextRun?fmt(s.nextRun):'—';
  }
  function load(){
    fetch('/inventory/state', {cache:'no-store', credentials:'same-origin'})
      .then(function(r){ return r.json(); })
      .then(function(j){
        if(j && j.ok && j.snapshot === false){ render(j); status('снимка ещё нет — нажмите «Провести инвентаризацию»'); }
        else if(j && j.ok){ render(j); status('связь с движком есть'); }
        else { status('движок недоступен: ' + ((j && (j.error || j.message)) || 'нет ответа') + ' · показан сохранённый снимок'); }
      })
      .catch(function(){ status('нет связи · показан сохранённый снимок'); });
  }
  function saveSchedule(){
    var chk=byId('inv-schedule'); var sel=byId('inv-interval');
    var body={enabled: !!(chk && chk.checked), intervalMinutes: Number(sel && sel.value) || 1440};
    status('Сохраняю регламент…');
    fetch('/inventory/schedule', {method:'POST', credentials:'same-origin',
      headers:{'content-type':'application/json','x-stratum-inventory':'1'}, body:JSON.stringify(body)})
      .then(function(r){ return r.json().then(function(j){ return {ok:r.ok, j:j}; }); })
      .then(function(res){
        if(!res.ok || !res.j || res.j.ok===false){ throw new Error((res.j && (res.j.error||res.j.message)) || 'ошибка сохранения'); }
        render(res.j.state || res.j);
        status(body.enabled ? 'Регламент включён' : 'Регламент выключен');
      })
      .catch(function(e){ status('Не сохранилось: ' + (e && e.message ? e.message : 'ошибка')); });
  }
  var run=byId('inv-run');
  if(run) run.addEventListener('click', function(){
    if(run.disabled) return;
    run.disabled=true; status('Идёт инвентаризация…');
    fetch('/inventory/run', {method:'POST', credentials:'same-origin',
      headers:{'content-type':'application/json','x-stratum-inventory':'1'}, body:'{}'})
      .then(function(r){ return r.json().then(function(j){ return {ok:r.ok, j:j}; }); })
      .then(function(res){
        if(!res.ok || !res.j || res.j.ok===false){ throw new Error((res.j && (res.j.error||res.j.message)) || 'ошибка запуска'); }
        render(res.j.state || res.j);
        var rep=res.j.report || {};
        var parts=[];
        parts.push(rep.telegram==='ok'?'Telegram: отправлено':('Telegram: '+(rep.telegram||'не проверено')));
        parts.push(rep.mail==='ok'?'почта: отправлено':('почта: '+(rep.mail||'не проверено')));
        status('Инвентаризация выполнена · ' + parts.join(' · '));
      })
      .catch(function(e){ status('Не выполнено: ' + (e && e.message ? e.message : 'ошибка')); })
      .then(function(){ run.disabled=false; });
  });
  var chk=byId('inv-schedule'), sel=byId('inv-interval');
  if(chk) chk.addEventListener('change', saveSchedule);
  if(sel) sel.addEventListener('change', saveSchedule);
  load();
})();
</script>
"""


def page(shell):
    text = open(MECHANICS, encoding='utf-8').read()
    body_html, _ = md.render(text)
    snapshot = _snapshot()
    initial = _initial(snapshot)
    embedded = json.dumps(initial, ensure_ascii=False).replace('</', '<\\/').replace('</', '<\\/')
    script = SCRIPT.replace('__INITIAL__', embedded)
    body = (
        '<p class=lead>Учёт всего, что у нас есть: файлы и типы, модули и версии, '
        'сущности реестра, хеши и регламент. Снимок — производный; кнопка запускает '
        'движок, отчёт уходит в Telegram и на почту.</p>'
        + STYLE
        + _controls(initial)
        + '<p class=meta>Модули из сохранённого снимка:</p>'
        + _modules_html(initial.get('modules') or [])
        + '<div class="guide">' + body_html + '</div>'
        + script
    )
    return shell('Инвентаризация', 'учёт всего: файлы, модули, сущности, хеши, регламент', body, 'inventory.html')


def engine_page(shell):
    text = open(ENGINE, encoding='utf-8').read()
    body_html, _ = md.render(text)
    body = (
        '<p class=lead>Как устроен движок инвентаризации: скан, реестр, снимок, '
        'хеши, кнопка, регламент и отчёт. Правила и уровни — на странице '
        '<a href="inventory.html">«Инвентаризация»</a>.</p>'
        '<div class="guide">' + body_html + '</div>'
    )
    return shell('Движок инвентаризации', 'как считает инвентаризация: скан, реестр, хеши, отчёт', body, 'inventory-engine.html')
