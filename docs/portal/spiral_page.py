#!/usr/bin/env python3
"""Страница «Спираль» портала core.offlinenet.io.

Источник текста — docs/portal/spiral.md (тот же текст читается в GitHub).
Живые данные — docs/spiral/state.json, журнал инцидентов и docs/improvements.json.
Схема — docs/portal/spiral.svg. Без JS: всё считается при сборке.
"""
import os
import re
import json
import html

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
SOURCE = os.path.join(ROOT, 'spiral.md')
STATE = os.path.join(REPO, 'docs', 'spiral', 'state.json')
INCIDENTS = os.path.join(REPO, 'docs', 'spiral', 'incidents')
IMPROVEMENTS = os.path.join(REPO, 'docs', 'improvements.json')

STAGES = {
    'S0': 'запись', 'S1': 'покрытие', 'S2': 'уроки',
    'S3': 'автономия A', 'S4': 'настройка', 'S5': 'ОС',
}
STATUS = {
    'new': 'ждёт', 'accepted': 'принято', 'fixed': 'сделано',
    'wontfix': 'не чиним', 'rolled_back': 'откатано',
}
DECISIONS = [
    ('cadence', 'Ритм'),
    ('mailbox', 'Почта'),
    ('autonomy', 'Автономия'),
    ('calibration', 'Калибровка'),
    ('page', 'Страница'),
    ('deploy', 'Деплой'),
    ('plugin', 'Плагин-страж'),
]


def _load(path, default):
    try:
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def _short(value):
    text = str(value or '').replace('T', ' ')
    for tail in ('+03:00', 'Z', '+00:00'):
        text = text.replace(tail, '')
    match = re.match(r'(\d{4})-(\d{2})-(\d{2})', text.strip())
    return f'{match.group(3)}.{match.group(2)}.{match.group(1)}' if match else (text.strip() or '—')


def _incidents():
    rows = []
    try:
        names = sorted(os.listdir(INCIDENTS), reverse=True)
    except OSError:
        return rows
    for name in names:
        if not name.endswith('.jsonl'):
            continue
        try:
            with open(os.path.join(INCIDENTS, name), encoding='utf-8') as fh:
                for line in fh:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        rows.append(json.loads(line))
                    except ValueError:
                        continue
        except OSError:
            continue
    rows.sort(key=lambda row: str(row.get('at') or ''), reverse=True)
    return rows


def _figure():
    try:
        with open(os.path.join(ROOT, 'spiral.svg'), encoding='utf-8') as fh:
            # На телефоне схема не сжимается до нечитаемого: min-width даёт
            # горизонтальную прокрутку вместо масштабирования текста в 4 px.
            return ('<div class=figure style="overflow-x:auto">'
                    f'<div style="min-width:760px">{fh.read()}</div></div>')
    except OSError:
        return ''


def _metrics(state):
    metrics = state.get('metrics') or {}
    baseline = state.get('baseline') or {}
    pairs = [
        ('Стадия', f"{state.get('stage', '—')} — {STAGES.get(state.get('stage'), '—')}"),
        ('Правил в реестре', baseline.get('rules', '—')),
        ('Скиллов', baseline.get('skills', '—')),
        ('Карточек в журнале', metrics.get('incidents_total', '—')),
        ('Открытых карточек', metrics.get('incidents_new', '—')),
        ('Повторяемость', metrics.get('repeat_rate') if metrics.get('repeat_rate') is not None else '—'),
        ('Медиана закрытия, дней', metrics.get('median_close_days') if metrics.get('median_close_days') is not None else '—'),
        ('Покрытие стражей', f"{metrics.get('guarded')}/{metrics.get('sessions')}" if metrics.get('guarded') is not None else '—'),
        ('Стоимость, токены', metrics.get('cost_tokens') if metrics.get('cost_tokens') is not None else '—'),
    ]
    rows = ''.join(f'<tr><th scope="row">{html.escape(str(k))}</th>'
                   f'<td class=d>{html.escape(str(v))}</td></tr>' for k, v in pairs)
    return ('<table><thead><tr><th scope="col">метрика</th><th scope="col">значение</th></tr></thead>'
            f'<tbody>{rows}</tbody></table>')


def _decisions(state):
    decisions = state.get('decisions') or {}
    rows = []
    for key, label in DECISIONS:
        value = decisions.get(key)
        shown = str(value) if value else ''
        cell = html.escape(shown) if shown else '<span class=chip>ждёт решения</span>'
        rows.append(f'<tr><td>{label}</td><td class=d>{cell}</td></tr>')
    # Шапка настоящая (thead), иначе build.semantic_tables примет первую строку
    # «ключ–значение» за заголовок и нарисует «Ритм» шапкой таблицы.
    return ('<table><thead><tr><th scope="col">решение</th>'
            '<th scope="col">статус</th></tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table>')


def _incidents_table(items):
    if not items:
        return '<p class=meta>карточек пока нет</p>'
    rows = []
    for item in items[:10]:
        severity = f"{item.get('severity', '—')} · {item.get('class', '—')}"
        rows.append(
            f'<tr><td class=d><code>{html.escape(str(item.get("id") or ""))}</code></td>'
            f'<td class=d>{html.escape(_short(item.get("at")))}</td>'
            f'<td class=d>{html.escape(severity)}</td>'
            f'<td>{html.escape(str(item.get("title") or ""))}</td>'
            f'<td class=d>{html.escape(STATUS.get(item.get("status"), str(item.get("status") or "—")))}</td></tr>')
    return ('<table><thead><tr><th scope="col">ID</th><th scope="col">дата</th>'
            '<th scope="col">класс</th><th scope="col">что</th>'
            '<th scope="col">статус</th></tr></thead><tbody>'
            + ''.join(rows) + '</tbody></table>')


def _improvements(items):
    rows = [item for item in (items.get('items') or [])
            if isinstance(item, dict) and item.get('area') == 'Спираль']
    if not rows:
        return '<p class=meta>предложений Спирали пока нет — появятся после первого Витока</p>'
    lines = ''.join(
        f'<tr><td class=d><code>{html.escape(str(i.get("id") or ""))}</code></td>'
        f'<td>{html.escape(str(i.get("title") or ""))}</td>'
        f'<td class=d>{html.escape(STATUS.get(i.get("status"), str(i.get("status") or "—")))}</td></tr>'
        for i in rows)
    return ('<table><thead><tr><th scope="col">ID</th><th scope="col">что</th>'
            '<th scope="col">статус</th></tr></thead><tbody>'
            + lines + '</tbody></table>')


def page(shell):
    state = _load(STATE, {})
    registry = _load(IMPROVEMENTS, {'items': []})
    incidents = _incidents()
    stage = state.get('stage', 'S0')
    stage_label = STAGES.get(stage, '—')
    next_run = state.get('next') or {}
    last = (state.get('runs') or [{}])[-1]
    last_at = _short(last.get('at')) if last.get('at') else 'ещё не было'
    next_at = _short(next_run.get('loop')) if next_run.get('loop') else 'не поставлено'

    text = open(SOURCE, encoding='utf-8').read()
    body_html, toc = md.render(text)

    body = (
        '<p class=lead>Система, в которой сессия заканчивается не только отчётом, '
        'но и уроком: цель и план задают рамку, три стража проверяют логику, '
        'направление и процесс, а недельный Виток превращает инциденты в правила, '
        'проверки и скиллы. Круг замыкается: следующая сессия начинает с того, '
        'чему научилась предыдущая. Стадию двигает владелец.</p>'
        + f'<div class=note><b>Стадия:</b> {html.escape(stage)} — {html.escape(stage_label)}'
          f' · <b>последний Виток:</b> {html.escape(last_at)}'
          f' · <b>следующий:</b> {html.escape(next_at)}'
          f' · <b>карточек:</b> {len(incidents)}</div>'
        + _figure()
        + toc
        + '<div class=guide>' + body_html + '</div>'
        + '<h2>Метрики</h2>' + _metrics(state)
        + '<h2>Последние инциденты</h2>' + _incidents_table(incidents)
        + '<h2>Решения владельца</h2>' + _decisions(state)
        + '<h2>Предложения Спирали</h2>' + _improvements(registry)
        + '<p class=meta>Описание — '
          '<a href="https://github.com/vdovets/Stratum/blob/main/docs/spiral/README.md">README.md</a>'
          ' · протокол — '
          '<a href="https://github.com/vdovets/Stratum/blob/main/docs/spiral/protocol.md">protocol.md</a>'
          ' · устав — '
          '<a href="https://github.com/vdovets/Stratum/blob/main/docs/spiral/charter.md">charter.md</a>'
          ' · задание — '
          '<a href="https://github.com/vdovets/Stratum/blob/main/docs/spiral/prompt.md">prompt.md</a>'
          ' · журнал — '
          '<a href="https://github.com/vdovets/Stratum/tree/main/docs/spiral/incidents">incidents/</a></p>'
    )
    return shell('Спираль', 'стражи сессии · журнал · виток', body, 'spiral.html')
