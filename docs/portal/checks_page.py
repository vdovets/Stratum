#!/usr/bin/env python3
"""Страницы слоя L5: «Тесты сервера» и «Тесты безопасности».

Источники, а не копии:
  • состав проверок — docs/server-test-plan.md и docs/security-test-plan.md;
  • статусы — docs/portal/server-status.json и docs/portal/security-status.json
    (их правит агент после прогона; страница статическая).

Формат тот же, что у карты бота: шапка прогресса, легенда, чипы по блокам,
чек-лист «ID · шаги · ожидаемо» и финальная галка при 100 %.
"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))

ICON = {'pass': '✅', 'fail': '❌', 'todo': '○'}
ID_RE = re.compile(r'^\|\s*([A-Z]{1,4}-\d+(?:\.\d+)?)\s*\|')
SECTION_RE = re.compile(r'^## ([A-Za-z0-9-]+)\. ([^\n]+)\n(.*?)(?=^## |\Z)', re.S | re.M)


def parse_plan(path):
    """Вернуть [(код, заголовок, [(ID, шаги, ожидаемо)])] строго в порядке файла."""
    text = open(path, encoding='utf-8').read()
    sections = []
    for match in SECTION_RE.finditer(text):
        code, title, body = match.group(1), match.group(2).strip(), match.group(3)
        rows = []
        for line in body.splitlines():
            if not ID_RE.match(line):
                continue
            cells = [c.strip() for c in line.strip().strip('|').split('|')]
            if len(cells) < 3:
                continue
            rows.append((cells[0], cells[1], cells[2]))
        if rows:
            sections.append((code, title, rows))
    return sections


def load_status(path):
    try:
        raw = json.load(open(path, encoding='utf-8'))
    except (OSError, ValueError):
        raw = {}
    out = {}
    for key, value in raw.items():
        if key.startswith('_'):
            continue
        if isinstance(value, str):
            out[key] = {'status': value}
        elif isinstance(value, dict):
            out[key] = value
    return out


def norm_status(value):
    st = (value or {}).get('status', 'todo')
    return st if st in ICON else 'todo'


def progress_block(sections, statuses):
    total = sum(len(rows) for _, _, rows in sections)
    counts = {'pass': 0, 'fail': 0, 'todo': 0}
    for _, _, rows in sections:
        for tid, _, _ in rows:
            counts[norm_status(statuses.get(tid))] += 1
    done = counts['pass'] + counts['fail']
    pct = (counts['pass'] / total * 100) if total else 0
    final = '✅ прогон закрыт' if counts['pass'] == total else f'осталось {total - counts["pass"]}'
    return f"""
<div class="progress">
  <div class="pnum"><b>{counts['pass']}</b> / {total}</div>
  <div class="pmid">
    <div class="bar"><span style="width:{pct:.1f}%"></span></div>
    <div class="pmeta">✅ пройдено {counts['pass']} · ❌ провалено {counts['fail']} ·
      ○ не проверено {counts['todo']} · проверено {done} из {total}</div>
  </div>
  <div class="pfinal">{final}</div>
</div>"""


def legend(sections, statuses):
    out = ['<p class="legend"><span class="lg pass">✅ пройден</span>'
           '<span class="lg fail">❌ провален — есть баг</span>'
           '<span class="lg todo">○ не проверен</span>'
           f'<span class="lg muted">всего {sum(len(r) for _, _, r in sections)} проверок</span></p>',
           '<div class="toc-chips">']
    for code, _, rows in sections:
        passed = sum(1 for tid, _, _ in rows if norm_status(statuses.get(tid)) == 'pass')
        out.append(f'<a class="chip" href="#g-{code}">{code} · {passed}/{len(rows)}</a>')
    out.append('</div>')
    return ''.join(out)


def tests_html(sections, statuses):
    out = []
    for code, title, rows in sections:
        passed = sum(1 for tid, _, _ in rows if norm_status(statuses.get(tid)) == 'pass')
        out.append(f'<h3 id="g-{code}">{html.escape(code)}. {html.escape(title)} '
                   f'<span class="gcount">{passed}/{len(rows)}</span></h3>')
        body = []
        for tid, steps, expected in rows:
            st = norm_status(statuses.get(tid))
            note = (statuses.get(tid) or {}).get('note', '')
            note_html = f'<div class="note">{html.escape(str(note))}</div>' if note else ''
            body.append(
                f'<tr class="{st}"><td class=s>{ICON[st]}</td>'
                f'<td><code>{tid}</code>{note_html}</td>'
                f'<td><div class=steps>{html.escape(steps)}</div>'
                f'<div class=exp>{html.escape(expected)}</div></td></tr>')
        out.append('<table class="tests"><tr><th></th><th>ID</th><th>шаги · ожидаемо</th></tr>'
                   + ''.join(body) + '</table>')
    return ''.join(out)


def page(plan_path, status_path, title, subtitle, active, intro, shell):
    sections = parse_plan(plan_path)
    statuses = load_status(status_path)
    total = sum(len(rows) for _, _, rows in sections)
    body = f"""
{progress_block(sections, statuses)}
<p class=lead>{intro}</p>
{legend(sections, statuses)}
{tests_html(sections, statuses)}
<p class=muted>Состав проверок — <code>{html.escape(os.path.relpath(plan_path, REPO))}</code>,
статусы — <code>{html.escape(os.path.relpath(status_path, REPO))}</code>.
Пока проверка не отмечена, она считается непройденной; «финальная галка» появляется
только при {total} из {total} ✅.</p>
"""
    return shell(title, subtitle, body, active)


SERVER_PLAN = os.path.join(REPO, 'docs', 'server-test-plan.md')
SERVER_STATUS = os.path.join(ROOT, 'server-status.json')
SECURITY_PLAN = os.path.join(REPO, 'docs', 'security-test-plan.md')
SECURITY_STATUS = os.path.join(ROOT, 'security-status.json')


def server_page(shell):
    return page(
        SERVER_PLAN, SERVER_STATUS,
        'Тесты сервера', 'слой L5 · контейнеры, бэкапы, сертификаты, ресурсы',
        'server-tests.html',
        'Проверки сервера: живы ли стеки и контейнеры, свежие ли бэкапы, не истекают ли '
        'сертификаты, хватает ли диска и памяти, молчат ли мониторы. Каждая проверка — '
        'короткий шаг с точным ожиданием; статусы ставит агент после прогона.',
        shell)


def security_page(shell):
    return page(
        SECURITY_PLAN, SECURITY_STATUS,
        'Тесты безопасности', 'слой L5 · доступы, секреты, approvals, портал',
        'security-tests.html',
        'Проверки безопасности: кто может писать боту и что ему позволено, не утекают ли '
        'секреты в логи и git, работают ли таймауты подтверждений и одноразовость '
        'веб-токена, закрыт ли доступ к порталу и NPM.',
        shell)
