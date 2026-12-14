#!/usr/bin/env python3
"""Страницы программы Spiral: пять страниц из plan.json/log.jsonl.

Источник статусов — docs/program/plan.json, переходы — docs/program/log.jsonl,
факты — var/spiral/events.jsonl. Портал только отображает; руками HTML не правим.
"""
import html
import json
import os
import re

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
PROGRAM = os.path.join(REPO, 'docs', 'program')
PLAN = os.path.join(PROGRAM, 'plan.json')
LOG = os.path.join(PROGRAM, 'log.jsonl')
ABOUT = os.path.join(PROGRAM, 'about.md')
SCHOOL = os.path.join(PROGRAM, 'school.md')
EVENTS = os.path.join(REPO, 'var', 'spiral', 'events.jsonl')
LEGACY_EVENTS = os.path.join(REPO, '.cache', 'spiral', 'events.jsonl')

ICON = {'done': '✅', 'doing': '◐', 'blocked': '⛔', 'todo': '☐', 'waived': '➖'}
COLOR = {'done': '#1f7a4d', 'doing': '#b7791f', 'blocked': '#b42318', 'todo': '#6b7280', 'waived': '#6b7280'}
STATUS = {'done': 'сделано', 'doing': 'в работе', 'blocked': 'заблокировано', 'todo': 'не начато', 'waived': 'снято'}


def _load(path, fallback):
    try:
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return fallback


def _text(path):
    try:
        with open(path, encoding='utf-8') as fh:
            return fh.read()
    except OSError:
        return ''


def _log_rows(path=LOG):
    rows = []
    try:
        with open(path, encoding='utf-8') as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    rows.append(json.loads(line))
                except ValueError:
                    continue
    except OSError:
        return []
    return rows


def _events(limit=8):
    path = EVENTS if os.path.exists(EVENTS) else LEGACY_EVENTS
    rows = []
    try:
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
    return rows[:limit]


def _stamp(value):
    text = str(value or '')
    match = re.match(r'(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})', text)
    if not match:
        return text or '—'
    return f'{match.group(3)}.{match.group(2)} {match.group(4)}:{match.group(5)}'


def _short(value, limit=90):
    text = str(value or '')
    return text if len(text) <= limit else text[:limit - 1] + '…'


def _anchor(value):
    return re.sub(r'[^A-Za-z0-9_-]+', '-', str(value))


def _chip(status):
    return f'<span class=chip>{html.escape(ICON.get(status, "?"))} {html.escape(STATUS.get(status, str(status)))}</span>'


def _progress(stage):
    items = stage.get('items') or []
    done = sum(1 for item in items if item.get('status') == 'done')
    return done, len(items)


def _svg_overall(plan):
    stages = plan.get('stages') or []
    width = 1240
    box_w, box_h, gap = 150, 70, 16
    y = 28
    parts = [f'<svg class=program-svg viewBox="0 0 {width} 250" role="img" aria-label="Общая схема программы">']
    for index, stage in enumerate(stages):
        x = 18 + index * (box_w + gap)
        color = COLOR.get(stage.get('status'), '#6b7280')
        label = html.escape(_short(stage.get('title'), 18))
        sid = html.escape(str(stage.get('id') or ''))
        parts.append(f'<g><title>{sid} · {html.escape(str(stage.get("title") or ""))}</title>')
        parts.append(f'<rect x="{x}" y="{y}" width="{box_w}" height="{box_h}" rx="8" fill="#fff" stroke="{color}" stroke-width="2"/>')
        parts.append(f'<text x="{x + 10}" y="{y + 24}" font-size="11" fill="{color}">{sid}</text>')
        parts.append(f'<text x="{x + 10}" y="{y + 44}" font-size="12" fill="#111">{label}</text>')
        parts.append(f'<text x="{x + 10}" y="{y + 61}" font-size="10" fill="{color}">{html.escape(STATUS.get(stage.get("status"), ""))}</text></g>')
        if index < len(stages) - 1:
            ax = x + box_w
            parts.append(f'<line x1="{ax + 2}" y1="{y + box_h / 2}" x2="{ax + gap - 2}" y2="{y + box_h / 2}" stroke="#9ca3af" stroke-width="2" marker-end="url(#arr)"/>')
    parts.append('<defs><marker id="arr" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#9ca3af"/></marker></defs>')
    parts.append('<text x="18" y="130" font-size="11" fill="#6b7280">Контуры работают всегда:</text>')
    contour_w, contour_h = 180, 34
    for index, contour in enumerate(plan.get('contours') or []):
        x = 18 + index * (contour_w + 12)
        parts.append(f'<rect x="{x}" y="145" width="{contour_w}" height="{contour_h}" rx="6" fill="#f8fafc" stroke="#cbd5e1"/>')
        parts.append(f'<text x="{x + 8}" y="166" font-size="11" fill="#334155">{html.escape(str(contour.get("id") or ""))} · {html.escape(_short(contour.get("title"), 20))}</text>')
    parts.append('<text x="18" y="212" font-size="11" fill="#6b7280">Цвет: зелёный — сделано, жёлтый — в работе, красный — заблокировано, серый — не начато / снято.</text>')
    parts.append('</svg>')
    return ''.join(parts)


def _svg_flow(flow):
    if not flow:
        return '<p class=meta>мини-схема не задана</p>'
    labels = [str(item) for item in flow[:4]]
    width, box_w, box_h, gap = 680, 150, 54, 20
    parts = [f'<svg class=program-flow viewBox="0 0 {width} 70" role="img" aria-label="Мини-схема пункта">']
    for index, label in enumerate(labels):
        x = 4 + index * (box_w + gap)
        color = '#0f766e' if index == 1 else '#475569'
        parts.append(f'<rect x="{x}" y="10" width="{box_w}" height="{box_h}" rx="6" fill="#fff" stroke="{color}"/>')
        slot = ['вход', 'работа', 'проверка', 'следующий шаг'][index]
        parts.append(f'<text x="{x + 8}" y="32" font-size="10" fill="{color}">{slot}</text>')
        parts.append(f'<text x="{x + 8}" y="50" font-size="11" fill="#111">{html.escape(_short(label, 20))}</text>')
        if index < len(labels) - 1:
            ax = x + box_w
            parts.append(f'<line x1="{ax + 2}" y1="37" x2="{ax + gap - 2}" y2="37" stroke="#9ca3af" stroke-width="2"/>')
    parts.append('</svg>')
    return ''.join(parts)


def _item(item):
    flow = _svg_flow(item.get('flow'))
    proof = item.get('evidence') or []
    proof_html = ', '.join(f'<code>{html.escape(str(path))}</code>' for path in proof) or '—'
    check = item.get('check') or '—'
    return (
        f'<details class=plan-item id="item-{_anchor(item.get("id"))}">'
        f'<summary>{_chip(item.get("status"))} <code>{html.escape(str(item.get("id") or ""))}</code> '
        f'{html.escape(str(item.get("title") or ""))}</summary>'
        f'<p><b>Что:</b> {html.escape(str(item.get("summary") or ""))}</p>'
        f'<p><b>Зачем:</b> {html.escape(str(item.get("why") or ""))}</p>'
        f'<p><b>Ворота:</b> {html.escape(str(item.get("gate") or ""))}</p>'
        f'{flow}'
        f'<p class=meta>Доказательства: {proof_html} · проверка: <code>{html.escape(str(check))}</code></p>'
        f'</details>'
    )


def _stage(stage):
    done, total = _progress(stage)
    items = ''.join(_item(item) for item in (stage.get('items') or []))
    return (
        f'<section class=program-stage id="stage-{_anchor(stage.get("id"))}">'
        f'<h3>{_chip(stage.get("status"))} {html.escape(str(stage.get("id") or ""))} · '
        f'{html.escape(str(stage.get("title") or ""))} <span class=meta>{done}/{total}</span></h3>'
        f'<p>{html.escape(str(stage.get("summary") or ""))}</p>'
        f'<p class=meta><b>Зачем:</b> {html.escape(str(stage.get("why") or ""))} · '
        f'<b>Ворота:</b> {html.escape(str(stage.get("gate") or ""))}</p>'
        f'{items}</section>'
    )


def _pulse(plan):
    pulse = plan.get('pulse') or {}
    return (
        '<div class=note><b>Сейчас:</b> ' + html.escape(str(pulse.get('now') or '—')) +
        '<br><b>Дальше:</b> ' + html.escape(str(pulse.get('next') or '—')) +
        f'<br><b>Полный прогон:</b> {html.escape(_stamp(pulse.get("last_full_run")))}'
        '</div>'
    )


def _waiting(plan):
    rows = [action for action in (plan.get('next_actions') or []) if action.get('who') == 'owner']
    if not rows:
        return '<p class=meta>Очередь пуста.</p>'
    return '<ul>' + ''.join(f'<li>{html.escape(str(row.get("text") or ""))}</li>' for row in rows) + '</ul>'


def _principles(plan):
    rows = ''.join(
        f'<tr><td class=d><b>{html.escape(str(row.get("id") or ""))}</b></td>'
        f'<td>{html.escape(str(row.get("title") or ""))}</td>'
        f'<td>{html.escape(str(row.get("text") or ""))}</td></tr>'
        for row in (plan.get('principles') or []))
    return ('<table><thead><tr><th scope="col">ID</th><th scope="col">принцип</th>'
            '<th scope="col">что это значит</th></tr></thead><tbody>' + rows + '</tbody></table>')


def _contours(plan):
    rows = ''.join(
        f'<tr><td><code>{html.escape(str(row.get("id") or ""))}</code></td>'
        f'<td>{html.escape(str(row.get("title") or ""))}</td>'
        f'<td class=d>{_chip(row.get("status"))}</td>'
        f'<td class=d><code>{html.escape(str(row.get("check") or ""))}</code></td>'
        f'<td class=d>{html.escape(str(row.get("note") or ""))}</td></tr>'
        for row in (plan.get('contours') or []))
    return ('<table><thead><tr><th scope="col">ID</th><th scope="col">контур</th>'
            '<th scope="col">статус</th><th scope="col">проверка</th>'
            '<th scope="col">заметка</th></tr></thead><tbody>' + rows + '</tbody></table>')


def _decisions(plan):
    rows = ''.join(
        f'<tr><td class=d><code>{html.escape(str(row.get("id") or ""))}</code></td>'
        f'<td>{html.escape(str(row.get("text") or ""))}</td>'
        f'<td class=d>{html.escape(str(row.get("status") or ""))}</td>'
        f'<td class=d>{html.escape(str(row.get("date") or ""))}</td></tr>'
        for row in (plan.get('decisions') or []))
    return ('<table><thead><tr><th scope="col">ID</th><th scope="col">решение</th>'
            '<th scope="col">статус</th><th scope="col">дата</th></tr></thead><tbody>'
            + rows + '</tbody></table>')


def _reviews(plan):
    rows = ''.join(
        f'<tr><td><b>{html.escape(str(row.get("model") or ""))}</b></td>'
        f'<td>{html.escape(str(row.get("verdict") or ""))}</td>'
        f'<td class=d>{html.escape("; ".join(row.get("accepted") or []))}</td>'
        f'<td class=d>{html.escape("; ".join(row.get("rejected") or []))}</td></tr>'
        for row in (plan.get('reviews') or []))
    return ('<table><thead><tr><th scope="col">модель</th><th scope="col">вердикт</th>'
            '<th scope="col">принято</th><th scope="col">отклонено</th></tr></thead><tbody>'
            + rows + '</tbody></table>')


def _action_classes(plan):
    rows = ''.join(
        f'<tr><td class=d><b>{html.escape(str(row.get("id") or ""))}</b></td>'
        f'<td>{html.escape(str(row.get("title") or ""))}</td>'
        f'<td class=d>{html.escape(str(row.get("examples") or ""))}</td>'
        f'<td class=d>{html.escape(str(row.get("approval") or ""))}</td></tr>'
        for row in (plan.get('action_classes') or []))
    return ('<table><thead><tr><th scope="col">класс</th><th scope="col">что</th>'
            '<th scope="col">примеры</th><th scope="col">«да»</th></tr></thead><tbody>'
            + rows + '</tbody></table>')


def _debts(plan):
    rows = ''.join(
        f'<tr><td class=d><code>{html.escape(str(row.get("id") or ""))}</code></td>'
        f'<td class=d>{html.escape(str(row.get("severity") or ""))}</td>'
        f'<td>{html.escape(str(row.get("text") or ""))}</td>'
        f'<td class=d>{html.escape(str(row.get("status") or ""))}</td>'
        f'<td class=d><code>{html.escape(str(row.get("link") or ""))}</code></td></tr>'
        for row in (plan.get('debts') or []))
    return ('<table><thead><tr><th scope="col">ID</th><th scope="col">P</th>'
            '<th scope="col">долг</th><th scope="col">статус</th>'
            '<th scope="col">где</th></tr></thead><tbody>' + rows + '</tbody></table>')


def _events_table(limit=8):
    rows = []
    for row in _events(limit):
        data = row.get('data') or {}
        extra = ''
        if row.get('type') == 'deploy.ok':
            extra = f'{data.get("target", "")} {data.get("version", "")}'
        elif row.get('type') == 'diff.touched':
            extra = f'{data.get("count", "")} файлов'
        elif row.get('type') == 'guard.finding':
            extra = f'{data.get("guard", "")}: {data.get("findings", "")}'
        elif row.get('type') == 'session.start':
            extra = str(data.get('topic') or '')
        rows.append(
            f'<tr><td class=d>{html.escape(_stamp(row.get("ts")))}</td>'
            f'<td><code>{html.escape(str(row.get("type") or ""))}</code></td>'
            f'<td class=d>{html.escape(str(row.get("module") or ""))}</td>'
            f'<td>{html.escape(extra)}</td></tr>')
    if not rows:
        return '<p class=meta>Событий пока нет.</p>'
    return ('<table><thead><tr><th scope="col">время (UTC)</th>'
            '<th scope="col">событие</th><th scope="col">модуль</th>'
            '<th scope="col">что</th></tr></thead><tbody>' + ''.join(rows) + '</tbody></table>')


def _next_prompt(plan):
    pulse = plan.get('pulse') or {}
    return (
        'Прочитай docs/visions/spiral-program.md и docs/program/plan.json.\n'
        f'Сейчас: {pulse.get("now", "—")}\n'
        f'Дальше: {pulse.get("next", "—")}\n'
        'Не трогаем: P2P-вычисления, маркетплейс, сырые чаты, форк DSH, автопилот.\n'
        'Проверки: node scripts/program-check.mjs; node --test scripts/*.test.mjs; '
        'portal-sync --check; links-check; check-secrets; check-branch.\n'
        'Правило: статус — через program.mjs set с доказательством.'
    )


def _body_plan(plan):
    stages = ''.join(_stage(stage) for stage in (plan.get('stages') or []))
    not_doing = ''.join(f'<li>{html.escape(str(item))}</li>' for item in (plan.get('not_doing') or []))
    return (
        '<p class=lead>Программа Spiral: этапы, контуры, ворота и доказательства. '
        'Пять страниц собираются из одного JSON; статус без доказательства не ставится.</p>'
        + _pulse(plan)
        + '<h2>Общая схема</h2>' + _svg_overall(plan)
        + '<h2>Ждёт тебя</h2>' + _waiting(plan)
        + '<h2>Этапы</h2>' + stages
        + '<h2>Принципы</h2>' + _principles(plan)
        + '<h2>Контуры</h2>' + _contours(plan)
        + '<h2>Решения владельца</h2>' + _decisions(plan)
        + '<h2>Второе мнение</h2>' + _reviews(plan)
        + '<h2>Классы действий</h2>' + _action_classes(plan)
        + '<h2>Долги</h2>' + _debts(plan)
        + '<h2>Последние события</h2>' + _events_table()
        + '<h2>Чего не делаем</h2><ul>' + not_doing + '</ul>'
        + '<h2>Следующий промпт</h2><pre>' + html.escape(_next_prompt(plan)) + '</pre>'
    )


def page(shell):
    plan = _load(PLAN, {'stages': [], 'contours': [], 'decisions': [], 'reviews': [], 'debts': []})
    return shell('Программа Spiral', 'этапы · ворота · доказательства', _body_plan(plan), 'program.html')


def page_map(shell):
    plan = _load(PLAN, {'stages': [], 'contours': []})
    flows = ''.join(
        f'<h3><code>{html.escape(str(item.get("id") or ""))}</code> {html.escape(str(item.get("title") or ""))}</h3>'
        + _svg_flow(item.get('flow'))
        for stage in (plan.get('stages') or [])
        for item in (stage.get('items') or []))
    body = (
        '<p class=lead>Карта зависимостей: этапы сверху, контуры снизу; '
        'у каждого пункта — мини-схема «вход → работа → проверка → следующий шаг».</p>'
        + _svg_overall(plan)
        + '<h2>Мини-схемы пунктов</h2>' + flows
    )
    return shell('Карта программы', 'связи · мини-схемы', body, 'program-map.html')


def page_log(shell):
    rows = []
    for row in _log_rows()[-40:]:
        rows.append(
            f'<tr><td class=d>{html.escape(_stamp(row.get("ts")))}</td>'
            f'<td class=d><code>{html.escape(str(row.get("item") or ""))}</code></td>'
            f'<td class=d>{html.escape(str(row.get("from") or ""))} → {html.escape(str(row.get("to") or ""))}</td>'
            f'<td>{html.escape(str(row.get("note") or ""))}</td></tr>')
    table = ('<table><thead><tr><th scope="col">время</th><th scope="col">пункт</th>'
             '<th scope="col">переход</th><th scope="col">почему</th></tr></thead><tbody>'
             + ''.join(rows) + '</tbody></table>') if rows else '<p class=meta>Переходов пока нет.</p>'
    plan = _load(PLAN, {'decisions': [], 'debts': [], 'reviews': []})
    body = (
        '<p class=lead>Журнал изменений карты: кто, когда, что и почему. Append-only, '
        'пишется командой <code>program.mjs set</code>.</p>'
        + '<h2>Переходы</h2>' + table
        + '<h2>Долги</h2>' + _debts(plan)
        + '<h2>Решения</h2>' + _decisions(plan)
        + '<h2>Второе мнение</h2>' + _reviews(plan)
    )
    return shell('Журнал программы', 'переходы · долги · решения', body, 'program-log.html')


def page_school(shell):
    text = _text(SCHOOL)
    body_html, _ = md.render(text)
    return shell('Школа Spiral', 'четыре правила · DSH-политика · классы', '<div class=guide>' + body_html + '</div>', 'program-school.html')


def page_about(shell):
    text = _text(ABOUT)
    body_html, _ = md.render(text)
    return shell('О проекте Spiral', 'что · зачем · чем не является', '<div class=guide>' + body_html + '</div>', 'program-about.html')
