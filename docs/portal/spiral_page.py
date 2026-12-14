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
import datetime as dt
import time

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
SOURCE = os.path.join(ROOT, 'spiral.md')
STATE = os.path.join(REPO, 'docs', 'spiral', 'state.json')
INCIDENTS = os.path.join(REPO, 'docs', 'spiral', 'incidents')
IMPROVEMENTS = os.path.join(REPO, 'docs', 'improvements.json')
EVENTS = os.path.join(REPO, 'var', 'spiral', 'events.jsonl')
BEACONS = os.path.join(REPO, 'var', 'spiral', 'beacons.jsonl')
NORMA_RUN = os.path.join(REPO, 'var', 'norma', 'last-run.json')
NORMA_PACKAGES = os.path.join(REPO, 'var', 'norma', 'packages')
LEGACY_EVENTS = os.path.join(REPO, '.cache', 'spiral', 'events.jsonl')

# Модули шины: подпись и статус — презентация; статус считается только из журнала.
MODULES = [
    ('session', 'сессии', 'старт сессии и заявка путей', True),
    ('claims', 'заявки', 'пересечение с чужой заявкой', True),
    ('sessions', 'диалог сессий', 'заметки note.sent/read', True),
    ('diff', 'диффы', 'пути ветки перед PR', True),
    ('guards', 'стражи', 'находки Логика, Навигатора, Методиста', True),
    ('deploy', 'выкладки', 'успешная выкладка бота и портала', True),
    ('norma', 'норма', 'нормы и находки корпуса правил', True),
    ('memory', 'память', 'индекс и эмбеддинги bge-m3', False),
    ('ai-proxy', 'AI-прокси', 'учёт токенов и политика наружу', False),
    ('plugins', 'плагины', 'DSH-плагины и MCP', False),
]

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


def _events():
    """Журнал шины: битые строки пропускаем, новые сверху."""
    rows = []
    try:
        path = EVENTS if os.path.exists(EVENTS) else LEGACY_EVENTS
        with open(path, encoding='utf-8') as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    row = json.loads(line)
                except ValueError:
                    continue
                if isinstance(row, dict) and row.get('type') and row.get('ts'):
                    rows.append(row)
    except OSError:
        return []
    rows.sort(key=lambda row: str(row.get('ts') or ''), reverse=True)
    return rows


def _event_when(value):
    text = str(value or '')
    match = re.match(r'(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})', text)
    if not match:
        return _short(value)
    return f'{match.group(3)}.{match.group(2)} {match.group(4)}:{match.group(5)}'


def _age_hours(value):
    text = str(value or '').replace('Z', '+00:00')
    try:
        moment = dt.datetime.fromisoformat(text)
    except ValueError:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=dt.timezone.utc)
    return (time.time() - moment.timestamp()) / 3600


def _event_summary(row):
    data = row.get('data') or {}
    kind = row.get('type')
    if kind == 'session.start':
        return str(data.get('topic') or '')
    if kind == 'diff.touched':
        return f"{data.get('count', '?')} файлов · {data.get('branch', '')}"
    if kind == 'guard.finding':
        return f"{data.get('guard', '?')}: находок {data.get('findings', '?')}, P1 {data.get('p1', '?')}"
    if kind == 'claim.overlap':
        return f"{data.get('stage', '?')} · {data.get('heldTopic', '')}"
    if kind == 'deploy.ok':
        return f"{data.get('target', '?')} {data.get('version', '?')} · {data.get('commit', '?')}"
    return ''


NORMA_ROWS = [
    ('weight', 'Вес', 'строк always-on ÷ бюджет 200'),
    ('integrity', 'Целостность', '1 − ссылки в никуда'),
    ('coupling', 'Сцепление', 'правила с проверкой ÷ все'),
    ('freshness', 'Свежесть', 'разделы со сроком пересмотра'),
]


def _norma():
    """Подблок «Норма»: четыре числа из var/norma/last-run.json, без JS."""
    run = _load(NORMA_RUN, {})
    norms = run.get('norms') or {}
    if not norms:
        return ('<h2>Норма</h2><p class=meta>Замеров ещё не было: '
                '<code>node scripts/norma.mjs</code>. Подблок появится после первого прогона.</p>')
    pulse = norms.get('pulse', 0)
    tone = 'ok' if pulse >= 70 else 'warn' if pulse >= 40 else 'bad'
    rows = ''.join(
        f'<tr><td>{html.escape(title)}</td><td><b>{norms.get(key, 0)}</b></td>'
        f'<td class=meta>{html.escape(how)}</td></tr>'
        for key, title, how in NORMA_ROWS)
    counts = run.get('counts') or {}
    when = html.escape(str(run.get('ts') or '—'))
    return ('<h2>Норма</h2>'
            f'<p class=lead>Пульс {pulse} — '
            'худшая из четырёх норм, не среднее. Модуль измеряет корпус; срез висячих '
            'ссылок и сроков (N3) — только по «да» владельца: '
            '<code>cut --package &lt;id&gt; --apply</code>, откат '
            '<code>restore --batch &lt;id&gt;</code>.</p>'
            '<table><tr><th>Норма</th><th>0–100</th><th>Как считается</th></tr>'
            + rows + '</table>'
            f'<p class=meta>Прогон {when} · находок {run.get("findings", 0)}'
            f' (P1 {counts.get("P1", 0)}, P2 {counts.get("P2", 0)}, P3 {counts.get("P3", 0)})'
            ' · <a href="https://github.com/vdovets/Stratum/blob/main/docs/norma/contract.md">контракт</a></p>'
            + _norma_package())


def _norma_package():
    """Последний пакет-пример: черновик правок, ничего не изменено."""
    try:
        names = sorted(n for n in os.listdir(NORMA_PACKAGES) if n.endswith('.json'))
    except OSError:
        names = []
    if not names:
        return ('<p class=meta>Пакетов-примеров пока нет: '
                '<code>node scripts/norma.mjs package --live</code>.</p>')
    pkg = _load(os.path.join(NORMA_PACKAGES, names[-1]), {})
    rows = ''.join(
        f'<tr><td>{html.escape(str(i.get("severity", "")))}</td>'
        f'<td>{html.escape(str(i.get("file", "")))}:{html.escape(str(i.get("line", "")))}</td>'
        f'<td>{html.escape(str(i.get("ref", "")))}</td>'
        f'<td class=meta>{html.escape(str(i.get("proposal", "")))}</td></tr>'
        for i in (pkg.get('findings') or [])[:6])
    return ('<h3>Пакет-пример</h3>'
            f'<p class=meta>{html.escape(str(pkg.get("id", "")))} · '
            f'{html.escape(str(pkg.get("kind", "")))} · {pkg.get("items", 0)} находок · '
            'черновик, ничего не изменено — срез: '
            '<code>node scripts/norma.mjs cut --package &lt;id&gt; --apply</code> '
            '(только после «да» владельца)</p>'
            '<table><tr><th>P</th><th>Где</th><th>Ссылка</th><th>Предложение</th></tr>'
            + rows + '</table>')


def _modules_table(events):
    seen = {}
    for row in events:
        name = str(row.get('module') or '—')
        item = seen.setdefault(name, {'count': 0, 'last': row})
        item['count'] += 1
        if str(row.get('ts') or '') > str(item['last'].get('ts') or ''):
            item['last'] = row

    rows = []
    known = set()
    for name, title, what, wired in MODULES:
        known.add(name)
        item = seen.get(name)
        if not wired:
            status = '<span class=chip>ждёт подключения</span>'
        elif not item:
            status = '<span class=chip>нет событий</span>'
        else:
            age = _age_hours(item['last'].get('ts'))
            status = 'виден' if age is not None and age <= 24 else 'молчит'
        count = item['count'] if item else 0
        last = '—'
        if item:
            last = f"{_event_when(item['last'].get('ts'))} · {item['last'].get('type')}"
        rows.append(
            f'<tr><td><code>{html.escape(name)}</code></td>'
            f'<td>{html.escape(title)}</td>'
            f'<td class=d>{html.escape(what)}</td>'
            f'<td class=d>{count}</td>'
            f'<td class=d>{html.escape(last)}</td>'
            f'<td class=d>{status}</td></tr>')

    for name, item in sorted(seen.items()):
        if name in known:
            continue
        age = _age_hours(item['last'].get('ts'))
        status = 'виден' if age is not None and age <= 24 else 'молчит'
        rows.append(
            f'<tr><td><code>{html.escape(name)}</code></td>'
            f'<td>—</td><td class=d>событие вне контракта</td>'
            f'<td class=d>{item["count"]}</td>'
            f'<td class=d>{html.escape(_event_when(item["last"].get("ts")))} · '
            f'{html.escape(str(item["last"].get("type") or ""))}</td>'
            f'<td class=d>{status}</td></tr>')

    return ('<table><thead><tr><th scope="col">модуль</th><th scope="col">что</th>'
            '<th scope="col">описание</th><th scope="col">событий</th>'
            '<th scope="col">последнее (UTC)</th><th scope="col">статус</th></tr></thead>'
            '<tbody>' + ''.join(rows) + '</tbody></table>')


def _events_table(events, limit=12):
    if not events:
        return ('<p class=hint>Журнал событий пуст: <code>var/spiral/events.jsonl</code> '
                'ещё не создан (в CI его нет). Контракт — '
                '<a href="https://github.com/vdovets/Stratum/blob/main/docs/spiral/events.md">events.md</a>.</p>')
    rows = []
    for row in events[:limit]:
        session = str(row.get('session') or '')
        shown = session[-8:] if len(session) > 8 else session
        rows.append(
            f'<tr><td class=d>{html.escape(_event_when(row.get("ts")))}</td>'
            f'<td><code>{html.escape(str(row.get("type") or ""))}</code></td>'
            f'<td class=d>{html.escape(str(row.get("module") or ""))}</td>'
            f'<td class=d>{html.escape(shown)}</td>'
            f'<td>{html.escape(_event_summary(row))}</td></tr>')
    return ('<table><thead><tr><th scope="col">время (UTC)</th><th scope="col">событие</th>'
            '<th scope="col">модуль</th><th scope="col">сессия</th>'
            '<th scope="col">что</th></tr></thead><tbody>'
            + ''.join(rows) + '</tbody></table>')



def _beacons():
    """Журнал маячков: битые строки пропускаем, новые сверху."""
    rows = []
    try:
        with open(BEACONS, encoding='utf-8') as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    row = json.loads(line)
                except ValueError:
                    continue
                if isinstance(row, dict):
                    rows.append(row)
    except OSError:
        return []
    rows.sort(key=lambda row: str(row.get('ts') or ''), reverse=True)
    return rows


def _beacons_table(rows, limit=8):
    if not rows:
        return ('<p class=meta>Журнал маячков пуст: <code>var/spiral/beacons.jsonl</code> '
                'ещё не создан или в нём нет строк — CLI и первые записи в задаче '
                '<a href="https://github.com/vdovets/Stratum/blob/main/docs/prompts/beacons-1.md">beacons-1</a>.</p>')
    cells = []
    for row in rows[:limit]:
        cells.append(
            f'<tr><td class=d>{html.escape(_event_when(row.get("ts")))}</td>'
            f'<td><code>{html.escape(str(row.get("key") or "—"))}</code></td>'
            f'<td>{html.escape(str(row.get("entity") or ""))}</td>'
            f'<td class=d>{html.escape(str(row.get("sign") or ""))}</td>'
            f'<td class=d>{html.escape(str(row.get("cost") or ""))}</td></tr>')
    return ('<table><thead><tr><th scope="col">время (UTC)</th><th scope="col">ключ</th>'
            '<th scope="col">сущность</th><th scope="col">знак</th>'
            '<th scope="col">цена</th></tr></thead><tbody>'
            + ''.join(cells) + '</tbody></table>')


def page(shell):
    state = _load(STATE, {})
    registry = _load(IMPROVEMENTS, {'items': []})
    incidents = _incidents()
    events = _events()
    beacons = _beacons()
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
        + '<h2>Модули шины</h2>'
        + '<p class=meta>Источник — <code>var/spiral/events.jsonl</code>: '
          '«виден» — событие за последние 24 часа, «молчит» — старее, '
          '«ждёт подключения» — модуль ещё не пишет в шину. '
          '<a href="https://github.com/vdovets/Stratum/blob/main/docs/spiral/events.md">Контракт</a>.</p>'
        + _modules_table(events)
        + '<h2>Последние события</h2>'
        + _events_table(events)
        + '<h2>Журнал маячков</h2>'
        + '<p class=meta>Источник — <code>var/spiral/beacons.jsonl</code> (общий том, вне git); '
          'формат и оси — <a href="https://github.com/vdovets/Stratum/blob/main/docs/spiral/beacons.md">beacons.md</a>.</p>'
        + _beacons_table(beacons)
        + _norma()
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
