#!/usr/bin/env python3
"""Генератор публичного журнала Stratum: markdown -> статический HTML.

Сайт — витрина для внешнего мира: записи, короткое «кто мы», никакой внутренней
инфраструктуры. Командный пункт владельца собирается отдельно, см.
docs/portal/build.py и docs/portal-map.md.
"""
import os, re, html, json, shutil
from datetime import date, datetime

ROOT = os.path.dirname(os.path.abspath(__file__))
ENTRIES = os.path.join(ROOT, 'entries')
DIST = os.path.join(ROOT, 'dist')
STATUS_FILE = os.path.join(ROOT, 'status.json')
START = date(2026, 11, 29)

CSS = """
:root { --ink:#1c1c1c; --muted:#6b6b6b; --line:#dcdcdc; --bg:#fbfaf7; --accent:#2b4a6f; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink);
  font:17px/1.65 Georgia,'Times New Roman',serif; }
.wrap { max-width:720px; margin:0 auto; padding:56px 24px 80px; }
header { border-bottom:1px solid var(--line); padding-bottom:18px; margin-bottom:30px; }
h1 { font-size:26px; margin:0 0 6px; font-weight:normal; letter-spacing:.2px; }
h1 a { color:inherit; text-decoration:none; }
.sub { color:var(--muted); font:13px/1.4 ui-monospace,Consolas,monospace; }
nav { margin-top:14px; font:13px/1.4 ui-monospace,Consolas,monospace; }
nav a { color:var(--accent); text-decoration:none; margin-right:16px; }
.vitals { display:flex; flex-wrap:wrap; gap:3px 16px; margin:10px 0 0;
  font:11px/1.6 ui-monospace,Consolas,monospace; color:var(--muted); }
.vitals span { white-space:nowrap; }
.vitals i { font-style:normal; color:#a39c90; }
.lead { color:var(--muted); margin:0 0 26px; }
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
article table { border-collapse:collapse; width:100%; margin:1.2em 0; font-size:16px; }
article th, article td { border-top:1px solid var(--line); padding:6px 10px 6px 0;
  text-align:left; vertical-align:top; }
article th { font:12px ui-monospace,Consolas,monospace; color:var(--muted);
  text-transform:uppercase; letter-spacing:.6px; font-weight:normal; }
footer { margin-top:48px; border-top:1px solid var(--line); padding-top:16px;
  font:12px ui-monospace,Consolas,monospace; color:var(--muted); }
"""

ABOUT = """Stratum — небольшой проект про инфраструктуру и агентов: мы строим сервер,
на котором живёт агент, умеющий работать руками и отчитываться человеку. Пишем о
том, что получилось, без внутренних деталей."""


def load_status():
    """Снимок status.py; без него хотя бы день и число записей."""
    try:
        with open(STATUS_FILE, encoding='utf-8') as f:
            st = json.load(f)
    except (OSError, ValueError):
        st = {}
    if not st.get('day'):
        st['day'] = (date.today() - START).days + 1
    if not st.get('entries'):
        st['entries'] = len([n for n in os.listdir(ENTRIES) if n.endswith('.md')])
    return st


def human_uptime(sec):
    days, rem = divmod(int(sec), 86400)
    hours = rem // 3600
    return f'{days}д {hours}ч' if days else f'{hours}ч'


def build_time(iso):
    try:
        return datetime.fromisoformat(iso).strftime('%d.%m %H:%M')
    except (TypeError, ValueError):
        return ''


def vitals_html(st):
    items = []
    if st.get('day'):
        items.append('<i>день</i> ' + html.escape(str(st['day'])))
    if st.get('bot'):
        items.append('<i>бот</i> ' + html.escape(str(st['bot'])))
    if st.get('agent'):
        items.append('<i>агент</i> ' + html.escape(str(st['agent'])))
    if st.get('uptime_sec') is not None:
        items.append('<i>без перезагрузок</i> ' + human_uptime(st['uptime_sec']))
    if st.get('visits'):
        items.append('<i>визитов</i> ' + f'{int(st["visits"]):,}'.replace(',', ' '))
    if st.get('generated_at'):
        items.append('<i>сборка</i> ' + build_time(st['generated_at']))
    if not items:
        return ''
    return '<div class=vitals>' + ''.join(f'<span>{x}</span>' for x in items) + '</div>'


STATUS = load_status()
VITALS = vitals_html(STATUS)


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
        if b.startswith('## '):
            out.append('<h2>' + b[3:] + '</h2>')
        elif b.startswith('### '):
            out.append('<h3>' + b[4:] + '</h3>')
        elif b.startswith('|'):
            rows = [r.strip().strip('|') for r in b.split('\n') if r.strip().startswith('|')]
            cells = [[c.strip() for c in r.split('|')] for r in rows]
            if len(cells) >= 2 and all(re.fullmatch(r':?-{3,}:?', c) for c in cells[1]):
                def tr(tag, row):
                    return '<tr>' + ''.join(f'<{tag}>{c}</{tag}>' for c in row) + '</tr>'
                head = tr('th', cells[0])
                body = ''.join(tr('td', row) for row in cells[2:])
                out.append(f'<table><thead>{head}</thead><tbody>{body}</tbody></table>')
            else:
                out.append('<p>' + b.replace('\n', ' ') + '</p>')
        elif b.startswith('- '):
            items = []
            for li in b.split('\n'):
                if li.startswith('- '):
                    items.append(li[2:])
                elif items:
                    items[-1] += ' ' + li.strip()
            out.append('<ul>' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>')
        else:
            out.append('<p>' + b.replace('\n', ' ') + '</p>')
    return '\n'.join(out)


def shell(title, subtitle, body, prefix=''):
    return f"""<!doctype html><html lang=ru><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1">
<title>{html.escape(title)} — журнал Stratum</title><link rel=stylesheet href="{prefix}style.css"></head>
<body><div class=wrap><header><h1><a href="{prefix}index.html">Журнал Stratum</a></h1>
<div class=sub>{subtitle}</div>
<nav><a href="https://t.me/stratum_ai">телеграм-канал</a></nav>
{VITALS}
</header>
{body}
<footer>Стратум · пишем то, что построили · <a href="https://t.me/stratum_ai">телеграм-канал</a></footer>
</div></body></html>"""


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
                     f'<article>{md_to_html(body)}</article>', '../')
        open(os.path.join(DIST, 'posts', slug + '.html'), 'w', encoding='utf-8').write(page)

    items = []
    for p in posts:
        tags = ''.join(f'<span class=tag>{html.escape(t)}</span>' for t in p['tags'])
        items.append(f"""<li data-search="{html.escape((p['title']+' '+' '.join(p['tags'])+' '+p['date']).lower())}">
<div class=meta>{html.escape(p['date'])}{tags}</div>
<div><a href="posts/{p['slug']}.html">{html.escape(p['title'])}</a></div>
<div class=meta>{html.escape(p['summary'])}</div></li>""")

    index_body = f"""<p class=lead>{html.escape(ABOUT)}</p>
<input type=search id=q placeholder="поиск по версиям, тегам, датам">
<ul class=posts id=list>{''.join(items)}</ul>
<script>
const q=document.getElementById('q'),list=document.getElementById('list');
q.addEventListener('input',()=>{{const v=q.value.toLowerCase();
for(const li of list.children){{li.style.display=li.dataset.search.includes(v)?'':'none';}}}});
</script>"""
    index = shell('Журнал', f'бортжурнал проекта · {len(posts)} записей', index_body, '')
    open(os.path.join(DIST, 'index.html'), 'w', encoding='utf-8').write(index)
    open(os.path.join(DIST, 'style.css'), 'w', encoding='utf-8').write(CSS)
    print(f'built {len(posts)} posts')


if __name__ == '__main__':
    main()
