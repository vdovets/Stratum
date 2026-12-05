#!/usr/bin/env python3
"""Командный пункт владельца: внутренние страницы портала core.offlinenet.io.

Собирает bot.html (команды из кода бота), resources.html (домены и стеки из
docs/inventory.md), infra.html (схема) и кладёт рядом с ручной панелью index.html.
Правила разделения сайтов — docs/portal-map.md.
"""
import os, re, html, json
from datetime import date
import checks_page
import code_page
import map_page
import md
import journal_tests
import control_page
import plugins_page

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
OUT = os.environ.get('PORTAL_OUT') or os.path.join(ROOT, 'html')
UI = os.path.join(REPO, 'projects', 'tgbridge', 'src', 'ui.js')
INVENTORY = os.path.join(REPO, 'docs', 'inventory.md')
INCIDENTS = os.path.join(REPO, 'docs', 'incidents.md')
INCIDENTS_JSON = os.path.join(REPO, 'journal', 'incidents.json')
RECON = [os.path.join(REPO, 'docs', 'recon', f)
         for f in ('gaps.md', 'matrix.md', 'registry.md', 'PLAN.md', 'FIXPLAN.md')]
TEST_PLAN = os.path.join(REPO, 'journal', 'test-plan.json')
TEST_STATUS = os.path.join(REPO, 'journal', 'test-status.json')
TEST_FINDINGS = os.path.join(REPO, 'journal', 'test-findings.json')

CSS = """
:root { --ink:#1c1c1c; --muted:#6b6b6b; --line:#dcdcdc; --bg:#fbfaf7; --accent:#2b4a6f; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.55 Georgia,'Times New Roman',serif; }
.wrap { width:100%; margin:0 auto; padding:16px 26px 22px; }
header { border-bottom:1px solid var(--line); padding-bottom:12px; margin-bottom:8px; }
h1 { font-size:20px; font-weight:normal; margin:0; letter-spacing:.5px; }
h1 a { color:inherit; text-decoration:none; }
.sub { color:var(--muted); font:11px/1.4 ui-monospace,Consolas,monospace; }
.topnav { margin:10px 0 24px; font:11.5px/1.4 ui-monospace,Consolas,monospace; }
.topnav a { margin-right:18px; }
.topnav a.active { color:var(--ink); border-bottom:1px solid var(--ink); }
a { color:var(--accent); text-decoration:none; }
a:hover { text-decoration:underline; }
h2 { font-size:11px; font-weight:normal; text-transform:uppercase; letter-spacing:1.3px;
  color:var(--muted); margin:18px 0 6px; font-family:ui-monospace,Consolas,monospace; }
table { width:100%; border-collapse:collapse; }
td, th { border-top:1px solid var(--line); padding:7px 8px; vertical-align:top; text-align:left; }
th { font:10.5px/1.4 ui-monospace,Consolas,monospace; color:var(--muted);
  text-transform:uppercase; letter-spacing:1px; border-top:none; }
td code { font:12.5px ui-monospace,Consolas,monospace; background:#f1efe9; padding:1px 4px; }
h3 { font-size:13.5px; font-weight:normal; margin:24px 0 6px; }
h4 { font-size:12px; font-weight:normal; margin:16px 0 4px; color:#4a4a4a; }
.toc { border:1px solid var(--line); background:#fff; padding:14px 20px; margin:18px 0 28px; }
.toc-title { font:10.5px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); text-transform:uppercase; letter-spacing:1px; margin-bottom:8px; }
.toc ol { margin:0; padding-left:20px; }
.toc li { padding:2px 0; }
.guide p, .guide li { max-width:80ch; }
.guide ul, .guide ol { padding-left:20px; }
pre.block { background:#f6f4ee; border:1px solid var(--line); padding:10px 12px; overflow:auto; font:11.5px/1.5 ui-monospace,Consolas,monospace; }
blockquote { margin:12px 0; padding:8px 14px; border-left:3px solid var(--line); color:var(--muted); }
hr { border:0; border-top:1px solid var(--line); margin:22px 0; }
td.d { color:var(--muted); }
.pbar { margin:10px 0 16px; }
.pbar .head { display:flex; justify-content:space-between; gap:12px;
  font:11.5px/1.4 ui-monospace,Consolas,monospace; color:#6b6b6b; }
.pbar .track { height:7px; margin-top:4px; background:#efece5; border:1px solid #dcdcdc; }
.pbar .fill { height:100%; background:#2b4a6f; }
.pbar.global .fill { background:#2f6b3f; }
.pbar.global .head { color:#1c1c1c; font-weight:bold; }
footer { margin-top:18px; border-top:1px solid var(--line); padding-top:8px;
  font:11px/1.5 ui-monospace,Consolas,monospace; color:var(--muted); }
.figure { border:1px solid var(--line); background:#fff; padding:16px; margin:14px 0 22px; overflow:auto; }
.figure svg { display:block; width:100%; height:auto; }
.lead { color:var(--muted); margin:0 0 18px; }
.meta { font:11px/1.5 ui-monospace,Consolas,monospace; color:var(--muted); margin:0 0 20px; }
details.file { border:1px solid var(--line); background:#fff; margin:0 0 10px; }
details.file summary { cursor:pointer; padding:8px 10px; font:12px/1.45 ui-monospace,Consolas,monospace; }
details.file summary .d { color:var(--muted); }
pre.hdr { margin:0; padding:8px 10px; border-top:1px solid var(--line); background:#f6f4ee;
  font:11px/1.5 ui-monospace,Consolas,monospace; white-space:pre-wrap; color:#4a4a4a; }
.codebox { overflow-x:auto; border-top:1px solid var(--line); }
table.code { width:auto; font:11.5px/1.5 ui-monospace,Consolas,monospace; }
table.code td { border:0; padding:0 10px 0 0; vertical-align:top; }
table.code td.n { width:42px; text-align:right; color:#b3ada2; user-select:none; }
table.code td.c { white-space:pre; }
.progress { border:1px solid var(--line); background:#fff; padding:14px 18px; margin:18px 0 24px;
  display:flex; gap:16px; align-items:center; flex-wrap:wrap; }
.pnum { font:26px/1 ui-monospace,Consolas,monospace; }
.pnum b { font-weight:normal; }
.pmid { flex:1; min-width:240px; }
.bar { height:10px; background:#efece4; border:1px solid var(--line); }
.bar span { display:block; height:100%; background:var(--accent); }
.pmeta { font:11px/1.6 ui-monospace,Consolas,monospace; color:var(--muted); margin-top:6px; }
.pfinal { font:12px/1.4 ui-monospace,Consolas,monospace; border:1px solid var(--line);
  padding:6px 10px; background:#f6f4ee; }
.cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:10px; }
.card { border:1px solid var(--line); background:#fff; padding:12px 14px; }
.card h4 { margin:0 0 6px; }
.card p { margin:0; color:#4a4a4a; font-size:13px; }
.chips { margin-top:8px; }
.chip { display:inline-block; font:10.5px/1.7 ui-monospace,Consolas,monospace;
  border:1px solid var(--line); padding:0 6px; margin:0 4px 4px 0; background:#fff; }
.toc-chips { margin:10px 0 18px; }
.legend { font:11px/1.6 ui-monospace,Consolas,monospace; color:var(--muted); }
.legend .lg { margin-right:14px; }
td.s { width:26px; text-align:center; }
tr.pass td.s { color:#2f6b3a; }
tr.fail td.s { color:#a33; }
.gcount { font:11px/1 ui-monospace,Consolas,monospace; color:var(--muted); }
table.tests td { font-size:12.5px; }
.note { font:10.5px/1.5 ui-monospace,Consolas,monospace; color:#a33; margin-top:4px; }
.muted { color:var(--muted); }
.fig-narrow { display:none; }
.steps { color:var(--ink); }
.exp { color:#5c5c5c; margin-top:2px; }
.exp::before { content:"→ "; color:#8a8275; }
.shell { display:grid; grid-template-columns:216px minmax(0,1fr); gap:26px; align-items:start; }
main { grid-column:2; grid-row:1; min-width:0; }
.sidenav { grid-column:1; grid-row:1; position:sticky; top:18px;
  border-right:1px solid var(--line); padding-right:18px;
  font:12px/1.55 ui-monospace,Consolas,monospace; }
.navtitle { font:10.5px/1.4 ui-monospace,Consolas,monospace; text-transform:uppercase;
  letter-spacing:1.2px; color:var(--muted); margin:0 0 10px; }
.sidenav details { margin:0 0 12px; }
.sidenav summary { cursor:pointer; color:#4a4a4a; text-transform:uppercase;
  font:10.5px/1.5 ui-monospace,Consolas,monospace; letter-spacing:1px; padding:2px 0; }
.sidenav ul { list-style:none; margin:4px 0 0; padding:0; }
.sidenav li { padding:3px 0; }
.sidenav li.active a { color:var(--ink); border-left:2px solid var(--accent);
  padding-left:7px; margin-left:-9px; }
.grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:14px 20px; }
.grid ul { list-style:none; padding:0; margin:0; }
.grid li { padding:5px 0; border-bottom:1px solid var(--line); }
.grid li:first-of-type { border-top:1px solid var(--line); }
.grid .s { display:block; color:var(--muted); font:10.5px/1.3 ui-monospace,Consolas,monospace; }
@media (max-width:860px) {
  .shell { grid-template-columns:1fr; gap:16px; }
  main, .sidenav { grid-column:auto; grid-row:auto; }
  .sidenav { position:static; border-right:0; border-bottom:1px solid var(--line); padding:0 0 10px; }
}

@media (max-width:720px) {
  .fig-wide { display:none; }
  .fig-narrow { display:block; }
  .progress { padding:12px; gap:10px; }
  .pnum { font-size:22px; }
  table.tests td { font-size:12px; padding:6px 6px; }
  table.tests td:first-child { padding-right:0; }
}
"""

NAV_TREE = [
    ('Панель', [('index.html', 'панель')]),
    ('Контроль', [('control.html', 'контроль'), ('plugins.html', 'наши плагины')]),
    ('Бот', [('bot.html', 'команды бота'), ('guide.html', 'инструкция бота'),
             ('code.html', 'код бота'), ('mobile.html', 'с телефона')]),
    ('Тесты', [('recon.html', 'сверка'), ('map.html', 'карта бота'),
               ('server-tests.html', 'тесты сервера'),
               ('security-tests.html', 'тесты безопасности'),
               ('journal-tests.html', 'журнал'), ('journal-findings.html', 'находки')]),
    ('Сервер', [('resources.html', 'ресурсы'), ('infra.html', 'инфраструктура'),
                ('https://status.offlinenet.io', 'статус · Kuma'),
                ('https://infra.offlinenet.io', 'стеки · Portainer'),
                ('https://logs.offlinenet.io', 'логи · Dozzle')]),
    ('Проект', [('incidents.html', 'инциденты'), ('https://offlinenet.tech', 'журнал'), ('https://stratum.is', 'stratum.is')]),
]


def nav(active):
    parts = ['<aside class="sidenav"><div class="navtitle">навигатор</div>']
    for group, items in NAV_TREE:
        links = ''.join(
            f'<li{" class=active" if href == active else ""}><a href="{href}">{label}</a></li>'
            for href, label in items)
        parts.append(f'<details open><summary>{group}</summary><ul>{links}</ul></details>')
    parts.append('</aside>')
    return ''.join(parts)


def shell(title, subtitle, body, active):
    return f"""<!doctype html><html lang=ru><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1">
<title>{html.escape(title)} — Stratum</title><link rel=stylesheet href=style.css></head>
<body><div class=wrap><div class=shell>
{nav(active)}
<main>
<header><h1><a href=index.html>Stratum</a></h1>
<div class=sub>{html.escape(subtitle)}</div></header>
{body}
<footer>внутренняя панель · доступ по списку · <a href="https://offlinenet.tech">журнал</a></footer>
</main>
</div></div></body></html>"""


def page_index():
    body = open(os.path.join(ROOT, 'index_body.html'), encoding='utf-8').read()
    return shell('Панель', 'внутренняя панель · доступ по списку',
                 '<div class="grid">' + body + '</div>', 'index.html')


def bot_commands():
    try:
        src = open(UI, encoding='utf-8').read()
    except OSError:
        return {}
    block = re.search(r'const BOT_COMMANDS = \[(.*?)\];', src, re.S)
    if not block:
        return {}
    groups = {}
    for cmd, desc in re.findall(r"\['([a-z_]+)', '([^']+)'\]", block.group(1)):
        group, text = desc.split(' · ', 1) if ' · ' in desc else ('Прочее', desc)
        groups.setdefault(group, []).append((cmd, text))
    return {g: groups[g] for g in ['Справка', 'Проект', 'ИИ', 'Сервер', '360', 'Прочее'] if g in groups}


def inventory_tables():
    try:
        text = open(INVENTORY, encoding='utf-8').read()
    except OSError:
        return [], [], [], []

    def table_after(heading):
        m = re.search(rf'^## {heading}\s*$(.*?)(?=^## |\Z)', text, re.S | re.M)
        if not m:
            return []
        rows = []
        for line in m.group(1).splitlines():
            line = line.strip()
            if not line.startswith('|') or set(line) <= set('|-: '):
                continue
            cells = [c.strip() for c in line.strip('|').split('|')]
            if cells and cells[0].lower() in ('домен', 'стек', 'адрес', 'таймер', 'что', 'проверка'):
                continue
            rows.append(cells)
        return rows

    # Страница ресурсов показывает всё, что важно по доступам и проверкам:
    # домены, стеки, таймеры, входы и регулярные проверки хостинга.
    return (table_after('Домены'), table_after('Стеки'),
            table_after('Таймеры'), table_after('Вход'),
            table_after('Проверки хостинга'))


def page_bot(commands):
    count = sum(len(v) for v in commands.values())
    sections = []
    for group, rows in commands.items():
        body = ''.join(f'<tr><td><code>/{c}</code></td><td class=d>{html.escape(t)}</td></tr>'
                       for c, t in rows)
        sections.append(f'<h2>{html.escape(group)}</h2><table>{body}</table>')
    body = f"""<p class=lead>Бот — тонкое окно к тому же агенту, что и веб: тема в Telegram
и вкладка в браузере смотрят в один разговор. Ниже {count} команд; список собирается
из кода бота при сборке портала. Подробный разбор со сценариями, кнопками и глоссарием —
<a href="guide.html">инструкция</a>.</p>
{''.join(sections)}"""
    return shell('Бот', f'Telegram-бот · {count} команд', body, 'bot.html')


def page_guide():
    src = open(os.path.join(ROOT, 'guide.md'), encoding='utf-8').read()
    body_html, toc = md.render(src)
    body = ('<p class=lead>Инструкция к боту: модель работы, сценарии, каждая кнопка, '
            'каждая команда, нюансы и глоссарий. Читать целиком не обязательно — '
            'в начале оглавление.</p>' + toc + '<div class=guide>' + body_html + '</div>')
    return shell('Инструкция', 'бот · сценарии, кнопки, команды, глоссарий', body, 'guide.html')

def page_mobile():
    src = open(os.path.join(ROOT, 'mobile.md'), encoding='utf-8').read()
    body_html, toc = md.render(src)
    body = ('<p class=lead>Как поставить агента на домашний экран iPhone, что это даёт '
            'и что будет дальше — своя иконка и нативное приложение.</p>' + toc +
            '<div class=guide>' + body_html + '</div>')
    return shell('С телефона', 'вход · iPhone · PWA', body, 'mobile.html')


def page_resources(domains, stacks, timers, logins, checks):
    def name_cell(value):
        """Первая колонка: технические имена — в `<code>`, человеческие подписи — текстом."""
        raw = value.strip()
        inner = raw.strip('`')
        technical = raw != inner or re.fullmatch(r'[A-Za-z0-9_./+@-]+', inner) is not None
        shown = html.escape(inner)
        return f'<code>{shown}</code>' if technical else shown

    def rows(items):
        """Две колонки: первая — имя/ID, остальное — описание через «·»."""
        return ''.join(
            f'<tr><td>{name_cell(i[0])}</td>'
            f'<td class=d>{html.escape(" · ".join(i[1:]).replace("`", ""))}</td></tr>'
            for i in items if i)

    def section(title, head, items):
        if not items:
            return ''
        return f'<h2>{title}</h2><table><tr><th>{head[0]}</th><th>{head[1]}</th></tr>{rows(items)}</table>'

    body = f"""<p class=lead>Домены, стеки, таймеры, входы и регулярные проверки. Пароли
и ключи здесь не публикуются — только места, где они лежат.</p>
<section><h2>Домены</h2><table><tr><th>домен</th><th>где DNS · назначение</th></tr>{rows(domains)}</table>
<h2>Стеки</h2><table><tr><th>стек</th><th>что внутри · тома</th></tr>{rows(stacks)}</table>
{section('Таймеры', ('таймер', 'когда · что делает'), timers)}
{section('Вход', ('что', 'адрес · механизм'), logins)}
{section('Проверки хостинга', ('проверка', 'где · периодичность · последний раз'), checks)}
<h2>Где что смотреть</h2>
<table>
<tr><td><a href="https://status.offlinenet.io">Статус</a></td><td class=d>мониторы Kuma, алерты в Telegram</td></tr>
<tr><td><a href="https://infra.offlinenet.io">Portainer</a></td><td class=d>стеки и контейнеры</td></tr>
<tr><td><a href="https://nginx.offlinenet.io">NPM</a></td><td class=d>маршруты и сертификаты</td></tr>
<tr><td><a href="https://logs.offlinenet.io">Логи</a></td><td class=d>Dozzle</td></tr>
<tr><td><a href="https://beszel.offlinenet.io">Ресурсы</a></td><td class=d>CPU, память, диск</td></tr>
<tr><td><a href="https://searxng.offlinenet.io">Поиск</a></td><td class=d>свой SearXNG; история — <a href="https://searxng.offlinenet.io/history">/history</a></td></tr>
<tr><td><a href="https://agents.offlinenet.io">Агент</a></td><td class=d>веб-интерфейс DSH</td></tr>
</table></section>"""
    return shell('Ресурсы', 'карта доменов, стеков, таймеров и доступов', body, 'resources.html')


def page_infra():
    svg = open(os.path.join(ROOT, 'infra.svg'), encoding='utf-8').read()
    body = f"""<p class=lead>Как всё связано: один вход снаружи, внутри — стеки под
Portainer, агент с веб-интерфейсом и Telegram-ботом, свои поиск и распознавание речи.</p>
<div class=figure>{svg}</div>
<h2>Принципы</h2>
<table>
<tr><td>Один вход</td><td class=d>наружу смотрят только NPM (80/443) и SSH (2222); сервисы не публикуют порты</td></tr>
<tr><td>Всё в стеках</td><td class=d>никаких <code>docker run</code> для сервисов — только compose в Portainer</td></tr>
<tr><td>Один агент</td><td class=d>веб и бот — два окна к живому агенту, а не два разных агента</td></tr>
<tr><td>Свои данные</td><td class=d>поиск и распознавание речи работают локально, без внешних API</td></tr>
<tr><td>Всё видно</td><td class=d>маршруты — в NPM, стеки — в Portainer, мониторы — в Kuma, логи — в Dozzle</td></tr>
</table>"""
    return shell('Инфраструктура', 'схема: интернет, сервисы, агент, данные', body, 'infra.html')




def page_incidents():
    try:
        text = open(INCIDENTS, encoding='utf-8').read()
    except OSError:
        text = '# Журнал инцидентов\n\nПока пусто.'
    body, toc = md.render(text)
    data = {}
    try:
        data = json.load(open(INCIDENTS_JSON, encoding='utf-8'))
    except (OSError, ValueError):
        pass
    days = None
    try:
        days = (date.today() - date.fromisoformat(data['last_incident'])).days
    except (KeyError, ValueError):
        pass
    counters = []
    if data.get('last_incident'):
        counters.append('последний: ' + data['last_incident'])
    if data.get('total') is not None:
        counters.append('всего: ' + str(data['total']))
    if days is not None:
        counters.append('дней без новых: ' + str(days))
    summary = ('<p class=lead>Счётчик для шапки журнала и разбор событий: что '
               'считаем инцидентом, что сделали и что осталось. '
               + ' · '.join(counters) + '.</p>') if counters else ''
    toc_html = f'<div class="toc"><div class="toc-title">на странице</div>{toc}</div>'
    return shell('Инциденты', 'журнал инцидентов · внутренняя страница',
                 summary + toc_html + f'<div class="guide">{body}</div>', 'incidents.html')



RECON_BLOCKS_SKIP = ("Покрытие источников",)


def recon_blocks():
    """Считает закрытые проверки по блокам матрицы: только колонки-источники S1…S7."""
    try:
        text = open(os.path.join(REPO, 'docs', 'recon', 'matrix.md'), encoding='utf-8').read()
    except OSError:
        return []
    blocks, cur = [], None
    headers = None
    for line in text.splitlines():
        s = line.strip()
        if s.startswith('## '):
            cur = {'title': s[3:].strip(), 'ok': 0, 'drift': 0, 'miss': 0,
                   'unknown': 0}
            blocks.append(cur)
            headers = None
            continue
        if not cur or not s.startswith('|'):
            if not s.startswith('|'):
                headers = None
            continue
        if re.match(r'^\|[\s:|-]+\|$', s):
            continue
        cells = [c.strip() for c in s.strip('|').split('|')]
        if headers is None:
            headers = cells
            continue
        for i, cell in enumerate(cells):
            if i >= len(headers) or not re.match(r'^S\d', headers[i]) or not cell:
                continue
            head = cell[0]
            if head == '✅': cur['ok'] += 1
            elif head == '⚠': cur['drift'] += 1
            elif head == '❌': cur['miss'] += 1
            elif head == '❓': cur['unknown'] += 1
    out = []
    for b in blocks:
        total = b['ok'] + b['drift'] + b['miss'] + b['unknown']
        if not total or b['title'].startswith('Покрытие'):
            continue
        out.append({'title': b['title'], 'closed': b['ok'], 'total': total})
    return out


def recon_bar(title, closed, total, cls=''):
    pct = int(round(100.0 * closed / total)) if total else 0
    return (f'<div class="pbar {cls}"><div class="head"><span>{html.escape(title)}</span>'
            f'<span>{closed} / {total} · {pct}%</span></div>'
            f'<div class="track"><div class="fill" style="width:{pct}%"></div></div></div>')


def recon_progress(blocks):
    if not blocks:
        return ''
    total = sum(b['total'] for b in blocks)
    closed = sum(b['closed'] for b in blocks)
    parts = [recon_bar('весь контур', closed, total, 'global')]
    parts += [recon_bar(b['title'], b['closed'], b['total']) for b in blocks]
    return '<h2>Прогресс</h2>' + ''.join(parts)


def page_recon():
    parts = []
    for path in RECON:
        try:
            text = open(path, encoding='utf-8').read()
        except OSError:
            continue
        text = re.sub(r'^#\s+', '## ', text, flags=re.M)
        body_html, _ = md.render(text)
        parts.append(body_html)
    lead = ('<p class=lead>Сверка контура: что живёт на сервере, что записано в документации '
            'и где они расходятся. Факты и доказательства; закрытые пункты помечены, '
            'открытые ждут решения. '
            'Метод и правила — <code>docs/recon/PROMPT.md</code>, повтор — <code>docs/recon/README.md</code>.</p>')
    body = lead + recon_progress(recon_blocks()) + ''.join(parts)
    return shell('Сверка', 'сверка контура · проход 1 · 2026-12-03', body, 'recon.html')


def main():
    os.makedirs(OUT, exist_ok=True)
    open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(page_index())
    open(os.path.join(OUT, 'style.css'), 'w', encoding='utf-8').write(CSS)
    cmds = bot_commands()
    open(os.path.join(OUT, 'bot.html'), 'w', encoding='utf-8').write(page_bot(cmds))
    open(os.path.join(OUT, 'guide.html'), 'w', encoding='utf-8').write(page_guide())
    open(os.path.join(OUT, 'mobile.html'), 'w', encoding='utf-8').write(page_mobile())
    try:
        open(os.path.join(OUT, 'control.html'), 'w', encoding='utf-8').write(control_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('control.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'plugins.html'), 'w', encoding='utf-8').write(plugins_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('plugins.html: сборка не удалась —', exc)
    map_html = map_page.page(cmds, shell)
    open(os.path.join(OUT, 'map.html'), 'w', encoding='utf-8').write(map_html)
    server_html = checks_page.server_page(shell)
    open(os.path.join(OUT, 'server-tests.html'), 'w', encoding='utf-8').write(server_html)
    security_html = checks_page.security_page(shell)
    open(os.path.join(OUT, 'security-tests.html'), 'w', encoding='utf-8').write(security_html)
    domains, stacks, timers, logins, checks = inventory_tables()
    open(os.path.join(OUT, 'resources.html'), 'w', encoding='utf-8').write(
        page_resources(domains, stacks, timers, logins, checks))
    open(os.path.join(OUT, 'infra.html'), 'w', encoding='utf-8').write(page_infra())
    open(os.path.join(OUT, 'incidents.html'), 'w', encoding='utf-8').write(page_incidents())
    plan = journal_tests.read_json(journal_tests.PLAN, {'groups': []})
    status = journal_tests.read_json(journal_tests.STATUS, {})
    findings = journal_tests.read_json(journal_tests.FINDINGS, {'items': []})
    open(os.path.join(OUT, 'journal-tests.html'), 'w', encoding='utf-8').write(
        journal_tests.page(plan, status, findings, shell))
    open(os.path.join(OUT, 'journal-findings.html'), 'w', encoding='utf-8').write(
        journal_tests.findings_page(findings, shell))
    open(os.path.join(OUT, 'recon.html'), 'w', encoding='utf-8').write(page_recon())
    code_html = code_page.page(REPO, shell)
    open(os.path.join(OUT, 'code.html'), 'w', encoding='utf-8').write(code_html)
    print(f'portal built: {sum(len(v) for v in cmds.values())} commands, '
          f'{len(domains)} domains, {len(stacks)} stacks, code {len(code_html) // 1024} КБ, '
          f'map {len(map_html) // 1024} КБ, server {len(server_html) // 1024} КБ, '
          f'security {len(security_html) // 1024} КБ')


if __name__ == '__main__':
    main()
