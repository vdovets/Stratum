"""Страницы «Тесты журнала» и «Находки»: план, прогресс, что нашли и исправили.

Источники: journal/test-plan.json, journal/test-status.json,
journal/test-findings.json. Страницы статические; статусы обновляет
scripts/journal-check.mjs, после чего портал пересобирается.
"""
import html
import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
PLAN = os.path.join(REPO, 'journal', 'test-plan.json')
STATUS = os.path.join(REPO, 'journal', 'test-status.json')
FINDINGS = os.path.join(REPO, 'journal', 'test-findings.json')

ICON = {'pass': '✅', 'fail': '❌', 'todo': '○', 'stale': '⏳'}
MODE = {'auto': 'авто', 'playwright': 'браузер', 'manual': 'руками'}


def read_json(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def progress(pass_n, fail_n, todo_n, total, stale_n=0):
    pct = (pass_n / total * 100) if total else 0
    final = '✅ прогон закрыт' if pass_n == total else f'осталось {total - pass_n}'
    stale = f' · ⏳ не проверялось сейчас {stale_n}' if stale_n else ''
    return (f'<div class="progress"><div class="pnum"><b>{pass_n}</b> / {total}</div>'
            f'<div class="pmid"><div class="bar"><span style="width:{pct:.1f}%"></span></div>'
            f'<div class="pmeta">✅ пройдено {pass_n} · ❌ провалено {fail_n} · '
            f'○ не проверено {todo_n}{stale}</div></div>'
            f'<div class="pfinal">{final}</div></div>')


def status_of(statuses, tid):
    value = statuses.get(tid) or {}
    st = value.get('status', 'todo')
    if st not in ICON:
        st = 'todo'
    return st, value.get('note', '')


def tests_html(plan, statuses):
    out = []
    for group in plan.get('groups', []):
        rows = []
        for test in group.get('tests', []):
            st, note = status_of(statuses, test['id'])
            value = statuses.get(test['id']) or {}
            stale = bool(value.get('stale'))
            shown_state = 'stale' if stale else st
            stale_note = ''
            if stale:
                reason = str(value.get('skipNote') or '')
                stale_note = 'в этом прогоне не проверялось' + (': ' + reason if reason else '')
            shown = note
            if stale_note:
                shown = (note + ' · ' + stale_note) if note else stale_note
            note_html = f'<div class="note">{html.escape(shown)}</div>' if shown else ''
            mode = MODE.get(test.get('mode', 'auto'), test.get('mode', ''))
            rows.append(
                f'<tr class="{shown_state}"><td class="s">{ICON[shown_state]}</td>'
                f'<td><code>{html.escape(test["id"])}</code>'
                f'<div class="mode">{html.escape(mode)}</div>{note_html}</td>'
                f'<td><div class="steps"><b>{html.escape(test["title"])}</b><br>'
                f'{html.escape(test.get("steps", ""))}</div>'
                f'<div class="exp">{html.escape(test.get("expect", ""))}</div></td>'
                f'<td></td></tr>')
        out.append(
            f'<h3 id="g-{html.escape(group["code"])}">{html.escape(group["code"])}. '
            f'{html.escape(group["title"])}</h3>'
            '<table class="tests"><tr><th></th><th>ID</th><th>шаги · ожидаемо</th><th></th></tr>'
            + ''.join(rows) + '</table>')
    return ''.join(out)


def page(plan, status, findings, shell):
    tests = [t for g in plan.get('groups', []) for t in g.get('tests', [])]
    entries = [status.get('tests', {}).get(t['id']) or {} for t in tests]
    fresh = [e for e in entries if not e.get('stale')]
    pass_n = sum(1 for e in fresh if e.get('status') == 'pass')
    fail_n = sum(1 for e in fresh if e.get('status') == 'fail')
    stale_n = len(entries) - len(fresh)
    todo_n = len(fresh) - pass_n - fail_n
    open_findings = [x for x in findings.get('items', []) if x.get('status') == 'open']
    meta = (f'прогон {status.get("run", "—")} · обновлено {status.get("updated", "—")} · '
            f'открытых находок {len(open_findings)}'
            + (f' · не проверялось сейчас: {stale_n}' if stale_n else ''))
    body = f"""
<p class="lead">Полигон журнала: доступность, ссылки, двуязычие, счётчик,
безопасность, мобильный вид и редакция. Автотесты — <code>scripts/journal-check.mjs</code>,
браузерные — в контейнере Playwright, ручные — по чек-листу.</p>
{progress(pass_n, fail_n, todo_n, len(tests), stale_n)}
<p class="meta">{html.escape(meta)}</p>
<p><a href="journal-findings.html">что нашли и исправили →</a></p>
{tests_html(plan, status.get('tests', {}))}
"""
    return shell('Тесты журнала', 'план, прогресс и браузерные проверки', body, 'journal-tests.html')


def findings_page(findings, shell):
    items = findings.get('items', [])
    rows = []
    for item in sorted(items, key=lambda x: x.get('found', ''), reverse=True):
        st = item.get('status', 'open')
        label = 'открыто' if st == 'open' else 'исправлено'
        when = item.get('fixed') or item.get('found') or ''
        rows.append(
            f'<tr class="{ "pass" if st != "open" else "fail" }">'
            f'<td class="s">{ "✅" if st != "open" else "❌" }</td>'
            f'<td><code>{html.escape(item.get("id", ""))}</code><div class="note">{html.escape(label)}</div></td>'
            f'<td><b>{html.escape(item.get("title", ""))}</b><br>'
            f'<span class="muted">ждали: {html.escape(str(item.get("expected", "")))}</span><br>'
            f'<span class="muted">получили: {html.escape(str(item.get("got", "")))}</span></td>'
            f'<td class="d">{html.escape(str(when))}</td></tr>')
    body = f"""
<p class="lead">Что нашли на полигоне журнала и что с этим сделали. Открытая
находка означает, что проверка ещё красная; исправленная — что повторный
прогон прошёл.</p>
<table class="tests"><tr><th></th><th>ID</th><th>находка</th><th>когда</th></tr>
{''.join(rows) if rows else '<tr><td colspan="4" class="muted">Пока пусто.</td></tr>'}
</table>
<p><a href="journal-tests.html">← к плану тестов</a></p>
"""
    return shell('Находки журнала', 'что нашли и исправили', body, 'journal-findings.html')
