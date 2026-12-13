#!/usr/bin/env python3
"""Страница «Релизы» портала core.offlinenet.io.

Источник — `docs/portal/releases.json`: снимок тегов `<проект>-v<версия>` вместе
с датой, коммитом и первым пунктом раздела CHANGELOG (что в релизе). Снимок
собирает `scripts/releases.mjs --write` в дереве с git; сборка портала на хосте
git не видит, поэтому читает готовый файл, а CI падает, если снимок разошёлся
с тегами (`node scripts/releases.mjs --check`).

Страница статическая и честная: нет файла или нет тегов — пишет это словами,
а не рисует пустую таблицу.
"""
import html
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.environ.get('RELEASES_SNAPSHOT', os.path.join(HERE, 'releases.json'))
LIMIT = 120

LEAD = ('<p class=lead>Релизы контура: версия, тег, дата и коммит, с которого собран '
        'прод, плюс первая строка раздела CHANGELOG — что в этом релизе. Релиз без '
        'тега не считается выложенным (<code>AGENTS.md</code> §«Теги релизов»). '
        'Список собирается из git-тегов скриптом <code>scripts/releases.mjs</code>; '
        'страница читает снимок <code>releases.json</code>, CI сверяет его с тегами.</p>')


def _rows():
    """Строки снимка или None, если файла нет."""
    try:
        with open(SOURCE, encoding='utf-8') as fh:
            data = json.load(fh)
    except FileNotFoundError:
        return None
    except Exception:
        return []
    if not isinstance(data, dict):
        return []
    rows = data.get('releases')
    return rows if isinstance(rows, list) else []


def _cell(value):
    return html.escape(str(value if value is not None else ''))


def page(shell):
    rows = _rows()
    if rows is None:
        body = LEAD + ('<p class=lead>Снимок релизов ещё не собран: нет '
                       '<code>docs/portal/releases.json</code>. Соберите '
                       '<code>node scripts/releases.mjs --write</code>.</p>')
        return shell('Релизы', 'релизы контура: версия, тег, дата, коммит, состав', body, 'releases.html')

    if not rows:
        body = LEAD + ('<p class=note>Тегов релизов пока нет — значит, и выложенных '
                       'релизов нет. Первый тег поставит деплой после зелёного '
                       '<code>/health</code>.</p>')
        return shell('Релизы', 'релизы контура: версия, тег, дата, коммит, состав', body, 'releases.html')

    items = []
    for row in rows[:LIMIT]:
        if not isinstance(row, dict):
            continue
        summary = _cell(row.get('summary') or '—')
        items.append(
            '<tr>'
            f'<td>{_cell(row.get("project"))}</td>'
            f'<td>{_cell(row.get("version"))}</td>'
            f'<td class=d>{_cell(row.get("date"))}</td>'
            f'<td><code>{_cell(row.get("tag"))}</code> <span class=sub>{_cell(row.get("commit"))}</span></td>'
            f'<td>{summary}</td>'
            '</tr>'
        )
    shown = min(len(rows), LIMIT)
    newer = len(rows) - shown
    extra = f', ещё {newer} в снимке' if newer else ''
    note = (f'<p class=note>Всего релизов: {len(rows)}; в таблице — последние '
            f'{shown}{extra}. Снимок собран из git-тегов; CI падает, если он '
            'разошёлся с тегами.</p>')
    table = (
        '<table class=grid><thead><tr><th>Проект</th><th>Версия</th><th>Дата</th>'
        '<th>Тег и коммит</th><th>Что в релизе</th></tr></thead><tbody>'
        + ''.join(items)
        + '</tbody></table>'
    )
    body = LEAD + table + note
    return shell('Релизы', 'релизы контура: версия, тег, дата, коммит, состав', body, 'releases.html')
