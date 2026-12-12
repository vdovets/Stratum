#!/usr/bin/env python3
"""Страницы аналитики: восемь графиков из настоящих данных.

Источник — docs/portal/analytics.json (снимок, собран scripts/analytics.mjs).
Страниц девять: обзор и по одной на каждый график. JS нет: столбики рисуются
SVG при сборке, числа подписаны. Демо-данных нет — если источник пуст, страница
так и говорит.
"""
import html
import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'analytics.json')

SLUGS = ['spiral', 'debts', 'traffic', 'uptime', 'code', 'recon', 'prs', 'ci']

TITLES = {
    'spiral': 'Спираль: находки стражей',
    'debts': 'Долги: очередь и её размер',
    'traffic': 'Трафик портала',
    'uptime': 'Живость контура',
    'code': 'Код: где работают',
    'recon': 'Кросс-тест контура',
    'prs': 'Портфель PR',
    'ci': 'Здоровье проверок',
}

WHY = {
    'spiral': 'Показать, повторяются ли одни и те же уроки: если находки одного класса '
              'идут месяц за месяцем, проверка не работает, а запись в журнал работает.',
    'debts': 'Показать, сколько долгов копится и как быстро они закрываются. '
             'Это единственный график, который заставляет разбирать бэклог.',
    'traffic': 'Показать, какими страницами портала реально пользуются, '
               'а какие никто не открывает.',
    'uptime': 'Показать, какие таймеры и проверки на хосте падают, не читая логи.',
    'code': 'Показать, какие каталоги растут, а какие застыли.',
    'recon': 'Показать состояние сверки контура по матрице: проверено, расходится, нет.',
    'prs': 'Показать, сколько PR открывается и вливается и сколько времени они живут.',
    'ci': 'Показать, какие проверки краснеют чаще других: шум или настоящие поломки.',
}

HOW = {
    'spiral': 'Столбик — календарная неделя (с понедельника). Высота — число карточек находок за неделю. '
              'Строка «повторов» — сколько находок ссылаются на прошлые (поле repeat_of).',
    'debts': 'Два столбика: открытые и закрытые пункты. Нарезка по приоритету — P1 ломает человека, P2 серьёзно, P3 мелочь.',
    'traffic': 'Визит — уникальный адрес клиента за день, просмотр — успешный запрос страницы. '
               'Топ страниц считает только страницы, не файлы стилей.',
    'uptime': 'Каждый таймер даёт одну отметку: ok, fail или неизвестно. '
              'Источник — снимок состояния, сделанный при последнем прогоне задач.',
    'code': 'Месяц по горизонтали, высота столбика — сколько строк добавлено и удалено за месяц во всех каталогах сразу.',
    'recon': 'Проверено (✅), расходится (⚠️), нет (❌), не проверено (❓). '
             'Считается по ячейкам матрицы, а не по памяти.',
    'prs': 'Столбик — сколько PR влито в этот день за последние две недели; рядом таблица «открыто и влито», а медиана показывает, сколько часов PR живёт до мержа.',
    'ci': 'Для каждого workflow: сколько прогонов и какая доля не закончилась успехом.',
}

MEAN = {
    'spiral': 'Рост повторов при неизменном числе находок — плохой знак: значит лечим следствия. '
              'Падение находок без снижения P1 — тоже: проверка ослабла.',
    'debts': 'Если открытых больше, чем закрытых, — очередь растёт. Хорошая динамика: закрытых за неделю больше, чем открытых.',
    'traffic': 'Страницы, которых нет в топе, либо новые, либо ненужные: кандидаты на удаление.',
    'uptime': 'Любой fail — повод смотреть, что сломалось. Неизвестно — значит мониторинг сам не работает.',
    'code': 'Провал объёма правок при живом бэклоге — работа идёт в обсуждениях, а не в коде; резкий рост — большая переделка.',
    'recon': 'Расхождения надо либо починить, либо осознанно waive: решение владельца.',
    'prs': 'Длинная медиана — PR стоят из-за проверок или ожидания владельца. Короткая — работа идёт мелкая.',
    'ci': 'Высокая доля красных при стабильном коде — проверка шумит и перестаёт быть сигналом.',
}

NOTHING = '<p>Данных нет: источник пуст или недоступен. Это не «ноль» — это «не считали».</p>'


def load():
    if not os.path.exists(SOURCE):
        return None
    with open(SOURCE, encoding='utf-8') as handle:
        return json.load(handle)


def _num(value):
    if isinstance(value, float):
        return ('%.1f' % value).replace('.', ',')
    return str(value)


def bars(rows):
    """Горизонтальные столбики в SVG: [{'label', 'value'}]."""
    if not rows:
        return NOTHING
    width = 520
    row_h = 26
    height = row_h * len(rows) + 8
    peak = max([row['value'] for row in rows] or [1]) or 1
    parts = ['<svg class="chart" viewBox="0 0 %d %d" role="img" aria-label="столбики">' % (width, height)]
    for index, row in enumerate(rows):
        y = index * row_h + 4
        length = max(2, int((width - 190) * (row['value'] / peak)))
        parts.append('<text x="0" y="%d" font-size="12">%s</text>' % (y + 12, html.escape(str(row['label']))))
        parts.append('<rect x="170" y="%d" width="%d" height="16" rx="3"></rect>' % (y + 2, length))
        parts.append('<text x="%d" y="%d" font-size="12">%s</text>' % (176 + length, y + 14, html.escape(_num(row['value']))))
    parts.append('</svg>')
    return ''.join(parts)


def _table(headers, rows):
    out = ['<table><tr>']
    for title in headers:
        out.append('<th scope="col">' + html.escape(title) + '</th>')
    out.append('</tr>')
    for row in rows:
        out.append('<tr>')
        for cell in row:
            out.append('<td>' + html.escape(_num(cell)) + '</td>')
        out.append('</tr>')
    out.append('</table>')
    return ''.join(out)


def _block(page, data, snapshot):
    """Тело одной страницы: зачем, как читать, график, числа, что значит."""
    part = data.get(page) if data else None
    body = []
    body.append('<p class="lead">' + html.escape(WHY[page]) + '</p>')
    body.append('<h2>Как читать</h2><p>' + html.escape(HOW[page]) + '</p>')
    body.append('<h2>График</h2>')
    if isinstance(part, dict) and part.get('error'):
        body.append('<p>Источник недоступен: <code>' + html.escape(part['error']) + '</code>. Числа не показаны, чтобы не выдумывать.</p>')
        part = None

    if page == 'spiral' and part:
        rows = [{'label': week['week'], 'value': week['total']} for week in part.get('weeks', [])]
        body.append(bars(rows))
        body.append(_table(['Всего находок', 'из них повторов', 'P1', 'P2', 'P3'],
                           [[part.get('total', 0), part.get('repeats', 0),
                             part.get('severities', {}).get('P1', 0),
                             part.get('severities', {}).get('P2', 0),
                             part.get('severities', {}).get('P3', 0)]]))
    elif page == 'debts' and part:
        body.append(bars([{'label': 'открыто P1', 'value': part['open'].get('P1', 0)},
                          {'label': 'открыто P2', 'value': part['open'].get('P2', 0)},
                          {'label': 'открыто P3', 'value': part['open'].get('P3', 0)},
                          {'label': 'закрыто P1', 'value': part['done'].get('P1', 0)},
                          {'label': 'закрыто P2', 'value': part['done'].get('P2', 0)},
                          {'label': 'закрыто P3', 'value': part['done'].get('P3', 0)}]))
    elif page == 'traffic' and part:
        body.append(bars([{'label': day['date'], 'value': day['views']} for day in part.get('days', [])]))
        body.append('<h3>Топ страниц</h3>')
        body.append(_table(['Страница', 'Просмотры'], [[item['path'], item['views']] for item in part.get('top', [])]))
    elif page == 'uptime' and part:
        body.append(bars([{'label': 'ok', 'value': part.get('ok', 0)},
                          {'label': 'fail', 'value': part.get('fail', 0)},
                          {'label': 'неизвестно', 'value': part.get('unknown', 0)}]))
        body.append(_table(['Проверка', 'Состояние'], [[item['name'], item['status']] for item in part.get('items', [])]))
    elif page == 'code' and part:
        rows = []
        for month in part.get('months', []):
            total = sum(month.get('dirs', {}).values())
            rows.append({'label': month['month'], 'value': total})
        body.append(bars(rows))
    elif page == 'recon' and part:
        body.append(bars([{'label': 'проверено', 'value': part.get('ok', 0)},
                          {'label': 'расходится', 'value': part.get('mismatch', 0)},
                          {'label': 'нет', 'value': part.get('missing', 0)},
                          {'label': 'не проверено', 'value': part.get('unknown', 0)}]))
        body.append(_table(['Всего ячеек'], [[part.get('total', 0)]]))
    elif page == 'prs' and part:
        body.append(bars([{'label': day['date'], 'value': day['merged']} for day in part.get('days', [])]))
        body.append(_table(['Дата', 'Открыто', 'Влито'], [[d['date'], d['opened'], d['merged']] for d in part.get('days', [])]))
        if part.get('medianHours') is not None:
            body.append('<p>Медиана до мержа: <strong>' + _num(part['medianHours']) + ' ч</strong> (по ' + _num(part.get('sample', 0)) + ' PR).</p>')
    elif page == 'ci' and part:
        body.append(bars([{'label': work['name'], 'value': work['rate']} for work in part.get('workflows', [])]))
        body.append(_table(['Проверка', 'Прогонов', 'Красных', 'Доля, %'],
                           [[w['name'], w['total'], w['failed'], w['rate']] for w in part.get('workflows', [])]))
    elif part is None and not (isinstance(data, dict) and data.get(page)):
        body.append(NOTHING)

    body.append('<h2>Что значит</h2><p>' + html.escape(MEAN[page]) + '</p>')
    source = 'docs/portal/analytics.json'
    body.append('<p class="note">Источник: <code>' + source + '</code>, снимок '
                + html.escape(snapshot) + '. Обновить: <code>node scripts/analytics.mjs</code>, затем пересобрать портал.</p>')
    body.append('<p><a href="analytics.html">← вся аналитика</a></p>')
    return ''.join(body)


def _index(data, snapshot):
    body = ['<p class="lead">Восемь графиков по настоящим данным: спираль, долги, трафик, '
            'живость, код, кросс-тест, PR и проверки. Демо-данных нет — где источник молчит, '
            'страница так и пишет.</p>']
    body.append('<table><tr><th scope="col">График</th><th scope="col">Что показывает</th></tr>')
    for slug in SLUGS:
        body.append('<tr><td><a href="analytics-%s.html">%s</a></td><td>%s</td></tr>'
                    % (slug, html.escape(TITLES[slug]), html.escape(WHY[slug].split(':')[0] + '.')))
    body.append('</table>')
    body.append('<p class="note">Снимок: ' + html.escape(snapshot) + '. Источник — настоящие файлы '
                'и API: журнал находок, бэклог, журнал доступа, состояние хоста, git, матрица, GitHub.</p>')
    return ''.join(body)


def page_names():
    """Страницы аналитики: они не в меню по одной, но обязаны быть в сборке."""
    return ['analytics-' + slug + '.html' for slug in SLUGS]


def pages(shell):
    data = load() or {}
    snapshot = data.get('generatedAt', 'нет данных')
    out = [('analytics.html', shell('Аналитика', 'Настоящие числа вместо демо-данных', _index(data, snapshot), 'analytics'))]
    for slug in SLUGS:
        out.append(('analytics-' + slug + '.html',
                    shell(TITLES[slug], 'Аналитика: ' + TITLES[slug].lower(), _block(slug, data, snapshot), 'analytics')))
    return out
