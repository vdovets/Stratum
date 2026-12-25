"""Страница «Портал-цикл»: состояние регламента, решения, улучшения, модель.

Данные — docs/recon/loop/state.json, docs/improvements.json (area «Портал»)
и docs/reports/portal-loop/*.md. Схема — docs/portal/loop.svg.
"""
import os
import re
import json
import html
from datetime import datetime, timezone

STATUS = {
    'new': 'ждёт решения',
    'accepted': 'принято',
    'done': 'сделано',
    'rejected': 'отклонено',
    'later': 'позже',
    'rolled_back': 'откачено',
}

DECISIONS = [
    ('mailbox', 'Ящик'),
    ('autonomy', 'Автономность'),
    ('cadence', 'Ритм'),
    ('page', 'Страница'),
    ('deploy', 'Деплой'),
    ('watchdog', 'Страж'),
]


def _load(path, default):
    try:
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def _short(ts):
    text = str(ts or '').replace('T', ' ')
    for tail in ('+03:00', 'Z'):
        text = text.replace(tail, '')
    match = re.match(r'(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})', text.strip())
    if match:
        return f'{match.group(3)}.{match.group(2)} {match.group(4)}:{match.group(5)}'
    return text.strip() or '—'


def _dt(value):
    try:
        return datetime.fromisoformat(str(value).replace('Z', '+00:00'))
    except (TypeError, ValueError):
        return None


def _ring(state):
    """Кольцо пульса: сколько прошло от прошлого прогона до следующего."""
    last = _dt(state.get('last_run'))
    nxt = _dt(state.get('next_run'))
    pct = 0
    if last and nxt and nxt > last:
        now = datetime.now(timezone.utc)
        pct = (now - last).total_seconds() / (nxt - last).total_seconds() * 100
        pct = max(0, min(100, pct))
    color = '#2f6b3a' if pct < 85 else ('#c08a1e' if pct < 100 else '#a33')
    dash = round(188.5 * pct / 100, 1)
    return (f'<div class=note style="display:flex;gap:18px;align-items:center">'
            f'<svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">'
            f'<circle cx="38" cy="38" r="30" fill="none" stroke="#e6e2d8" stroke-width="8"/>'
            f'<circle cx="38" cy="38" r="30" fill="none" stroke="{color}" stroke-width="8" '
            f'stroke-linecap="round" stroke-dasharray="{dash} 188.5" '
            f'transform="rotate(-90 38 38)"/>'
            f'<text x="38" y="43" text-anchor="middle" font-size="13" fill="#1c1c1c">'
            f'{int(pct)}%</text></svg>'
            f'<div><b>Пульс недели</b><br><span class=meta>'
            f'от прогона к прогону; кольцо заполняется по времени</span></div></div>')


def page(shell, meta, repo, improvements_path, version, pages):
    loop_dir = os.path.join(repo, 'docs', 'recon', 'loop')
    state = _load(os.path.join(loop_dir, 'state.json'), {})
    base = state.get('baseline') or {}
    registry = _load(improvements_path, {})
    items = [i for i in (registry.get('items') or [])
             if isinstance(i, dict) and i.get('area') == 'Портал']

    try:
        with open(os.path.join(repo, 'docs', 'portal', 'loop.svg'), encoding='utf-8') as fh:
            svg = fh.read()
    except OSError:
        svg = ''

    try:
        reports = sorted(os.listdir(os.path.join(repo, 'docs', 'reports', 'portal-loop')),
                         reverse=True)[:5]
    except OSError:
        reports = []

    decision_rows = []
    for key, label in DECISIONS:
        value = (state.get('decisions') or {}).get(key)
        shown = {"additive": "аддитивные доки/проверки", "weekly+daily": "недельный + ежедневный",
                 "yes": "да"}.get(str(value), str(value)) if value else ''
        cell = html.escape(shown) if shown else '<span class=chip>ждёт решения</span>'
        decision_rows.append(f'<tr><td>{label}</td><td class=d>{cell}</td></tr>')

    metrics = [
        ('Версия портала', version),
        ('Страниц', pages),
        ('Открытых расхождений', base.get('open_gaps', '—')),
        ('Мёртвых ссылок', base.get('broken_links', '—')),
        ('Прод-коммит', base.get('prod_commit', '—')),
        ('Сборка', f"{base.get('build_seconds', '—')} с"),
        ('Журнал выкладок', base.get('deploy_log_lag', '—')),
    ]
    metric_rows = ''.join(f'<tr><td>{html.escape(str(k))}</td>'
                          f'<td class=d>{html.escape(str(v))}</td></tr>' for k, v in metrics)

    imp_rows = []
    for item in sorted(items, key=lambda i: str(i.get('id') or '')):
        status = STATUS.get(item.get('status'), item.get('status') or '—')
        imp_rows.append(
            f'<tr><td class=d><code>{html.escape(str(item.get("id") or ""))}</code></td>'
            f'<td class=d>{html.escape(str(item.get("date") or ""))}</td>'
            f'<td>{html.escape(str(item.get("title") or ""))}</td>'
            f'<td class=d>{html.escape(status)}</td>'
            f'<td class=d>{html.escape(str(item.get("note") or ""))}</td></tr>')
    imp_html = ('<table><tr><th>ID</th><th>дата</th><th>что</th><th>статус</th>'
                '<th>где видно</th></tr>' + ''.join(imp_rows) + '</table>'
                if imp_rows else '<p class=meta>улучшений портала пока нет</p>')

    run_rows = []
    for run in state.get('runs') or []:
        run_rows.append(f'<tr><td class=d>{html.escape(_short(run.get("at")))}</td>'
                        f'<td>{html.escape(str(run.get("summary") or ""))}</td>'
                        f'<td class=d>{html.escape(str(run.get("result") or ""))}</td></tr>')
    for name in reports:
        run_rows.append(f'<tr><td class=d>{html.escape(name[:10])}</td>'
                        f'<td><code>docs/reports/portal-loop/{html.escape(name)}</code></td>'
                        f'<td class=d>отчёт</td></tr>')
    runs_html = ('<table><tr><th>когда</th><th>что</th><th>итог</th></tr>'
                 + ''.join(run_rows) + '</table>'
                 if run_rows else '<p class=meta>прогонов ещё не было</p>')

    last = _short(state.get('last_run')) if state.get('last_run') else 'ещё не было — база 09.12'
    nxt = _short(state.get('next_run')) if state.get('next_run') else '13.12 10:00'
    pulse = state.get('pulse') or {}
    pulse_last = _short(pulse.get('last')) if pulse.get('last') else '—'
    pulse_next = _short(pulse.get('next')) if pulse.get('next') else '—'
    figure = f'<div class=figure>{svg}</div>' if svg else ''

    body = f"""<p class=lead>Недельный регламент портала: наблюдает, находит причину,
предлагает не больше трёх улучшений, внедряет обратимый шаг и измеряет эффект.
Память — между прогонами; без «да» владельца не деплой и не ослабление проверок.</p>
{meta('docs/recon/loop/state.json')}
<div class=note><b>Последний прогон:</b> {html.escape(last)} ·
<b>следующий:</b> {html.escape(nxt)} ·
<b>ритм:</b> {html.escape({'weekly': 'недельный', 'daily': 'ежедневный'}.get(state.get('cadence'), 'недельный'))}</div>
{_ring(state)}
<div class=note id=pulse><b>Пульс:</b> последний {html.escape(pulse_last)} · следующий {html.escape(pulse_next)} <span class=meta>(pulse.last / pulse.next)</span></div>
<h2>Метрики</h2><table><tr><th>метрика</th><th>значение</th></tr>{metric_rows}</table>
<h2>Решения владельца</h2><table><tr><th>решение</th><th>статус</th></tr>{''.join(decision_rows)}</table>
<h2>Улучшения портала</h2>{imp_html}
<h2>Модель</h2>{figure}
<h2>Прогоны</h2>{runs_html}
<h2>Как это работает</h2>
<table><tr><th>#</th><th>шаг</th></tr>
<tr><td>1</td><td class=d>Наблюдение: сборка, ссылки, свежесть, контур, инциденты — только чтение.</td></tr>
<tr><td>2</td><td class=d>Диагноз: одна причина на группу находок, «5 почему», тег класса.</td></tr>
<tr><td>3</td><td class=d>Изменение: ≤3, обратимые, с метрикой до/после; прод — после «да».</td></tr>
<tr><td>4</td><td class=d>Память: реестр, состояние и журнал; следующий прогон читает их первыми.</td></tr>
</table>
<p class=meta>Устав — <a href="https://github.com/vdovets/Stratum/blob/main/docs/recon/loop/CHARTER.md">CHARTER.md</a> ·
задание — <a href="https://github.com/vdovets/Stratum/blob/main/docs/recon/loop/PROMPT.md">PROMPT.md</a> ·
модель — <a href="https://github.com/vdovets/Stratum/blob/main/docs/recon/loop/model.md">model.md</a> ·
общий реестр — <a href="improvements.html">улучшения</a></p>"""
    return shell('Портал-цикл', 'регламент · улучшения · память', body, 'portal-loop.html')
