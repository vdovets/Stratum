#!/usr/bin/env python3
"""Страница «Карта бота»: блок-схема, подсистемы и прогресс прогона тестов.

Источники, а не копии:
  • состав тестов — docs/tgbridge-test-plan.md (ID, шаги, ожидание);
  • статусы прогона — docs/portal/test-status.json (его правит агент по отчётам);
  • команды — projects/tgbridge/src/ui.js через build.bot_commands().

Страница статическая: галки не «кликаются», их ставит агент после прогона.
"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
PLAN = os.path.join(REPO, 'docs', 'tgbridge-test-plan.md')
STATUS = os.path.join(ROOT, 'test-status.json')

GROUPS = ['T-00', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M']
ICON = {'pass': '✅', 'fail': '❌', 'todo': '○'}

KIND = {
    'tg': ('#e6eff7', '#a9c1d6'),
    'in': ('#eef3f8', '#b9c9d8'),
    'core': ('#f8f2e7', '#d8c9a8'),
    'dsh': ('#eaf2ea', '#b9cfb9'),
    'out': ('#f4eef7', '#cdbcd8'),
}


def load_status():
    try:
        raw = json.load(open(STATUS, encoding='utf-8'))
    except (OSError, ValueError):
        raw = {}
    out = {}
    for key, value in raw.items():
        if key.startswith('_'):
            continue
        if isinstance(value, str):
            out[key] = {'status': value}
        elif isinstance(value, dict):
            out[key] = value
    return out


def norm_status(value):
    st = (value or {}).get('status', 'todo')
    return st if st in ICON else 'todo'


def parse_plan():
    """Вернуть [(код, заголовок, [(ID, шаги, ожидаемо)])] строго в порядке плана."""
    text = open(PLAN, encoding='utf-8').read()
    sections = []
    pattern = re.compile(r'^## ((?:T-00)|[A-M])\. ([^\n]+)\n(.*?)(?=^## |\Z)', re.S | re.M)
    for match in pattern.finditer(text):
        code, title, body = match.group(1), match.group(2).strip(), match.group(3)
        rows = []
        for line in body.splitlines():
            if not re.match(r'^\|\s*T-\d', line):
                continue
            cells = [c.strip() for c in line.strip().strip('|').split('|')]
            if len(cells) < 3:
                continue
            rows.append((cells[0], cells[1], cells[2]))
        if rows:
            sections.append((code, title, rows))
    return sections


def _text(x, y, value, size=11, weight='normal', fill='#1c1c1c', anchor='middle'):
    return (f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" '
            f'font-weight="{weight}" font-family="ui-monospace,Consolas,monospace">'
            f'{html.escape(value)}</text>')


def _node(x, y, w, h, title, subs, kind):
    fill, stroke = KIND[kind]
    cx = x + w / 2
    parts = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" '
             f'fill="{fill}" stroke="{stroke}" stroke-width="1"/>',
             _text(cx, y + 22, title, 12, 'bold')]
    for i, sub in enumerate(subs[:2]):
        parts.append(_text(cx, y + 38 + i * 13, sub, 9.5, 'normal', '#5c5c5c'))
    return ''.join(parts)


def _line(x1, y1, x2, y2, dashed=False):
    dash = ' stroke-dasharray="4 3"' if dashed else ''
    return (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#8a8275" '
            f'stroke-width="1.2"{dash}/>')


def _arrow(x1, y1, x2, y2, dashed=False):
    dash = ' stroke-dasharray="4 3"' if dashed else ''
    return (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#8a8275" '
            f'stroke-width="1.2"{dash} marker-end="url(#a)"/>')


def svg_wide():
    """Блок-схема для десктопа: пять обработчиков в ряд, ширина 960."""
    handlers = [(24, 'Команды', ['commands.js', 'справка, меню, блоки']),
                (204, 'Задача и очередь', ['tasks.js', '1 ход на тему · 2 слота']),
                (384, 'Вопрос агента', ['ask_user_question', 'кнопки · ответ текстом']),
                (564, 'Подтверждения', ['approvals :8098', 'ap:allow · ap:deny']),
                (744, 'Вложения и голос', ['inbox ≤ 20 МБ', 'STT → задача'])]
    centers = [x + 84 for x, _, _ in handlers]

    parts = [
        '<svg viewBox="0 0 960 760" role="img" aria-label="Блок-схема бота">',
        '<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" '
        'markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#8a8275"/></marker></defs>',
        _node(300, 16, 360, 64, 'Telegram', ['группа «Stratum chat ai»: тема = сессия',
                                            'личка = дежурный чат'], 'tg'),
        _node(300, 100, 360, 52, 'Поллер getUpdates', ['один процесс · без 409 Conflict'], 'in'),
        _node(300, 172, 360, 52, 'Доступ и роли', ['ALLOWED_CHATS / ALLOWED_USERS · owner / viewer'], 'core'),
        _node(210, 244, 540, 56, 'Маршрутизатор',
              ['команда · задача · кнопка · вложение · голос · ответ на вопрос'], 'core'),
        _node(300, 430, 360, 56, 'Транспорт', ['api: тонкий клиент · headless: fallback'], 'core'),
        _node(280, 516, 400, 64, 'DSH web — процесс dsh',
              ['сессии, инструменты, журнал', 'вопросы и подтверждения'], 'dsh'),
        _node(120, 612, 340, 64, 'Ответ в тему', ['шаги, ⏱, «Ещё что-нибудь?»',
                                                  'кнопки: статус/логи/mini app/стоп'], 'out'),
        _node(500, 612, 340, 64, 'Зеркало watcher', ['follow · дедуп 500 id',
                                                     'догон по курсору после разрыва'], 'out'),
        _node(300, 706, 360, 52, 'Та же тема Telegram', ['оба окна смотрят в один разговор'], 'tg'),
    ]
    for x, title, subs in handlers:
        parts.append(_node(x, 330, 168, 64, title, subs, 'core'))

    # вертикальный ствол
    parts += [_arrow(480, 80, 480, 100), _arrow(480, 152, 480, 172),
              _arrow(480, 224, 480, 244), _line(480, 300, 480, 312)]
    # шина к обработчикам
    parts.append(_line(centers[0], 312, centers[-1], 312))
    parts += [_arrow(cx, 312, cx, 330) for cx in centers]
    # шина обратно к транспорту
    parts += [_line(cx, 394, cx, 414) for cx in centers]
    parts.append(_line(centers[0], 414, centers[-1], 414))
    parts += [_arrow(480, 414, 480, 430), _arrow(480, 486, 480, 516)]
    # дш → два выхода
    parts.append(_line(480, 580, 480, 596))
    parts.append(_line(290, 596, 670, 596))
    parts += [_arrow(290, 596, 290, 612), _arrow(670, 596, 670, 612)]
    # выходы → та же тема
    parts += [_line(290, 676, 290, 690), _line(670, 676, 670, 690)]
    parts.append(_line(290, 690, 670, 690))
    parts.append(_arrow(480, 690, 480, 706))
    parts.append(_text(496, 505, 'HTTP /api + WS /api/remote.mux', 9.5, 'normal', '#6b6b6b', 'start'))
    parts.append('</svg>')
    return ''.join(parts)


CARDS = [
    ('Вход и доступ',
     'Поллер забирает обновления и проверяет чат и человека до разбора команды. '
     'Viewer видит статусы и читает, но не даёт задач; опасные действия — только owner.',
     ['/id', '/role', '/users', '/link']),
    ('Проект и сессии',
     'Тема = сессия. Привязка живёт в state.bindings (одна primary на сессию в чате), '
     'reconcile сверяет её с session/list и живостью темы раз в 5 минут.',
     ['/new', '/sessions', '/open', '/rebind', '/unbind', '/bindings', '/title', '/retitle',
      '/history', '/area', '/sync', '/sync_auto', '/delete', '/cleanup', '/publish']),
    ('Ход и очередь',
     'Один ход на тему и не больше двух одновременно; лишнее ждёт с позицией в очереди. '
     '/stop снимает текущий ход темы и её задачи из очереди.',
     ['/queue', '/stop']),
    ('Вопросы и подтверждения',
     'Карточка ask_user_question с кнопками и «Пропустить»; подтверждения приходят '
     'из плагина на :8098, таймаут 15 минут и фолбэк в веб.',
     []),
    ('Вложения и голос',
     'Фото и документы кладутся в /workspace/inbox (≤ 20 МБ, исполняемые отклоняются), '
     'голосовое распознаётся локальным STT и уходит агенту текстом.',
     ['/file', '/files', '/export']),
    ('ИИ',
     'Ответы, модель, токены и цель сессии; поиск идёт через свой SearXNG, '
     'метрики моста — счётчики текущего запуска.',
     ['/model', '/usage', '/goal', '/plugins', '/search', '/searches', '/metrics']),
    ('Сервер',
     'Чтение состояния через ops-runner (restic, docker ps) и Portainer; '
     'рестарт и обновление — только по кнопке подтверждения.',
     ['/status', '/server', '/health', '/containers', '/certs', '/alerts', '/logs',
      '/backup', '/restart', '/update', '/deploy']),
    ('Яндекс 360',
     'Почта, календарь, Диск и встречи — тонкими запросами к API, без хранения данных.',
     ['/mail', '/calendar', '/disk', '/meetings']),
    ('Наблюдаемость',
     '/health отдаёт JSON для Kuma, /metrics — человеческий экран; счётчики обнуляются '
     'при рестарте, история — журнал DSH и логи контейнера.',
     []),
]


def progress_block(sections, statuses):
    total = sum(len(rows) for _, _, rows in sections)
    counts = {'pass': 0, 'fail': 0, 'todo': 0}
    for _, _, rows in sections:
        for tid, _, _ in rows:
            counts[norm_status(statuses.get(tid))] += 1
    done = counts['pass'] + counts['fail']
    pct = (counts['pass'] / total * 100) if total else 0
    final = '✅ прогон закрыт' if counts['pass'] == total else f'осталось {total - counts["pass"]}'
    return f"""
<div class="progress">
  <div class="pnum"><b>{counts['pass']}</b> / {total}</div>
  <div class="pmid">
    <div class="bar"><span style="width:{pct:.1f}%"></span></div>
    <div class="pmeta">✅ пройдено {counts['pass']} · ❌ провалено {counts['fail']} ·
      ○ не проверено {counts['todo']} · проверено {done} из {total}</div>
  </div>
  <div class="pfinal">{final}</div>
</div>"""


KNOBS = [
    ('h:<команда>', 'клавиатура /help', 'выполняет команду и присылает её ответ'),
    ('menu:<раздел>', '/menu', 'показывает команды раздела'),
    ('qa:<индекс> · qa:skip', 'карточка вопроса', 'ответ на ask_user_question или «Пропустить»'),
    ('ap:allow:<id> · ap:deny:<id>', 'карточка подтверждения', 'разрешить или отклонить действие'),
    ('vc:send · vc:edit · vc:cancel', 'черновик голосового', 'отправить, поправить, отменить'),
    ('bd:sync · bd:unbind · bd:alias · bd:to:<id>', '/bindings', 'сверить, отвязать, алиас, перенос темы'),
    ('pick:<id>', 'неоднозначный /open', 'выбрать сессию из совпадений'),
    ('del:ask · del:yes · del:no', '/delete', 'подтверждение удаления сессии'),
    ('act:restart:<…> · act:update:<…> · act:cancel', '/restart и /update',
     'выполнить опасное действие или отменить'),
    ('sync:go · sync:cancel', '/sync', 'создать темы или отменить'),
    ('stop', 'кнопка под ответом', 'то же, что /stop'),
]


def knobs_table():
    rows = ''.join(
        f'<tr><td><code>{html.escape(name)}</code></td><td class=d>{html.escape(where)}</td>'
        f'<td>{html.escape(what)}</td></tr>' for name, where, what in KNOBS)
    return ('<table><tr><th>callback</th><th>откуда</th><th>что делает</th></tr>'
            + rows + '</table>')


def cards_html():
    out = ['<div class="cards">']
    for title, text, chips in CARDS:
        chip = ''.join(f'<span class="chip">{html.escape(c)}</span>' for c in chips)
        out.append(f'<div class="card"><h4>{html.escape(title)}</h4>'
                   f'<p>{html.escape(text)}</p>'
                   f'<div class="chips">{chip}</div></div>')
    out.append('</div>')
    return ''.join(out)


def commands_table(commands):
    rows = []
    for group, items in commands.items():
        chips = ''.join(f'<span class="chip">/{html.escape(c)}</span>' for c, _ in items)
        rows.append(f'<tr><td>{html.escape(group)}</td><td class=d>{len(items)}</td>'
                    f'<td>{chips}</td></tr>')
    return ('<table><tr><th>блок</th><th>N</th><th>команды (описания — '
            '<a href="bot.html">/bot.html</a>)</th></tr>' + ''.join(rows) + '</table>')


def tests_html(sections, statuses):
    total = sum(len(rows) for _, _, rows in sections)
    toc = []
    for code, title, rows in sections:
        passed = sum(1 for tid, _, _ in rows if norm_status(statuses.get(tid)) == 'pass')
        toc.append(f'<a class="chip" href="#g-{code}">{code} · {passed}/{len(rows)}</a>')
    out = ['<p class="legend"><span class="lg pass">✅ пройден</span>'
           '<span class="lg fail">❌ провален — есть баг</span>'
           '<span class="lg todo">○ не проверен</span>'
           f'<span class="lg muted">всего {total} проверок</span></p>',
           '<div class="toc-chips">' + ''.join(toc) + '</div>']
    for code, title, rows in sections:
        passed = sum(1 for tid, _, _ in rows if norm_status(statuses.get(tid)) == 'pass')
        out.append(f'<h3 id="g-{code}">{html.escape(code)}. {html.escape(title)} '
                   f'<span class="gcount">{passed}/{len(rows)}</span></h3>')
        body = []
        for tid, steps, expected in rows:
            st = norm_status(statuses.get(tid))
            note = (statuses.get(tid) or {}).get('note', '')
            note_html = f'<div class="note">{html.escape(str(note))}</div>' if note else ''
            body.append(
                f'<tr class="{st}"><td class=s>{ICON[st]}</td>'
                f'<td><code>{tid}</code>{note_html}</td>'
                f'<td><div class=steps>{html.escape(steps)}</div>'
                f'<div class=exp>{html.escape(expected)}</div></td></tr>')
        out.append('<table class="tests"><tr><th></th><th>ID</th><th>шаги · ожидаемо</th></tr>'
                   + ''.join(body) + '</table>')
    return ''.join(out)


def svg_narrow():
    """Та же схема для телефона: один столбец, крупный текст, без горизонтальной прокрутки."""
    parts = [
        '<svg viewBox="0 0 420 740" role="img" aria-label="Блок-схема бота">',
        '<defs><marker id="b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" '
        'markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#8a8275"/></marker></defs>',
        _node(30, 10, 360, 56, 'Telegram', ['тема = сессия · личка = дежурный чат'], 'tg'),
        _node(30, 88, 360, 52, 'Поллер getUpdates', ['один процесс · без 409'], 'in'),
        _node(30, 162, 360, 52, 'Доступ и роли', ['ALLOWED_* · owner / viewer'], 'core'),
        _node(30, 236, 360, 66, 'Маршрутизатор',
              ['команда · задача · вопрос', 'подтверждение · вложение · голос'], 'core'),
        _node(30, 324, 360, 66, 'Разбор в handlers',
              ['commands.js · tasks.js', 'вложения, голос, вопросы'], 'core'),
        _node(30, 412, 360, 52, 'Транспорт', ['api: тонкий клиент · headless: fallback'], 'core'),
        _node(30, 486, 360, 60, 'DSH web — процесс dsh', ['сессии, инструменты, журнал'], 'dsh'),
        _node(30, 568, 170, 64, 'Ответ в тему', ['шаги, ⏱, кнопки'], 'out'),
        _node(220, 568, 170, 64, 'Зеркало watcher', ['follow · дедуп'], 'out'),
        _node(30, 656, 360, 52, 'Та же тема Telegram', ['оба окна — один разговор'], 'tg'),
    ]
    for y1, y2 in [(66, 88), (140, 162), (214, 236), (302, 324), (390, 412), (464, 486)]:
        parts.append(f'<line x1="210" y1="{y1}" x2="210" y2="{y2}" stroke="#8a8275" '
                     f'stroke-width="1.2" marker-end="url(#b)"/>')
    parts += [
        '<line x1="210" y1="546" x2="210" y2="556" stroke="#8a8275" stroke-width="1.2"/>',
        '<line x1="115" y1="556" x2="305" y2="556" stroke="#8a8275" stroke-width="1.2"/>',
        '<line x1="115" y1="556" x2="115" y2="568" stroke="#8a8275" stroke-width="1.2" marker-end="url(#b)"/>',
        '<line x1="305" y1="556" x2="305" y2="568" stroke="#8a8275" stroke-width="1.2" marker-end="url(#b)"/>',
        '<line x1="115" y1="632" x2="115" y2="644" stroke="#8a8275" stroke-width="1.2"/>',
        '<line x1="305" y1="632" x2="305" y2="644" stroke="#8a8275" stroke-width="1.2"/>',
        '<line x1="115" y1="644" x2="305" y2="644" stroke="#8a8275" stroke-width="1.2"/>',
        '<line x1="210" y1="644" x2="210" y2="656" stroke="#8a8275" stroke-width="1.2" marker-end="url(#b)"/>',
        '</svg>',
    ]
    return ''.join(parts)


def page(commands, shell):
    sections = parse_plan()
    statuses = load_status()
    body = f"""
{progress_block(sections, statuses)}
<p class=lead>Одна карта: как сообщение идёт от Telegram до агента и обратно, из каких
подсистем состоит бот и насколько продвинулся прогон тестов. Состав проверок берётся
из <a href="https://github.com/vdovets/Stratum/blob/main/docs/tgbridge-test-plan.md">плана</a>
при сборке, галки — из
<code>docs/portal/test-status.json</code>.</p>

<h2>Блок-схема</h2>
<div class="figure fig-wide">{svg_wide()}</div>
<div class="figure fig-narrow">{svg_narrow()}</div>
<p class=muted>Сплошная линия — путь сообщения; выходы «ответ» и «зеркало» сходятся
в той же теме: ответ на ход из бота отправляет <code>tasks.js</code>, ответ из веба —
watcher.</p>

<h2>Подсистемы</h2>
{cards_html()}

<h2>Команды по блокам</h2>
{commands_table(commands)}

<h2>Кнопки</h2>
{knobs_table()}

<h2>Прогон тестов</h2>
<p class=lead>Проверки выполняет владелец в темах Test и Test2. Агент принимает FAIL
в формате плана, разбирает причину и после согласования чинит отдельной веткой; статус
на этой странице обновляется вместе с разбором.</p>
{tests_html(sections, statuses)}
<p class=muted>Статусы: <code>docs/portal/test-status.json</code>. Пока проверка не
отмечена, она считается непройденной — «финальная галка» появляется только при
{sum(len(r) for _, _, r in sections)} из {sum(len(r) for _, _, r in sections)} ✅.</p>
"""
    return shell('Карта бота', 'схема · подсистемы · прогресс прогона тестов', body, 'map.html')
