#!/usr/bin/env python3
"""Страница «Выкладки» портала core.offlinenet.io.

Источник — журнал на хосте `/opt/stacks/journal/deploys.jsonl`, вне git: строки
пишут только деплой-скрипты (`scripts/deploy-journal.sh`), по строке на выкладку.
Страница статическая и честная: нет файла — пишет «журнал пуст», а не рисует ноль.
С 13.12 журнал разрезан по целям (портал, сайт, мост), чтобы при росте не листать
общую простыню.
"""
import html
import json
import os
from datetime import datetime, timezone, timedelta

JOURNAL = os.environ.get('DEPLOY_JOURNAL', '/opt/stacks/journal/deploys.jsonl')
MSK = timezone(timedelta(hours=3))
LIMIT = 20  # на раздел, не на всю страницу

TARGETS = (
    ('portal', 'Портал'),
    ('spiral-site', 'Сайт Spiral'),
    ('tgbridge', 'Мост Telegram'),
)
TARGET = dict(TARGETS)
ICON = {'ok': '✅', 'failed': '❌'}

LEAD = ('<p class=lead>Реестр выкладок контура: что выложено, из какого коммита, что '
        'считать страницами, где бэкап и чем кончилось. Строки пишут только '
        'деплой-скрипты — <code>scripts/deploy-journal.sh</code>; журнал лежит вне git '
        '(данные прогонов, а не решение), каталог 0750, файл ротируется по размеру.</p>')


def _rows():
    try:
        with open(JOURNAL, encoding='utf-8') as fh:
            lines = [line for line in fh if line.strip()]
    except FileNotFoundError:
        return None
    except Exception:
        return []
    out = []
    for line in lines:
        try:
            row = json.loads(line)
        except Exception:
            continue
        if isinstance(row, dict):
            out.append(row)
    return out


def _when(iso):
    if not iso:
        return '—'
    try:
        stamp = datetime.fromisoformat(str(iso).replace('Z', '+00:00'))
        return stamp.astimezone(MSK).strftime('%Y-%m-%d %H:%M')
    except Exception:
        return html.escape(str(iso).replace('T', ' ')[:16])


def _table(rows):
    body = []
    for row in reversed(rows):
        result = str(row.get('result', ''))
        files = row.get('files')
        backup = row.get('backup') or '—'
        session = row.get('session') or '—'
        body.append(
            '<tr>'
            f'<td class=d>{_when(row.get("ts"))}</td>'
            f'<td>{html.escape(str(row.get("version", "—")))}</td>'
            f'<td><code>{html.escape(str(row.get("commit", "—")))}</code></td>'
            f'<td class=d>{html.escape(str(files)) if files is not None else "—"}</td>'
            f'<td>{ICON.get(result, "○")} {html.escape(result)}</td>'
            f'<td class=d><code>{html.escape(str(backup))}</code></td>'
            f'<td class=d><code>{html.escape(str(session))}</code></td>'
            '</tr>')
    return (
        '<table class=tests><thead><tr><th scope="col">Когда (МСК)</th>'
        '<th scope="col">Версия</th><th scope="col">Коммит</th>'
        '<th scope="col">Файлов</th><th scope="col">Итог</th><th scope="col">Бэкап</th>'
        '<th scope="col">Сессия</th></tr></thead><tbody>'
        + ''.join(body) + '</tbody></table>')


def page(shell):
    rows = _rows()
    if rows is None:
        note = ('<div class=note><b>Журнал ещё не создан.</b> Первая запись появится '
                'после первой выкладки; каталог и файл создаёт деплой-скрипт.</div>')
        body = LEAD + note
        return shell('Выкладки', 'что выложено и чем кончилось', body, 'deploy.html')
    if not rows:
        note = ('<div class=note><b>Журнал пуст.</b> Файл есть, но записей нет — '
                'выкладок ещё не было или журнал только заведён.</div>')
        body = LEAD + note
        return shell('Выкладки', 'что выложено и чем кончилось', body, 'deploy.html')

    # Не «последние 50 всего»: при потоке выкладок моста портал выпадал бы из
    # среза. Берём до 20 последних на каждый раздел.
    known = set()
    tail = []
    for target, _label in TARGETS:
        known.add(target)
        tail.extend([row for row in rows if str(row.get('target')) == target][-LIMIT:])
    tail.extend([row for row in rows if str(row.get('target')) not in known][-LIMIT:])
    sections = []
    # known уже собран выше (цели разделов + прочие).
    for target, label in TARGETS:
        part = [row for row in tail if str(row.get('target')) == target]
        known.add(target)
        if not part:
            continue
        sections.append(f'<h2>{label}</h2>' + _table(part))
    other = [row for row in tail if str(row.get('target')) not in known]
    if other:
        sections.append('<h2>Другое</h2>' + _table(other))

    hint = ('<p class=hint>Показаны последние до %d записей на раздел (всего %d): '
            'портал, сайт, мост. «Файлов» — файлы, которые деплой посчитал в каталоге '
            'после выкладки; это счёт по файлам, а не число страниц <code>PAGES</code>.</p>'
            % (LIMIT, len(rows)))
    body = LEAD + hint + ''.join(sections)
    return shell('Выкладки', 'что выложено и чем кончилось', body, 'deploy.html')
