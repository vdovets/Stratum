#!/usr/bin/env python3
"""Страница «Задачи» портала core.offlinenet.io.

Источник состава — docs/tasks/registry.json (правит человек), статусы —
docs/tasks/status.json (пишет scripts/tasks-report.mjs --write). Страница
статическая: если status.json ещё нет, честно показывает «нет данных».
"""
import html
import json
import os
import subprocess

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
REGISTRY = os.path.join(REPO, 'docs/tasks/registry.json')
STATUS = os.path.join(REPO, 'docs/tasks/status.json')
HOST_STATUS = os.path.join(REPO, '.cache', 'host-status.json')

def _host_status_path():
    if os.path.exists(HOST_STATUS):
        return HOST_STATUS
    try:
        common = subprocess.check_output(
            ['git', '-C', REPO, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
            text=True, stderr=subprocess.DEVNULL).strip()
        alt = os.path.join(os.path.dirname(common), '.cache', 'host-status.json')
        if os.path.exists(alt):
            return alt
    except Exception:
        pass
    return HOST_STATUS

ICON = {'ok': '✅', 'fail': '❌', 'unknown': '○'}
LEAD = ('<p class=lead>Реестр фоновых задач контура: что запускается, по какому '
        'расписанию, когда бежало в последний раз и чем кончилось. Одна таблица '
        'для systemd-таймеров и расписаний DSH; состав — <code>docs/tasks/registry.json</code>, '
        'статусы — <code>scripts/tasks-report.mjs --write</code>.</p>')


def _load(path, fallback):
    try:
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    except Exception:
        return fallback


def _when(iso):
    if not iso:
        return '—'
    return html.escape(str(iso).replace('T', ' ')[:16])


def body():
    registry = _load(REGISTRY, {'tasks': []})
    status = _load(STATUS, {'tasks': []})
    host = _load(_host_status_path(), {})
    by_id = {row.get('id'): row for row in status.get('tasks', [])}

    rows = []
    for task in registry.get('tasks', []):
        live = dict(by_id.get(task.get('id'), {}))
        if task.get('kind') == 'host' and task.get('unit') in host:
            live.update(host[task['unit']])
        state = live.get('status', 'unknown')
        requests = live.get('requests')
        req = f' · {requests} запр.' if requests else ''
        rows.append(
            '<tr>'
            f'<td>{ICON.get(state, "○")}</td>'
            f'<td>{html.escape(str(task.get("title", "")))}</td>'
            f'<td>{html.escape(str(task.get("schedule", "")))}</td>'
            f'<td>{_when(live.get("lastRun"))}{req}</td>'
            f'<td><code>{html.escape(str(task.get("command", "")))}</code></td>'
            f'<td>{html.escape(str(task.get("note", "")))}</td>'
            '</tr>'
        )

    generated = status.get('generatedAt')
    stamp = (f'<p class=hint>Статусы собраны {_when(generated)}. '
             'Нет данных — таймер на хосте ещё не стоит или задача не запускалась.</p>')
    table = (
        '<table class=tests><thead><tr><th></th><th>Задача</th><th>Расписание</th>'
        '<th>Последний запуск</th><th>Команда</th><th>Примечание</th></tr></thead>'
        '<tbody>' + ''.join(rows) + '</tbody></table>'
    )
    return LEAD + stamp + table


def page(shell):
    return shell('Задачи', 'что запускается, когда и чем кончилось', body(), 'tasks.html')
