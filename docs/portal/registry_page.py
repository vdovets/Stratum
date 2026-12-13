#!/usr/bin/env python3
"""Страница «Реестр тем» портала core.offlinenet.io.

Источник — снимок таймера `inbox/registry/registry.json` (раз в 5 минут,
`infra/registry/`): одна строка на сессию «папка → тема → номер задачи →
сессия», флаги расхождений. Страница статическая и честная: нет снимка —
пишет «снимка нет» и где его искать, а не рисует пустую таблицу.

Почему не API: портал собирается на хосте из копии `origin/main` в /tmp, где
`inbox/` нет; снимок читается по абсолютному пути тома (как журнал выкладок),
а в CI такого пути нет — тогда честная заглушка и тест `test_portal.py` проходит.
"""
import html
import json
import os
from datetime import datetime, timezone, timedelta

MSK = timezone(timedelta(hours=3))
MAX_AGE = 15 * 60  # секунд: таймер пишет раз в 5 минут, 15 — трижды молчал

# Порядок как в docs/topics-registry.md: частые флаги первыми.
ACTION_FLAGS = ('задача без сессии', 'архив, задача «В работе»', 'нет задачи в Plane')
AREA_ORDER = ('workspace', 'crypto', 'journal')
AREA_LABELS = {'workspace': 'Stratum chat ai', 'crypto': 'crypto', 'journal': 'journal'}

LEAD = ('<p class=lead>Реестр тем одной таблицей: папка, тема, номер задачи, '
        'поток Telegram и сессия — и где они расходятся. Источник — снимок таймера '
        'раз в 5 минут (<code>infra/registry/</code>); страница только читает его, '
        'темы и задачи не меняет. «Требуют действия» — строка, где нужна рука '
        'человека; «неполные данные» — не хватает номера или связи с задачей.</p>')


def _candidates():
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    paths = [
        os.environ.get('PORTAL_REGISTRY', ''),
        os.path.join(root, '.cache', 'registry.json'),
        os.path.join(root, 'inbox', 'registry', 'registry.json'),
        '/srv/stratum/volume/inbox/registry/registry.json',
    ]
    seen = []
    for path in paths:
        if path and path not in seen:
            seen.append(path)
    return seen


def _load():
    for path in _candidates():
        try:
            with open(path, encoding='utf-8') as fh:
                data = json.load(fh)
            stamp = datetime.fromtimestamp(os.path.getmtime(path), MSK)
            return data, stamp, path
        except FileNotFoundError:
            continue
        except Exception:
            continue
    return None, None, None


def _ago(seconds):
    minutes = max(0, int(seconds // 60))
    if minutes < 1:
        return 'только что'
    if minutes < 60:
        return f'{minutes} мин назад'
    hours, rest = divmod(minutes, 60)
    return f'{hours} ч {rest} мин назад' if rest else f'{hours} ч назад'


def _short_session(session):
    sid = str(session or '')
    if not sid:
        return '—'
    return sid[len('session-'):][:8] if sid.startswith('session-') else sid[:8]


def _theme_cell(row):
    theme = str(row.get('theme') or row.get('title') or 'без темы')
    label = html.escape(theme)
    chat_id = row.get('chatId')
    thread = row.get('thread')
    chat = str(chat_id if chat_id is not None else '')
    if chat.startswith('-100') and thread is not None:
        base = 'https://t.me/c/' + chat[4:]
        href = base + ('/' + str(int(thread)) if int(thread) else '')
        return f'<a href="{href}">{label}</a>'
    return label


def _rows_by_area(rows):
    groups = {}
    for row in rows:
        area = str(row.get('area') or 'workspace')
        groups.setdefault(area, []).append(row)
    order = [area for area in AREA_ORDER if area in groups]
    order += sorted(area for area in groups if area not in AREA_ORDER)
    for area in order:
        groups[area].sort(key=lambda r: (0 if set(r.get('flags') or []) & set(ACTION_FLAGS) else 1,
                                         str(r.get('theme') or r.get('title') or '')))
    return [(area, groups[area]) for area in order]


def _summary(rows):
    counts = {'total': len(rows), 'with_topic': 0, 'alive': 0, 'archive': 0,
              'actionable': 0, 'incomplete': 0}
    for row in rows:
        if row.get('thread') is not None:
            counts['with_topic'] += 1
        if row.get('status') == 'живая':
            counts['alive'] += 1
        elif row.get('status') == 'архив':
            counts['archive'] += 1
        flags = set(row.get('flags') or [])
        if flags & set(ACTION_FLAGS):
            counts['actionable'] += 1
        if flags - set(ACTION_FLAGS):
            counts['incomplete'] += 1
    return counts


def _table(rows):
    body = []
    for row in rows:
        flags = row.get('flags') or []
        state = row.get('status') or ('нет сессии' if not row.get('session') else 'живая')
        body.append(
            '<tr>'
            f'<td>{_theme_cell(row)}</td>'
            f'<td>{html.escape(str(row.get("task") or row.get("id") or "—"))}</td>'
            f'<td class=d>{"#" + str(row.get("thread")) if row.get("thread") is not None else "—"}</td>'
            f'<td class=d><code>{html.escape(_short_session(row.get("session")))}</code></td>'
            f'<td class=d>{html.escape(str(state))}</td>'
            f'<td class=d>{"⚠ " + html.escape(", ".join(flags)) if flags else "—"}</td>'
            '</tr>')
    return (
        '<table class=tests><thead><tr><th scope="col">Тема</th>'
        '<th scope="col">Задача</th><th scope="col">Поток</th>'
        '<th scope="col">Сессия</th><th scope="col">Состояние</th>'
        '<th scope="col">Расхождения</th></tr></thead><tbody>'
        + ''.join(body) + '</tbody></table>')


def page(shell):
    data, stamp, path = _load()
    if data is None:
        body = (LEAD +
                '<div class="note"><b>Снимка реестра нет.</b> Таймер пишет его раз в 5 минут: '
                '<code>infra/registry/registry-run.sh</code> внутри контейнера <code>dsh</code>. '
                'Проверка: <code>systemctl list-timers registry.timer</code>, '
                'файл — <code>inbox/registry/registry.json</code>. Бот показывает то же '
                'командой <code>/registry</code>.</div>')
        return shell('Реестр тем', 'папка → тема → задача → сессия · снимок таймера',
                     body, 'registry.html')

    rows = [row for row in (data.get('rows') or []) if isinstance(row, dict)]
    counts = _summary(rows)
    age = (datetime.now(MSK) - stamp).total_seconds()
    when = stamp.strftime('%Y-%m-%d %H:%M')
    warn = ''
    if age > MAX_AGE:
        warn += ('<div class="note"><b>Снимок старше 15 минут</b> (' + _ago(age) +
                 '): таймер молчит, данные могут быть неполными — проверьте '
                 '<code>systemctl status registry.service</code>.</div>')
    day = str(data.get('day') or '')
    if day and day != datetime.now(MSK).strftime('%Y-%m-%d'):
        warn += (f'<div class="note"><b>Снимок за {html.escape(day)}</b>, '
                 'а сегодня уже другой день — это прошлый факт.</div>')

    body = [LEAD,
            f'<p class=meta>Снимок {when} МСК · {_ago(age)} · <code>{html.escape(path or "")}</code> · '
            f'строк {counts["total"]}, с темами {counts["with_topic"]}, '
            f'живых {counts["alive"]}, архив {counts["archive"]}.</p>',
            warn]
    action_flags = [flag for flag in ACTION_FLAGS if any(flag in set(r.get('flags') or []) for r in rows)]
    body.append(f'<p class=meta>Требуют действия: <b>{counts["actionable"]}</b>'
                + (' (' + ', '.join(html.escape(flag) for flag in action_flags) + ')'
                   if action_flags else '')
                + f' · неполные данные: <b>{counts["incomplete"]}</b> · '
                'порядок в папке: сначала строки, где нужна рука.</p>')
    for area, area_rows in _rows_by_area(rows):
        label = AREA_LABELS.get(area, area)
        body.append(f'<h2>{html.escape(label)} <span class=meta>· строк {len(area_rows)}</span></h2>')
        body.append(_table(area_rows))
    body.append('<p class=meta>Та же витрина в боте — <code>/registry</code> и кнопка '
                '«📋 Реестр» в меню <code>/topics</code>. Сборка модели: '
                '<code>scripts/topics-registry.mjs</code>, правило строки — '
                '<code>docs/topics-registry.md</code>.</p>')
    return shell('Реестр тем', 'папка → тема → задача → сессия · снимок таймера',
                 ''.join(body), 'registry.html')
