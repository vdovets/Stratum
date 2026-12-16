#!/usr/bin/env python3
"""Страница «Скрипты» портала core.offlinenet.io.

Каталог всех файлов scripts/ из docs/scripts/registry.json; выключатели
операционных скриптов (таймеры, админ-операции, уведомления) живут в
var/script-switches.json и переключаются через tgbridge (/scripts/state,
/scripts/toggle). Тесты и стражи (scripts/lib, git-hooks, *.test.*) всегда включены.
"""
import html
import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
REGISTRY = os.path.join(REPO, "docs", "scripts", "registry.json")
STATE_FILE = os.path.join(REPO, "var", "script-switches.json")

LEAD = ('<p class="lead">Все скрипты контура в одном месте: %d файлов <code>scripts/</code>, '
        'их назначение и выключатели. Выключать можно только операционные — таймеры '
        '(<code>infra/reglament/run.sh</code>), админ-операции и уведомления; тесты, стражи и '
        'помощники всегда включены. Состояние общее для портала и контейнера '
        '(файл <code>var/script-switches.json</code>), запуск — по-прежнему вручную/таймером.'
        'Правила — <code>docs/scripts/README.md</code>.</p>')


def _load(path, fallback):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return fallback


def _e(value):
    return html.escape(str(value or ""))


def page(shell):
    registry = _load(REGISTRY, {})
    scripts = registry.get("scripts") if isinstance(registry.get("scripts"), list) else []
    switches = registry.get("switches") if isinstance(registry.get("switches"), list) else []
    sw_by_id = {str(sw.get("id")): sw for sw in switches if isinstance(sw, dict)}
    state = _load(STATE_FILE, {})
    state = state.get("switches") if isinstance(state, dict) and isinstance(state.get("switches"), dict) else {}

    by_group = {}
    for s in scripts:
        by_group.setdefault(s.get("group") or "скрипт", []).append(s)
    group_order = [g for g in ("таймер", "админ-операция", "уведомление", "страж", "помощник", "скрипт", "тест") if g in by_group]
    group_order += [g for g in sorted(by_group) if g not in group_order]

    sw_rows = []
    for sw in switches:
        sid = str(sw.get("id") or "")
        enabled = state.get(sid) is not False
        label = "вкл" if enabled else "выкл"
        sw_rows.append(
            '<tr data-switch-row="1"><td>%s</td><td>%s</td><td><code>%s</code></td>'
            '<td><button type="button" class="sw-btn%s" data-switch="%s" data-title="%s" '
            'aria-pressed="%s" aria-label="Выключатель: %s">%s</button></td></tr>'
            % (_e(sw.get("title")), _e(sw.get("kind")), _e(sw.get("entry")),
               "" if enabled else " off", _e(sid), _e(sw.get("title")),
               "true" if enabled else "false", _e(sw.get("title")), label)
        )

    script_sections = []
    for group in group_order:
        rows = []
        for s in by_group[group]:
            sw_ids = [str(x) for x in (s.get("switchIds") or []) if x]
            if sw_ids:
                buttons = []
                for sid in sw_ids:
                    enabled = state.get(sid) is not False
                    title = (sw_by_id.get(sid) or {}).get("title") or sid
                    buttons.append(
                        '<button type="button" class="sw-btn%s" data-switch="%s" data-title="%s" '
                        'aria-pressed="%s" aria-label="Выключатель: %s">%s</button>'
                        % ("" if enabled else " off", _e(sid), _e(title),
                           "true" if enabled else "false", _e(title), "вкл" if enabled else "выкл")
                    )
                status = " ".join(buttons)
            else:
                status = '<span class="sw-locked">всегда вкл</span>' if group in ("тест", "страж", "помощник") else '<span class="sw-locked">без выключателя</span>'
            rows.append(
                '<tr data-group="%s"><td>%s</td><td><code>%s</code></td><td>%s</td><td>%s</td><td>%s</td></tr>'
                % (_e(group), _e(group), _e(s.get("path")), _e(s.get("kind")), _e(s.get("desc")), status)
            )
        script_sections.append(
            '<section class="sw-group" data-group="%s"><h3>%s <span class="sw-count">%d</span></h3>'
            '<div class="sw-scroll"><table class="sw-table"><thead><tr>'
            '<th scope="col">Группа</th><th scope="col">Файл</th><th scope="col">Вид</th>'
            '<th scope="col">Назначение</th><th scope="col">Статус</th></tr></thead><tbody>%s</tbody></table></div></section>'
            % (_e(group), _e(group), len(by_group[group]), "".join(rows))
        )

    switches_block = "".join(sw_rows) or '<tr><td colspan="4">выключателей нет</td></tr>'
    body = (
        LEAD % len(scripts)
        + '<p class="sw-meta">Скриптов: <b id="sw-total">%d</b> · выключателей: <b id="sw-total-sw">%d</b> · '
          'состояние: <span id="scripts-status" role="status" aria-live="polite">на момент сборки</span></p>'
          % (len(scripts), len(switches))
        + '<h2>Выключатели</h2>'
        + '<p class="sw-note">Выключенный таймер не запускает <code>docker exec</code> '
          '(<code>infra/reglament/run.sh</code>); выключенная админ-операция отказывает с кодом 2; '
          'выключенное уведомление выходит 0 с пояснением в stderr. Включить обратно — той же кнопкой.</p>'
        + '<div class="sw-scroll"><table class="sw-table"><thead><tr><th scope="col">Что</th><th scope="col">Вид</th>'
          '<th scope="col">Скрипт</th><th scope="col">Статус</th></tr></thead><tbody>'
          + switches_block + '</tbody></table></div>'
        + '<h2>Все скрипты</h2>'
        + '<label class="sw-filter-label" for="scripts-filter">Фильтр по имени, группе или назначению</label>'
        + '<input id="scripts-filter" class="sw-filter" type="search" placeholder="например: timer, deploy, проверка" autocomplete="off">'
        + '<p class="sw-note">Группы: таймер · админ-операция · уведомление · страж · помощник · скрипт · тест. '
          'Выключить можно только строки с кнопкой; остальные не имеют выключателя.</p>'
        + '<p id="scripts-empty" class="sw-note" hidden>ничего не найдено</p>'
        + "".join(script_sections)
        + '<script>\n'
        + '(function(){\n'
        + '  var state = __STATE__;\n'
        + '  var statusEl = document.getElementById("scripts-status");\n'
        + '  var pending = false;\n'
        + '  function setStatus(text){ if (statusEl) statusEl.textContent = text; }\n'
        + '  function paint(){\n'
        + '    var buttons = document.querySelectorAll("[data-switch]");\n'
        + '    for (var i = 0; i < buttons.length; i++) {\n'
        + '      var b = buttons[i]; var id = b.getAttribute("data-switch");\n'
        + '      var on = state[id] !== false;\n'
        + '      b.textContent = on ? "вкл" : "выкл";\n'
        + '      b.setAttribute("aria-pressed", on ? "true" : "false");\n'
        + '      b.classList.toggle("off", !on);\n'
        + '      if (b.getAttribute("data-title")) {\n'
        + '        b.setAttribute("aria-label", "Выключатель: " + b.getAttribute("data-title") + " — " + (on ? "включён" : "выключен"));\n'
        + '      }\n'
        + '    }\n'
        + '  }\n'
        + '  document.addEventListener("click", function(ev){\n'
        + '    var btn = ev.target && ev.target.closest ? ev.target.closest("[data-switch]") : null;\n'
        + '    if (!btn || pending) return;\n'
        + '    var id = btn.getAttribute("data-switch");\n'
        + '    var next = state[id] === false;\n'
        + '    var old = state[id];\n'
        + '    pending = true; btn.disabled = true;\n'
        + '    var same = document.querySelectorAll("[data-switch=" + JSON.stringify(id) + "]");\n'
        + '    for (var k = 0; k < same.length; k++) same[k].disabled = true;\n'
        + '    state[id] = next; paint(); setStatus("сохраняю…");\n'
        + '    if (statusEl) statusEl.setAttribute("aria-busy", "true");\n'
        + '    function done(){ pending = false; for (var k = 0; k < same.length; k++) same[k].disabled = false; if (statusEl) statusEl.removeAttribute("aria-busy"); }\n'
        + '    fetch("/scripts/toggle", {method:"POST", credentials:"same-origin",\n'
        + '      headers:{"content-type":"application/json","x-stratum-scripts":"1"},\n'
        + '      body: JSON.stringify({id:id, enabled:next})})\n'
        + '      .then(function(r){ return r.json().then(function(j){ if (!r.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); })\n'
        + '      .then(function(j){ state = j.state || state; paint(); done(); setStatus("сохранено: " + id + (next ? " включён" : " выключен")); })\n'
        + '      .catch(function(e){ state[id] = old; paint(); done(); setStatus("ошибка: " + e.message); });\n'
        + '  });\n'
        + '  var filter = document.getElementById("scripts-filter");\n'
        + '  if (filter) filter.addEventListener("input", function(){\n'
        + '    var q = filter.value.toLowerCase();\n'
        + '    var rows = document.querySelectorAll("table.sw-table tbody tr[data-group], table.sw-table tbody tr[data-switch-row]");\n'
        + '    var visible = 0;\n'
        + '    for (var i = 0; i < rows.length; i++) {\n'
        + '      var row = rows[i];\n'
        + '      var show = !q || row.textContent.toLowerCase().indexOf(q) !== -1;\n'
        + '      row.style.display = show ? "" : "none";\n'
        + '      if (show) visible++;\n'
        + '    }\n'
        + '    var groups = document.querySelectorAll("section.sw-group");\n'
        + '    for (var g = 0; g < groups.length; g++) {\n'
        + '      var visibleInGroup = groups[g].querySelector("tbody tr[data-group]:not([style*=none])");\n'
        + '      groups[g].style.display = visibleInGroup ? "" : "none";\n'
        + '    }\n'
        + '    var empty = document.getElementById("scripts-empty");\n'
        + '    if (empty) empty.hidden = visible > 0;\n'
        + '  });\n'
        + '  fetch("/scripts/state", {cache:"no-store", credentials:"same-origin"})\n'
        + '    .then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })\n'
        + '    .then(function(j){ state = j.state || {}; paint(); setStatus("состояние с сервера"); })\n'
        + '    .catch(function(e){ setStatus("нет связи — состояние на момент сборки (" + e.message + ")"); });\n'
        + '})();\n'
        + '</script>'
    ).replace("__STATE__", json.dumps(state, ensure_ascii=False).replace("</", "<\\/"))

    style = (
        '<style>\n'
        '.sw-meta { font:12px/1.6 ui-monospace,Consolas,monospace; color:var(--muted); }\n'
        '.sw-note { font:12px/1.6 ui-monospace,Consolas,monospace; color:var(--muted); }\n'
        '.sw-table { width:100%; border-collapse:collapse; font:12px/1.5 ui-monospace,Consolas,monospace; }\n'
        '.sw-table th, .sw-table td { text-align:left; vertical-align:top; padding:5px 7px; border-bottom:1px solid var(--line); }\n'
        '.sw-table code { color:var(--ink); }\n'
        '.sw-scroll { overflow-x:auto; margin-bottom:14px; }\n'
        '.sw-count { color:var(--muted); font-weight:400; }\n'
        '.sw-btn { font:11px/1.4 ui-monospace,Consolas,monospace; min-height:44px; min-width:44px; padding:8px 10px; border:1px solid var(--accent); background:var(--accent); color:#fff; cursor:pointer; }\n'
        '.sw-btn.off { background:transparent; color:var(--muted); border-color:var(--line); }\n'
        '.sw-btn:focus-visible, .sw-filter:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n'
        '.sw-locked { color:var(--muted); }\n'
        '.sw-filter-label { display:block; font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); margin-top:8px; }\n'
        '.sw-filter { width:100%; box-sizing:border-box; font:12px/1.5 ui-monospace,Consolas,monospace; padding:6px 8px; margin:4px 0 12px; border:1px solid var(--line); }\n'
        '.sw-btn[disabled] { opacity:.6; cursor:wait; }\n'
        '</style>\n'
    )
    body = style + body
    return shell("Скрипты", "все файлы scripts/ · выключатели операционных", body, "scripts.html")
