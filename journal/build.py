#!/usr/bin/env python3
"""Генератор журнала Stratum: markdown -> статический HTML без зависимостей.

Дополнительно собирает страницы «Бот», «Ресурсы» и «Инфраструктура» из тех же
источников, что использует сервер: список команд парсится из bridge.js, ресурсы —
из docs/inventory.md, схема инфраструктуры — статический SVG.
"""
import os, re, html, shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
ENTRIES = os.path.join(ROOT, 'entries')
DIST = os.path.join(ROOT, 'dist')
REPO = os.path.dirname(ROOT)
BRIDGE = os.path.join(REPO, 'infra', 'tgbridge', 'bridge.js')
INVENTORY = os.path.join(REPO, 'docs', 'inventory.md')

CSS = """
:root { --ink:#1c1c1c; --muted:#6b6b6b; --line:#dcdcdc; --bg:#fbfaf7; --accent:#2b4a6f; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink);
  font:17px/1.65 Georgia,'Times New Roman',serif; }
.wrap { max-width:860px; margin:0 auto; padding:56px 24px 80px; }
header { border-bottom:1px solid var(--line); padding-bottom:18px; margin-bottom:36px; }
h1 { font-size:26px; margin:0 0 6px; font-weight:normal; letter-spacing:.2px; }
h1 a { color:inherit; text-decoration:none; }
.sub { color:var(--muted); font:13px/1.4 ui-monospace,Consolas,monospace; }
nav { margin-top:14px; font:13px/1.4 ui-monospace,Consolas,monospace; }
nav a { color:var(--accent); text-decoration:none; margin-right:16px; }
nav a.active { color:var(--ink); border-bottom:1px solid var(--ink); padding-bottom:1px; }
input[type=search] { width:100%; padding:9px 12px; margin:0 0 28px;
  border:1px solid var(--line); background:#fff; font:14px ui-monospace,Consolas,monospace; }
ul.posts { list-style:none; padding:0; margin:0; }
ul.posts li { border-top:1px solid var(--line); padding:16px 0; }
ul.posts li:last-child { border-bottom:1px solid var(--line); }
.meta { font:12px/1.4 ui-monospace,Consolas,monospace; color:var(--muted); }
.meta .tag { border:1px solid var(--line); padding:1px 6px; margin-left:6px; }
a { color:var(--accent); }
article p { margin:0 0 1em; }
article h2 { font-size:20px; font-weight:normal; margin:2em 0 .6em; }
article code { font:14px ui-monospace,Consolas,monospace; background:#f1efe9; padding:1px 4px; }
article pre { background:#f1efe9; padding:12px; overflow:auto; }
footer { margin-top:48px; border-top:1px solid var(--line); padding-top:16px;
  font:12px ui-monospace,Consolas,monospace; color:var(--muted); }
h2.sec { font-size:15px; font-weight:normal; text-transform:uppercase; letter-spacing:.14em;
  color:var(--muted); margin:44px 0 14px; font-family:ui-monospace,Consolas,monospace; }
table.grid { width:100%; border-collapse:collapse; margin:0 0 8px; }
table.grid td, table.grid th { border-top:1px solid var(--line); padding:9px 8px; vertical-align:top;
  text-align:left; }
table.grid th { font:11px/1.4 ui-monospace,Consolas,monospace; color:var(--muted);
  text-transform:uppercase; letter-spacing:.1em; border-top:none; }
table.grid td code { font:13.5px ui-monospace,Consolas,monospace; background:#f1efe9; padding:1px 4px; }
table.grid td.desc { color:var(--muted); }
.figure { border:1px solid var(--line); background:#fff; padding:18px; margin:18px 0 26px; overflow:auto; }
.figure svg { display:block; width:100%; height:auto; }
.lead { color:var(--muted); max-width:640px; }
"""

NAV = [
    ('', 'журнал'),
    ('bot.html', 'бот'),
    ('resources.html', 'ресурсы'),
    ('infra.html', 'инфраструктура'),
]


def parse(text):
    meta, body = {}, text
    if text.startswith('---'):
        _, fm, body = text.split('---', 2)
        for line in fm.strip().splitlines():
            if ':' in line:
                k, v = line.split(':', 1)
                meta[k.strip()] = v.strip()
    return meta, body.strip()


def md_to_html(md):
    out = []
    for block in re.split(r'\n\s*\n', md.strip()):
        b = html.escape(block)
        b = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', b)
        b = re.sub(r'`(.+?)`', r'<code>\1</code>', b)
        if b.startswith('- '):
            items = ''.join('<li>' + li[2:] + '</li>' for li in b.split('\n') if li.startswith('- '))
            out.append('<ul>' + items + '</ul>')
        else:
            out.append('<p>' + b.replace('\n', ' ') + '</p>')
    return '\n'.join(out)


def nav_html(active):
    parts = []
    for href, label in NAV:
        cls = ' class=active' if href == active else ''
        href = href or 'index.html'
        parts.append(f'<a href="{href}"{cls}>{label}</a>')
    return '<nav>' + ''.join(parts) + '</nav>'


def shell(title, subtitle, body, active, root_links=True):
    """Общий каркас страницы: шапка с навигацией, контент, подвал."""
    prefix = '' if active in ('', 'bot.html', 'resources.html', 'infra.html') else '../'
    links = []
    for href, label in NAV:
        cls = ' class=active' if href == active else ''
        links.append(f'<a href="{prefix}{href or "index.html"}"{cls}>{label}</a>')
    return f"""<!doctype html><html lang=ru><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1">
<title>{html.escape(title)} — Stratum</title><link rel=stylesheet href="{prefix}style.css"></head>
<body><div class=wrap><header><h1><a href="{prefix}index.html">Журнал Stratum</a></h1>
<div class=sub>{subtitle}</div><nav>{''.join(links)}</nav></header>
{body}
<footer>Stratum · инженерный дневник · <a href="https://t.me/stratum_ai">телеграм-канал</a></footer>
</div></body></html>"""


# --- источники данных для страниц -------------------------------------------

def bot_commands():
    """Команды бота — прямо из bridge.js, чтобы страница не расходилась с кодом."""
    try:
        src = open(BRIDGE, encoding='utf-8').read()
    except OSError:
        return {}
    block = re.search(r'const BOT_COMMANDS = \[(.*?)\];', src, re.S)
    if not block:
        return {}
    groups = {}
    for cmd, desc in re.findall(r"\['([a-z_]+)', '([^']+)'\]", block.group(1)):
        if ' · ' in desc:
            group, text = desc.split(' · ', 1)
        else:
            group, text = 'Прочее', desc
        groups.setdefault(group, []).append((cmd, text))
    order = ['Проект', 'ИИ', 'Сервер', '360', 'Прочее']
    return {g: groups[g] for g in order if g in groups}


def inventory_tables():
    """Домены и стеки из inventory.md: простые markdown-таблицы."""
    try:
        text = open(INVENTORY, encoding='utf-8').read()
    except OSError:
        return {'domains': [], 'stacks': []}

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
            if cells and cells[0].lower() in ('домен', 'стек', 'адрес'):
                continue
            rows.append(cells)
        return rows

    return {'domains': table_after('Домены'), 'stacks': table_after('Стеки')}


def strip_md(cell):
    cell = cell.replace('`', '')
    return html.escape(cell)


# --- страницы ----------------------------------------------------------------

def page_bot(commands, count):
    sections = []
    for group, rows in commands.items():
        body = ''.join(
            f'<tr><td><code>/{cmd}</code></td><td class=desc>{html.escape(text)}</td></tr>'
            for cmd, text in rows)
        sections.append(f'<h2 class=sec>{html.escape(group)}</h2>'
                        f'<table class=grid><tr><th>команда</th><th>что делает</th></tr>{body}</table>')
    body = f"""
<p class=lead>Бот — тонкий клиент того же агента, что и веб-интерфейс: тема в Telegram
и вкладка в браузере смотрят в один разговор. Ниже — {count} команд, сгруппированных
по смыслу. Список собирается из кода бота при каждой сборке сайта.</p>
<p class=lead>Обычная задача — просто текст. Файл — скрепкой или <code>/file</code>.
Голосовое — записью, бот распознает и покажет текст перед отправкой.</p>
{''.join(sections)}
<h2 class=sec>Как начать</h2>
<table class=grid>
<tr><td><code>/new</code></td><td class=desc>создать тему-сессию</td></tr>
<tr><td><code>/area projects/crypto</code></td><td class=desc>в какой рабочей области создавать сессию темы</td></tr>
<tr><td><code>/sync_auto /workspace</code></td><td class=desc>автоматически создавать темы для сессий области</td></tr>
<tr><td><code>/model</code></td><td class=desc>какая модель и как переключить (DeepSeek, Gemini, OpenRouter)</td></tr>
<tr><td><code>/search запрос</code></td><td class=desc>быстрый поиск в интернете через свой SearXNG</td></tr>
<tr><td><code>/link</code></td><td class=desc>ссылка для входа в веб-интерфейс</td></tr>
</table>"""
    return shell('Бот', f'Telegram-бот · {count} команд', body, 'bot.html')


def page_resources(inv):
    domains = ''.join(
        f'<tr><td><code>{strip_md(r[0])}</code></td><td class=desc>{strip_md(" · ".join(r[1:]))}</td></tr>'
        for r in inv['domains'] if r)
    stacks = ''.join(
        f'<tr><td><code>{strip_md(r[0])}</code></td><td class=desc>{strip_md(" · ".join(r[1:]))}</td></tr>'
        for r in inv['stacks'] if r)
    body = f"""
<p class=lead>Карта того, что у нас есть: домены, стеки и куда смотреть. Значения
паролей и ключей здесь не публикуются — только места, где они лежат.</p>

<h2 class=sec>Домены</h2>
<table class=grid><tr><th>домен</th><th>где DNS · назначение</th></tr>{domains or '<tr><td colspan=2 class=desc>нет данных</td></tr>'}</table>

<h2 class=sec>Стеки</h2>
<table class=grid><tr><th>стек</th><th>что внутри · тома</th></tr>{stacks or '<tr><td colspan=2 class=desc>нет данных</td></tr>'}</table>

<h2 class=sec>Где что смотреть</h2>
<table class=grid>
<tr><td><a href="https://status.offlinenet.io">Статус</a></td><td class=desc>мониторы Kuma, алерты в Telegram</td></tr>
<tr><td><a href="https://infra.offlinenet.io">Portainer</a></td><td class=desc>стеки и контейнеры</td></tr>
<tr><td><a href="https://nginx.offlinenet.io">NPM</a></td><td class=desc>маршруты и сертификаты</td></tr>
<tr><td><a href="https://core.offlinenet.io">Портал</a></td><td class=desc>быстрые ссылки (Access List)</td></tr>
<tr><td><a href="https://logs.offlinenet.io">Логи</a></td><td class=desc>Dozzle (Access List)</td></tr>
<tr><td><a href="https://searxng.offlinenet.io">Поиск</a></td><td class=desc>свой SearXNG; история — <a href="https://searxng.offlinenet.io/history">/history</a></td></tr>
<tr><td><a href="https://beszel.offlinenet.io">Ресурсы</a></td><td class=desc>CPU, память, диск</td></tr>
</table>"""
    return shell('Ресурсы', 'карта доменов, стеков и доступов', body, 'resources.html')


def page_infra():
    svg = """
<svg viewBox="0 0 820 560" xmlns="http://www.w3.org/2000/svg" font-family="ui-monospace,Consolas,monospace">
  <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
    <path d="M0,0 L10,5 L0,10 z" fill="#6b6b6b"/></marker></defs>
  <style>
    .box { fill:#fff; stroke:#c9c4b8; stroke-width:1.2; rx:8; }
    .lbl { font-size:12.5px; fill:#1c1c1c; }
    .small { font-size:10.5px; fill:#6b6b6b; }
    .zone { fill:none; stroke:#dcdcdc; stroke-dasharray:4 4; rx:10; }
    .zt { font-size:10.5px; fill:#8b8677; letter-spacing:.12em; }
    .ln { stroke:#6b6b6b; stroke-width:1.2; fill:none; marker-end:url(#a); }
    .ln2 { stroke:#6b6b6b; stroke-width:1.2; fill:none; }
  </style>

  <text x="20" y="24" class="zt">ИНТЕРНЕТ</text>
  <rect x="20" y="36" width="150" height="46" class="box"/><text x="34" y="58" class="lbl">Интернет</text>
  <text x="34" y="73" class="small">80 / 443</text>
  <path class="ln" d="M170 59 L250 59"/>

  <rect x="250" y="30" width="190" height="60" class="box"/>
  <text x="264" y="54" class="lbl">Nginx Proxy Manager</text>
  <text x="264" y="72" class="small">сертификаты · Access List</text>
  <text x="264" y="86" class="small">единственный вход снаружи</text>

  <path class="ln" d="M440 60 L520 60"/>
  <rect x="520" y="26" width="280" height="150" class="zone"/>
  <text x="536" y="44" class="zt">ВНУТРЕННЯЯ СЕТЬ proxy_net</text>

  <rect x="536" y="56" width="120" height="34" class="box"/><text x="548" y="78" class="lbl">Portainer</text>
  <rect x="664" y="56" width="120" height="34" class="box"/><text x="676" y="78" class="lbl">Uptime Kuma</text>
  <rect x="536" y="98" width="120" height="34" class="box"/><text x="548" y="120" class="lbl">Dozzle</text>
  <rect x="664" y="98" width="120" height="34" class="box"/><text x="676" y="120" class="lbl">Сервисы / заглушки</text>
  <rect x="536" y="140" width="248" height="26" class="box"/><text x="548" y="157" class="small">SearXNG · Access List · поиск и история</text>

  <text x="20" y="216" class="zt">АГЕНТ</text>
  <rect x="20" y="230" width="230" height="120" class="box"/>
  <text x="34" y="254" class="lbl">dsh web</text>
  <text x="34" y="272" class="small">агенты · сессии · инструменты</text>
  <text x="34" y="288" class="small">веб-интерфейс владельца</text>
  <text x="34" y="310" class="small">провайдеры: DeepSeek, Gemini,</text>
  <text x="34" y="324" class="small">OpenRouter</text>

  <rect x="300" y="230" width="230" height="120" class="box"/>
  <text x="314" y="254" class="lbl">tgbridge</text>
  <text x="314" y="272" class="small">Telegram ⇄ агент</text>
  <text x="314" y="288" class="small">тонкий клиент API</text>
  <text x="314" y="310" class="small">темы = сессии, дуплекс</text>
  <text x="314" y="324" class="small">/health → Kuma</text>

  <rect x="580" y="230" width="220" height="120" class="box"/>
  <text x="594" y="254" class="lbl">search-mcp · stt</text>
  <text x="594" y="272" class="small">MCP-поиск для агента</text>
  <text x="594" y="288" class="small">whisper: голос → текст</text>
  <text x="594" y="310" class="small">история запросов</text>

  <path class="ln" d="M250 290 L300 290"/>
  <path class="ln" d="M530 290 L580 290"/>
  <path class="ln" d="M159 230 L159 60" stroke-dasharray="3 3"/>
  <path class="ln" d="M415 230 L415 200"/>

  <text x="20" y="404" class="zt">ДАННЫЕ</text>
  <rect x="20" y="418" width="240" height="70" class="box"/>
  <text x="34" y="442" class="lbl">Бэкапы restic</text>
  <text x="34" y="460" class="small">локально + WebDAV Яндекс.Диска</text>
  <text x="34" y="476" class="small">ежедневно 03:30, 7/4/6</text>

  <rect x="300" y="418" width="240" height="70" class="box"/>
  <text x="314" y="442" class="lbl">Журнал offlinenet.tech</text>
  <text x="314" y="460" class="small">эта страница — статика</text>
  <text x="314" y="476" class="small">собирается из репозитория</text>

  <rect x="580" y="418" width="220" height="70" class="box"/>
  <text x="594" y="442" class="lbl">GitHub</text>
  <text x="594" y="460" class="small">vdovets/Stratum</text>
  <text x="594" y="476" class="small">deploy key на сервере</text>

  <text x="20" y="532" class="small">Снаружи открыты только 80/443 (NPM) и SSH 2222. Всё остальное — внутри proxy_net.</text>
</svg>"""
    body = f"""
<p class=lead>Как всё связано: один вход снаружи, внутри — стеки под Portainer, агент
с веб-интерфейсом и Telegram-ботом, свои поиск и распознавание речи.</p>
<div class=figure>{svg}</div>
<h2 class=sec>Принципы</h2>
<table class=grid>
<tr><td>Один вход</td><td class=desc>наружу смотрят только NPM (80/443) и SSH (2222); сервисы не публикуют порты</td></tr>
<tr><td>Всё в стеках</td><td class=desc>никаких <code>docker run</code> для сервисов — только compose в Portainer</td></tr>
<tr><td>Один агент</td><td class=desc>веб и бот — два окна к живому агенту, а не два разных агента</td></tr>
<tr><td>Свои данные</td><td class=desc>поиск и распознавание речи работают локально, без внешних API</td></tr>
<tr><td>Всё видно</td><td class=desc>маршруты — в NPM, стеки — в Portainer, мониторы — в Kuma, логи — в Dozzle</td></tr>
</table>"""
    return shell('Инфраструктура', 'схема: интернет, сервисы, агент, данные', body, 'infra.html')


def main():
    shutil.rmtree(DIST, ignore_errors=True)
    os.makedirs(os.path.join(DIST, 'posts'), exist_ok=True)

    posts = []
    for name in sorted(os.listdir(ENTRIES), reverse=True):
        if not name.endswith('.md'):
            continue
        meta, body = parse(open(os.path.join(ENTRIES, name), encoding='utf-8').read())
        slug = name[:-3]
        title = meta.get('title', slug)
        date = meta.get('date', '')
        tags = [t.strip() for t in meta.get('tags', '').split(',') if t.strip()]
        posts.append({'slug': slug, 'title': title, 'date': date, 'tags': tags,
                      'summary': meta.get('summary', ''), 'body': body})
        tags_html = ''.join(f'<span class=tag>{html.escape(t)}</span>' for t in tags)
        page = shell(title, f'{html.escape(date)}{tags_html}',
                     f'<article>{md_to_html(body)}</article>', 'posts')
        open(os.path.join(DIST, 'posts', slug + '.html'), 'w', encoding='utf-8').write(page)

    items = []
    for p in posts:
        tags = ''.join(f'<span class=tag>{html.escape(t)}</span>' for t in p['tags'])
        items.append(f"""<li data-search="{html.escape((p['title']+' '+' '.join(p['tags'])+' '+p['date']).lower())}">
<div class=meta>{html.escape(p['date'])}{tags}</div>
<div><a href="posts/{p['slug']}.html">{html.escape(p['title'])}</a></div>
<div class=meta>{html.escape(p['summary'])}</div></li>""")

    index_body = f"""<input type=search id=q placeholder="поиск по версиям, тегам, датам">
<ul class=posts id=list>{''.join(items)}</ul>
<script>
const q=document.getElementById('q'),list=document.getElementById('list');
q.addEventListener('input',()=>{{const v=q.value.toLowerCase();
for(const li of list.children){{li.style.display=li.dataset.search.includes(v)?'':'none';}}}});
</script>"""
    index = shell('Журнал Stratum', f'инженерный дневник · {len(posts)} записей', index_body, '')
    open(os.path.join(DIST, 'index.html'), 'w', encoding='utf-8').write(index)

    commands = bot_commands()
    count = sum(len(v) for v in commands.values())
    open(os.path.join(DIST, 'bot.html'), 'w', encoding='utf-8').write(page_bot(commands, count))
    inv = inventory_tables()
    open(os.path.join(DIST, 'resources.html'), 'w', encoding='utf-8').write(page_resources(inv))
    open(os.path.join(DIST, 'infra.html'), 'w', encoding='utf-8').write(page_infra())
    open(os.path.join(DIST, 'style.css'), 'w', encoding='utf-8').write(CSS)
    print(f'built {len(posts)} posts, bot commands: {count}, domains: {len(inv["domains"])}, stacks: {len(inv["stacks"])}')


if __name__ == '__main__':
    main()
