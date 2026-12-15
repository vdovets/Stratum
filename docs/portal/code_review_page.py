#!/usr/bin/env python3
"""Страница «Реестр кода» портала: галки наших тестов и внешнего ревьюера.

Источник — docs/portal/code-review.json. Это не обещание качества: ✅ значит
только «наш тест прошёл» / «ревьюер не нашёл замечаний», — значит «не проверено».
Страница только читает снимок; обновляет его scripts/code-review-loop.mjs.
"""
import html
import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'code-review.json')
MARK = {'pass': '✅', 'fail': '❌', 'findings': '⚠️', 'pending': '—'}
REQUIRED = 2


def _mark(value, streak):
    if value == 'pass' and int(streak or 0) >= REQUIRED:
        return '✅'
    if value == 'pass':
        return '◐'
    return MARK.get(value, '—')


def _row(row):
    tests = _mark(row.get('tests'), row.get('testsStreak'))
    review = _mark(row.get('review'), row.get('reviewStreak'))
    polygon = _mark(row.get('polygon'), row.get('polygonStreak'))
    note = html.escape(str(row.get('reviewNote') or ''))
    summary = html.escape(str(row.get('testsSummary') or ''))
    return (
        '<tr>'
        f'<td><code>{html.escape(str(row.get("id") or ""))}</code></td>'
        f'<td>{html.escape(str(row.get("title") or ""))} {html.escape(str(row.get("version") or ""))}</td>'
        f'<td title="{summary}">{tests}</td>'
        f'<td title="{note}">{review}</td>'
        f'<td title="{html.escape(str(row.get("polygonNote") or ""))}">{polygon}</td>'
        f'<td>{html.escape(str(row.get("testsAt") or "—"))}</td>'
        '</tr>'
    )


def page(shell):
    try:
        with open(SOURCE, encoding='utf-8') as fh:
            data = json.load(fh)
        rows = data.get('modules') or []
    except (OSError, ValueError):
        rows = []
    lead = (
        '<p class=lead>Реестр кода: для каждого модуля — галка наших тестов, галка '
        'внешнего ревьюера и галка теста на полигоне. ✅ — тест прошёл / ревьюер замечаний не нашёл; '
        '❌ — падение/блокер; ⚠️ — ревьюер нашёл замечания; — — ещё не проверялось; '
        '◐ — одна зелёная проверка, нужен повтор (✅ только после двух подряд). '
        'Третья галка — локальный DSH на ноутбуке. Это не доказательство качества, а видимый статус; обновление — '
        '<code>scripts/code-review-loop.mjs</code>.</p>'
    )
    if not rows:
        body = lead + '<div class="note">Снимка реестра пока нет: <code>docs/portal/code-review.json</code>.</div>'
    else:
        table = ''.join(_row(row) for row in rows)
        body = lead + (
            '<div class=meta>обновлено: ' + html.escape(str(data.get('updated') or '—')) + '</div>'
            '<table><thead><tr><th scope="col">модуль</th><th scope="col">имя</th><th scope="col">наши тесты</th><th scope="col">ревьюер</th><th scope="col">полигон</th><th scope="col">дата тестов</th></tr></thead><tbody>'
            + table + '</tbody></table>'
        )
    return shell('Реестр кода', 'наши тесты и внешний ревьюер — галками', body, 'code-review.html')
