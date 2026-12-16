#!/usr/bin/env python3
"""Генератор журнала Stratum: markdown -> двуязычный статический сайт.

Два языка: русский в корне (`/`), английский в `/en/`. Общие ассеты — `/style.css`,
`/app.js`, `/world.svg`, `/countries.json`. Карта мира собирается из
`assets/world.geojson` (Natural Earth 110m, public domain), страны для точек —
из того же файла. Счётчик посещений — отдельный сервис `counter.offlinenet.io`,
страница только спрашивает у него агрегаты.

Публичный журнал — витрина для внешнего мира; внутренние адреса и команды сюда
не попадают. Правила — docs/journal.md.
"""
import hashlib
import html
import json
import os
import re
import shutil
from collections import Counter
from datetime import date, datetime
from urllib.parse import quote

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(ROOT)
ENTRIES = os.path.join(ROOT, 'entries')
ENTRIES_EN = os.path.join(ENTRIES, 'en')
DIST = os.path.join(ROOT, 'dist')
ASSETS = os.path.join(ROOT, 'assets')
STATIC = os.path.join(ROOT, 'static')
# Бренд-набор один на все сайты: генерируется scripts/build-brand-icons.mjs.
BRAND = os.path.join(REPO, 'infra', 'pwa', 'assets')
BRAND_FILES = ('favicon.svg', 'favicon-16.png', 'favicon-32.png', 'favicon-48.png',
               'apple-touch-icon.png', 'icon-192.png', 'icon-512.png',
               'icon-maskable-512.png', 'icon-monochrome-512.png', 'mask-icon.svg')
STATUS_FILE = os.path.join(ROOT, 'status.json')
INCIDENTS_FILE = os.path.join(ROOT, 'incidents.json')
KUMA_FILE = os.path.join(ROOT, 'kuma.json')
SERIES_FILE = os.path.join(ROOT, 'series.json')
WORLD_FILE = os.path.join(ASSETS, 'world.geojson')
START = date(2026, 11, 29)
BASE = 'https://offlinenet.tech'
ASSET_V = ''


def asset_version():
    h = hashlib.md5()
    for name in ('static/style.css', 'static/app.js', 'assets/world.geojson'):
        with open(os.path.join(ROOT, name), 'rb') as f:
            h.update(f.read())
    return h.hexdigest()[:10]


def vurl(url):
    if '#' in url:
        base, frag = url.split('#', 1)
        return vurl(base) + '#' + frag
    sep = '&' if '?' in url else '?'
    return f'{url}{sep}v={ASSET_V}'

ABOUT = {
    'ru': ('Stratum — небольшой проект про инфраструктуру и агентов: мы строим сервер, '
           'на котором живёт агент, умеющий работать руками и отчитываться человеку. '
           'Пишем о том, что получилось, без внутренних деталей.'),
    'en': ('Stratum is a small project about infrastructure and agents: we build a server '
           'where an agent lives, one that can work with its own hands and report back to a '
           'human. We write about what worked, without the internal details.'),
}

LANGS = {
    'ru': {
        'code': 'ru',
        'html': 'ru',
        'home': '/',
        'index': '/',
        'map': '/map.html',
        'search': '/search.html',
        'series': '/series.html',
        'tags': '/tags.html',
        'about': '/about.html',
        'feed': '/feed.xml',
        'other': 'en',
        'brand': 'Журнал Stratum',
        'tagline': 'бортжурнал проекта',
        'slogan': 'Математика внутри',
        'email': 'info@stratum.is',
        'months': ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль',
                   'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
        'weekdays': ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'],
        'labels': {
            'all': 'все записи', 'search': 'поиск', 'reset': 'сброс',
            'wholeMonth': 'показать месяц', 'prevMonth': 'предыдущий месяц',
            'nextMonth': 'следующий месяц', 'prevYear': 'предыдущий год',
            'nextYear': 'следующий год', 'unknown': 'неизвестно',
            'noPosts': 'нет записей за этот период',
            'calendar': 'календарь', 'navigation': 'навигация', 'tags': 'теги',
            'about': 'о проекте', 'channel': 'телеграм-канал', 'email': 'почта',
            'map': 'карта посещений', 'tech': 'технические данные', 'popular': 'популярное за 30 дней',
            'visitors': 'посетителей', 'today': 'сегодня',
            'projectDay': 'день проекта', 'bot': 'бот', 'agent': 'агент',
            'server': 'сервер', 'tests': 'тесты', 'releases': 'релизов',
            'backup': 'бэкап', 'incidents': 'без новых инцидентов', 'build': 'сборка', 'live': 'сейчас на сайте',
            'services': 'сервисы', 'backupCopy': 'внешняя копия', 'counterState': 'счётчик',
            'noData': 'нет данных', 'backupFailed': 'сбой', 'statusAt': 'статус на',
            'counterOk': 'жив', 'downShort': 'недоступно',
            'searchTitle': 'Поиск', 'searchLead': 'Ищем по заголовку, анонсу, тегам и тексту записей.',
            'searchEmpty': 'ничего не найдено — попробуйте короче или другое слово',
            'searchHint': 'клавиша / — в поиск, Esc — сброс',
            'searchPagePlaceholder': 'слово, тег или дата', 'found': 'найдено',
            'series': 'серии', 'seriesPart': 'часть', 'seriesAll': 'все серии',
            'cities': 'города', 'city': 'город', 'citiesOpen': 'города', 'citiesEmpty': 'города скрыты',
            'citiesLead': 'Города видны только как агрегат: минимум три разных посетителя.',
            'citiesHidden': 'городов скрыто по правилу «меньше трёх»: ',
            'citiesHiddenShort': 'скрыто городов: ',
            'tagsTitle': 'Теги', 'tagsLead': 'Все темы журнала: тег ведёт к своим записям.',
            'theme': 'тема', 'aboutTitle': 'О проекте',
            'digestMail': 'получать дайджест на почту', 'subscribeTitle': 'Дайджест', 'subscribeBtn': 'подписаться на дайджест',
            'subscribeLead': 'Дайджест выходит по воскресеньям. Можно получать его письмом — напишите нам.',
            'seriesTitle': 'Серии', 'seriesLead': 'Циклы записей: одна тема и несколько частей по порядку.',
            'parts': 'частей', 'partOf': 'из', 'seriesIn': 'серия',
            'mapTitle': 'Карта посещений',
            'mapLead': ('Откуда заходят читатели. Точка — страна, размер точки — '
                        'число уникальных посетителей.'),
            'country': 'страна', 'noVisits': 'Пока нет данных — счётчик только начал считать.',
            'back': 'все записи', 'previous': 'новее', 'next': 'старше',
            'related': 'читайте также', 'share': 'поделиться', 'copied': 'ссылка скопирована', 'start': 'с чего начать',
            'searchPlaceholder': 'поиск по записям, тегам, датам',
            'footer': 'Стратум · пишем то, что построили',
            'langName': 'рус',
        },
        'tech': {
            'projectDay': 'день проекта', 'bot': 'бот', 'agent': 'агент',
            'server': 'сервер', 'tests': 'тесты', 'releases': 'релизов',
            'backup': 'бэкап', 'incidents': 'без новых инцидентов', 'build': 'сборка', 'live': 'сейчас на сайте',
            'services': 'сервисы', 'backupCopy': 'внешняя копия', 'counterState': 'счётчик',
        },
    },
    'en': {
        'code': 'en',
        'html': 'en',
        'home': '/en/',
        'index': '/en/',
        'map': '/en/map.html',
        'search': '/en/search.html',
        'series': '/en/series.html',
        'tags': '/en/tags.html',
        'about': '/en/about.html',
        'feed': '/en/feed.xml',
        'other': 'ru',
        'brand': 'Stratum Journal',
        'tagline': 'the project log',
        'slogan': 'Mathematics Inside',
        'email': 'info@stratum.is',
        'months': ['January', 'February', 'March', 'April', 'May', 'June', 'July',
                   'August', 'September', 'October', 'November', 'December'],
        'weekdays': ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        'labels': {
            'all': 'all posts', 'search': 'search', 'reset': 'reset',
            'wholeMonth': 'show the month', 'prevMonth': 'previous month',
            'nextMonth': 'next month', 'prevYear': 'previous year',
            'nextYear': 'next year', 'unknown': 'unknown',
            'noPosts': 'no posts in this period',
            'calendar': 'calendar', 'navigation': 'navigation', 'tags': 'tags',
            'about': 'about', 'channel': 'telegram channel', 'email': 'email',
            'map': 'visitor map', 'tech': 'tech data', 'popular': 'popular in 30 days',
            'visitors': 'visitors', 'today': 'today',
            'mapTitle': 'Visitor map',
            'mapLead': ('Where readers come from. A dot is a country; the dot size is '
                        'the number of unique visitors.'),
            'country': 'country', 'noVisits': 'No data yet — the counter has just started.',
            'back': 'all posts', 'previous': 'newer', 'next': 'older',
            'related': 'read also', 'share': 'share', 'copied': 'link copied', 'start': 'start here',
            'live': 'on site now',
            'services': 'services', 'backupCopy': 'offsite copy', 'counterState': 'counter',
            'noData': 'no data', 'backupFailed': 'failed', 'statusAt': 'status at',
            'counterOk': 'alive', 'downShort': 'down',
            'searchTitle': 'Search', 'searchLead': 'Search titles, summaries, tags and full text.',
            'searchEmpty': 'nothing found — try a shorter or different query',
            'searchHint': 'press / to search, Esc to clear',
            'searchPagePlaceholder': 'word, tag or date', 'found': 'found',
            'series': 'series', 'seriesPart': 'part', 'seriesAll': 'all series',
            'cities': 'cities', 'city': 'city', 'citiesOpen': 'cities', 'citiesEmpty': 'cities hidden',
            'citiesLead': 'Cities are shown as an aggregate only: at least three distinct visitors.',
            'citiesHidden': 'cities hidden by the "fewer than three" rule: ',
            'citiesHiddenShort': 'hidden cities: ',
            'tagsTitle': 'Tags', 'tagsLead': 'Every topic in the journal: a tag leads to its posts.',
            'theme': 'theme', 'aboutTitle': 'About',
            'digestMail': 'get the digest by email', 'subscribeTitle': 'The digest', 'subscribeBtn': 'subscribe to the digest',
            'subscribeLead': 'The digest comes out on Sundays. You can get it by email — write to us.',
            'seriesTitle': 'Series', 'seriesLead': 'Post cycles: one topic told in parts, in order.',
            'parts': 'parts', 'partOf': 'of', 'seriesIn': 'series',
            'searchPlaceholder': 'search posts, tags, dates',
            'footer': 'Stratum · we write what we built',
            'langName': 'eng',
        },
        'tech': {
            'projectDay': 'project day', 'bot': 'bot', 'agent': 'agent',
            'server': 'server', 'tests': 'tests', 'releases': 'releases',
            'backup': 'backup', 'incidents': 'no new incidents', 'build': 'build', 'live': 'on site now',
            'services': 'services', 'backupCopy': 'offsite copy', 'counterState': 'counter',
        },
    },
}


def load_json(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


STATUS = load_json(STATUS_FILE, {})
INCIDENTS = load_json(INCIDENTS_FILE, {})
KUMA = load_json(KUMA_FILE, {})
SERIES = load_json(SERIES_FILE, {'series': []}).get('series') or []
WORLD_SVG = ''
if not STATUS.get('day'):
    STATUS['day'] = (date.today() - START).days + 1


def esc(value):
    return html.escape(str(value), quote=True)


def json_embed(obj):
    return json.dumps(obj, ensure_ascii=False).replace('</', '<\\/')


# ---------- markdown ----------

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
        b = re.sub(r'\[([^\]]+)\]\((https?://[^)\s]+|/[^)\s]*)\)',
                   r'<a href="\2">\1</a>', b)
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


# ---------- data ----------

def load_posts(lang):
    folder = ENTRIES_EN if lang == 'en' else ENTRIES
    posts = []
    if not os.path.isdir(folder):
        return posts
    for name in sorted(os.listdir(folder)):
        if not name.endswith('.md'):
            continue
        meta, body = parse(open(os.path.join(folder, name), encoding='utf-8').read())
        slug = name[:-3]
        posts.append({
            'slug': slug,
            'lang': lang,
            'title': meta.get('title', slug),
            'date': meta.get('date', ''),
            'time': meta.get('time', '00:00') or '00:00',
            'tags': [t.strip() for t in meta.get('tags', '').split(',') if t.strip()],
            'summary': meta.get('summary', ''),
            'week': meta.get('week', ''),
            'body': body,
            'url': ('/en' if lang == 'en' else '') + '/posts/' + slug + '.html',
        })
    posts.sort(key=lambda p: (p['date'], p['time'], p['slug']), reverse=True)
    return posts

POSTS = {'ru': load_posts('ru'), 'en': load_posts('en')}
BY_SLUG = {lang: {p['slug']: p for p in POSTS[lang]} for lang in POSTS}


def series_text(series, key, lang):
    value = series.get(key) or {}
    if isinstance(value, str):
        return value
    return value.get(lang) or value.get('ru') or ''


def series_posts(series, lang):
    """Записи серии в заданном порядке — только существующие в этом языке."""
    by = BY_SLUG[lang]
    return [by[slug] for slug in (series.get('posts') or []) if slug in by]


def series_index_url(lang, slug=''):
    base = '/en' if lang == 'en' else ''
    return f"{base}/series/{slug}.html" if slug else f'{base}/series.html'


def load_world():
    data = load_json(WORLD_FILE, {'features': []})
    return data.get('features', [])


def project(lon, lat):
    return ((lon + 180.0) / 360.0 * 1000.0, (90.0 - lat) / 180.0 * 500.0)


def ring_path(ring):
    pts = []
    for point in ring:
        if len(point) < 2:
            continue
        x, y = project(point[0], point[1])
        pts.append(f'{x:.1f},{y:.1f}')
    if len(pts) < 3:
        return ''
    return 'M' + 'L'.join(pts) + 'Z'


def world_svg():
    parts = [
        '<svg id="world" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 500" '
        'role="img" aria-label="World map">',
        '<title>World map</title>',
    ]
    for feature in load_world():
        props = feature.get('properties', {})
        iso = props.get('iso', '')
        geom = feature.get('geometry') or {}
        gtype = geom.get('type')
        coords = geom.get('coordinates') or []
        paths = []
        if gtype == 'Polygon':
            for ring in coords:
                d = ring_path(ring)
                if d:
                    paths.append(d)
        elif gtype == 'MultiPolygon':
            for polygon in coords:
                for ring in polygon:
                    d = ring_path(ring)
                    if d:
                        paths.append(d)
        if paths:
            d = ''.join(paths)
            parts.append(f'<path data-iso="{esc(iso)}" d="{d}" '
                         'fill="#e9e4d9" stroke="#fbfaf7" stroke-width="0.7"/>')
    parts.append('<g id="map-points"></g></svg>')
    return ''.join(parts)


def countries_json():
    out = {}
    for feature in load_world():
        props = feature.get('properties', {})
        iso = props.get('iso')
        lon, lat = props.get('lon'), props.get('lat')
        if not iso or not isinstance(lon, (int, float)) or not isinstance(lat, (int, float)):
            continue
        if iso in out:
            continue
        x = (lon + 180.0) / 360.0 * 100.0
        y = (90.0 - lat) / 180.0 * 100.0
        out[iso] = {
            'name': props.get('name', iso),
            'name_ru': props.get('name_ru', props.get('name', iso)),
            'x': round(x, 2),
            'y': round(y, 2),
        }
    return out


# ---------- human values ----------

def ru_plural(n, one, few, many):
    n = abs(int(n))
    if n % 10 == 1 and n % 100 != 11:
        return one
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return few
    return many


def human_uptime(sec, lang):
    days, rem = divmod(int(sec), 86400)
    hours = rem // 3600
    if lang == 'ru':
        return f'{days}д {hours}ч'
    return f'{days}d {hours}h'


def human_backup(sec, lang):
    if sec is None:
        return ''
    hours = int(sec) // 3600
    if hours < 1:
        return 'меньше часа назад' if lang == 'ru' else 'less than an hour ago'
    if hours < 48:
        return f'{hours} ч назад' if lang == 'ru' else f'{hours} h ago'
    days = hours // 24
    return f'{days} дн. назад' if lang == 'ru' else f'{days} d ago'


def human_incidents(days, lang):
    if days is None:
        return ''
    if days == 0:
        return 'меньше дня' if lang == 'ru' else 'less than a day'
    if lang == 'ru':
        return f'{days} {ru_plural(days, "день", "дня", "дней")}'
    return f'{days} ' + ('day' if days == 1 else 'days')


def fmt_date(iso_date):
    try:
        d = date.fromisoformat(iso_date)
        return d.strftime('%d.%m.%Y')
    except ValueError:
        return iso_date


def fmt_build(value):
    try:
        return datetime.fromisoformat(value).strftime('%d.%m %H:%M')
    except (TypeError, ValueError):
        return ''


def human_services(snap, lang):
    """Сколько сервисов в норме по публичному статусу — без имён и адресов."""
    if not isinstance(snap, dict) or not snap.get('available'):
        return ''
    services = snap.get('services') or {}
    total = int(services.get('total') or 0)
    if total <= 0:
        return ''
    up = int(services.get('up') or 0)
    down = int(services.get('down') or 0)
    if down <= 0:
        return f'{up}/{total}'
    return f'{up}/{total} · {down} ' + ('недоступно' if lang == 'ru' else 'down')


def human_backup_copy(snap, lang):
    """Возраст последней успешной внешней копии; «сбой», если монитор красный.

    Пока монитор в состоянии «ждёт» (pending), успешной выгрузки не было —
    показываем «нет данных», а не зелёное.
    """
    if not isinstance(snap, dict) or not snap.get('available'):
        return ''
    backup = snap.get('backup') or {}
    state = backup.get('state')
    if state == 'down':
        return 'сбой' if lang == 'ru' else 'failed'
    if state != 'up':
        return ''
    age = backup.get('age_sec')
    if isinstance(age, int) and age >= 0:
        return human_backup(age, lang)
    return 'меньше часа назад' if lang == 'ru' else 'less than an hour ago'


# ---------- panels ----------

def tag_links(lang, posts):
    counts = Counter()
    for post in posts:
        for tag in post['tags']:
            counts[tag] += 1
    out = []
    for tag, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        slug = TAG_BY_NAME[lang].get(tag)
        href = vurl(tag_url(lang, slug)) if slug else vurl(
            f"{LANGS[lang]['index']}?tag={quote(tag)}")
        out.append(f'<a class="tag" data-tag="{esc(tag)}" href="{href}">'
                   f'#{esc(tag)}<span class="n">{n}</span></a>')
    return ''.join(out)


def left_panel(lang, posts):
    L = LANGS[lang]
    lab = L['labels']
    mail = f"mailto:{L['email']}?subject={quote(lab['digestMail'])}"
    groups = [
        # 1. «о проекте» и подписка на дайджест
        [f'<a href="{vurl(L["about"])}">{esc(lab["aboutTitle"])}</a>',
         f'<a class="nav-sub" href="{mail}">{esc(lab["subscribeBtn"])}</a>'],
        # 2. навигация по журналу
        [f'<a href="{vurl(L["index"])}">{esc(lab["all"])}</a>',
         f'<a href="{vurl("/start.html" if lang == "ru" else "/en/start.html")}">{esc(lab["start"])}</a>',
         f'<a href="{vurl(L["search"])}">{esc(lab["search"])}</a>',
         f'<a href="{vurl(L["series"])}">{esc(lab["series"])}</a>',
         f'<a href="{vurl(L["tags"])}">{esc(lab["tagsTitle"])}</a>'],
        # 3. связь и подписка на обновления
        [f'<a href="https://t.me/stratum_ai">{esc(lab["channel"])}</a>',
         f'<a href="{L["feed"]}">RSS</a>',
         f'<a href="mailto:{L["email"]}">{esc(lab["email"])}</a>'],
        # 4. карта отдельно
        [f'<a href="{vurl(L["map"])}">{esc(lab["map"])}</a>'],
    ]
    nav = ''.join(f'<div class="nav-group">{"".join(items)}</div>' for items in groups)
    return f"""
<aside class="left">
  <section class="panel">
    <div class="panel-head">{esc(lab['calendar'])}</div>
    <div id="calendar"></div>
  </section>
  <section class="panel">
    <div class="panel-head">{esc(lab['navigation'])}</div>
    <nav class="quick">{nav}</nav>
  </section>
  <section class="panel">
    <div class="panel-head">{esc(lab['tags'])}</div>
    <div class="tags">{tag_links(lang, posts)}</div>
  </section>
</aside>"""


def right_panel(lang):
    L = LANGS[lang]
    lab = L['labels']
    tech = L['tech']
    rows = []

    def row(key, value):
        if value not in (None, ''):
            rows.append(f'<div><dt>{esc(tech[key])}</dt><dd>{esc(value)}</dd></div>')

    def live_row(key, value, row_id):
        """Строка, которая есть всегда: пустое значение — «нет данных», не дырка."""
        text = value if value not in (None, '') else lab['noData']
        rows.append(f'<div><dt>{esc(tech[key])}</dt><dd id="{row_id}">{esc(text)}</dd></div>')

    row('projectDay', STATUS.get('day'))
    row('bot', STATUS.get('bot'))
    row('agent', STATUS.get('agent'))
    if STATUS.get('uptime_sec') is not None:
        row('server', human_uptime(STATUS['uptime_sec'], lang))
    row('tests', STATUS.get('tests'))
    row('releases', STATUS.get('releases'))
    live_row('backup', human_backup(STATUS.get('backup_age_sec'), lang), 'status-backup-local')
    live_row('backupCopy', human_backup_copy(KUMA, lang), 'status-backup-copy')
    row('incidents', human_incidents(STATUS.get('incident_free_days'), lang))
    live_row('services', human_services(KUMA, lang), 'status-services')
    rows.append(f'<div><dt>{esc(lab["live"])}</dt><dd id="visits-live">—</dd></div>')
    rows.append(f'<div><dt>{esc(tech["counterState"])}</dt><dd id="counter-state">—</dd></div>')
    row('build', fmt_build(STATUS.get('generated_at')))

    note = (f"{lab['statusAt']} {fmt_build(KUMA.get('generated_at'))}"
            if KUMA.get('available') else lab['noData'])

    return f"""
<aside class="right">
  <section class="panel">
    <div class="panel-head"><a href="{vurl(L['map'])}">{esc(lab['map'])}</a></div>
    <a class="map-small" href="{vurl(L['map'])}">
      <img src="{vurl('/world.svg')}" alt="{esc(lab['mapTitle'])}">
      <span id="map-dots" class="map-dots"></span>
    </a>
    <div class="map-meta"><b id="visits-total">—</b> {esc(lab['visitors'])} ·
      <span id="visits-today">—</span> {esc(lab['today'])}</div>
  </section>
  <section class="panel">
    <div class="panel-head">{esc(lab['tech'])}</div>
    <dl class="tech" data-status-source="kuma-public">{''.join(rows)}</dl>
    <p class="tech-note" id="status-note">{esc(note)}</p>
  </section>
</aside>"""


# ---------- pages ----------

def shell(lang, page, title, description, body, alt_url, posts, self_url, og_path=None):
    L = LANGS[lang]
    lab = L['labels']
    other = LANGS[L['other']]
    alt = alt_url or other['index']
    if og_path:
        og_hash = hashlib.md5(f'{lang}|{title}|{og_path}'.encode('utf-8')).hexdigest()[:8]
    else:
        og_path = f'/og/{lang}/default.png'
        og_hash = ASSET_V
    og_image = f'{BASE}{og_path}?v={og_hash}'
    journal = {
        'lang': lang,
        'page': page,
        'index': vurl(L['index']),
        'asset': ASSET_V,
        'counter': 'https://counter.offlinenet.io',
        'countries': vurl('/countries.json'),
        'status': vurl('/status-kuma.json'),
        'searchIndex': vurl(f'/search-index-{lang}.json'),
        'months': L['months'],
        'weekdays': L['weekdays'],
        'labels': lab,
        'posts': [{
            'slug': p['slug'], 'date': p['date'], 'title': p['title'],
            'tags': p['tags'], 'summary': p['summary'], 'url': p['url'],
        } for p in posts],
    }
    return f"""<!doctype html>
<html lang="{L['html']}" translate="no">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}">
<meta name="theme-color" content="#0d1631">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/svg+xml" href="/icons/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="mask-icon" href="/icons/mask-icon.svg" color="#0d1631">
<link rel="manifest" href="/site.json">
<meta name="google" content="notranslate">
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<meta http-equiv="Pragma" content="no-cache">
<link rel="canonical" href="{BASE + self_url}">
<link rel="alternate" hreflang="ru" href="{BASE + (self_url if lang == 'ru' else alt)}">
<link rel="alternate" hreflang="en" href="{BASE + (alt if lang == 'ru' else self_url)}">
<link rel="alternate" hreflang="x-default" href="{BASE + (self_url if lang == 'ru' else alt)}">
<link rel="alternate" type="application/rss+xml" title="RSS" href="{('/feed.xml' if lang == 'ru' else '/en/feed.xml')}">
<meta property="og:site_name" content="Stratum">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:type" content="{'article' if page == 'post' else 'website'}">
<meta property="og:url" content="{BASE + self_url}">
<meta property="og:locale" content="{'ru_RU' if lang == 'ru' else 'en_GB'}">
<meta property="og:image" content="{og_image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(description)}">
<meta name="twitter:image" content="{og_image}">
<link rel="stylesheet" href="{vurl('/style.css')}">
<script>try{{var t=localStorage.getItem('stratum-theme');if(t&&t!=='auto')document.documentElement.dataset.theme=t;}}catch(e){{}}</script>
</head>
<body>
<div class="site">
<header class="site-head">
  <div class="brand">
    <div class="brand-name"><a href="{vurl(L['home'])}">{esc(L['brand'])}</a></div>
    <div class="brand-slogan"><strong>{esc(L['slogan'])}</strong></div>
    <div class="tagline">{esc(L['tagline'])}</div>
  </div>
  <div class="head-right">
    <button type="button" class="theme-toggle" id="theme-toggle"
            aria-label="{esc(lab['theme'])}" title="{esc(lab['theme'])}">◐</button>
    <a class="mail" href="mailto:{L['email']}">{L['email']}</a>
    <div class="lang-switch">
      <a href="{vurl(self_url if lang == 'ru' else alt)}" class="{'active' if lang == 'ru' else ''}">
        <span class="flag flag-ru"></span>RU</a>
      <a href="{vurl(alt if lang == 'ru' else self_url)}" class="{'active' if lang == 'en' else ''}">
        <span class="flag flag-en"></span>EN</a>
    </div>
  </div>
</header>
<div class="layout">
{left_panel(lang, posts)}
<main>
{body}
</main>
{right_panel(lang)}
</div>
<footer>
  <span>{esc(lab['footer'])}</span>
  <span><a href="https://t.me/stratum_ai">{esc(lab['channel'])}</a> ·
    <a href="mailto:{L['email']}">{esc(lab['email'])}</a></span>
</footer>
</div>
<script>window.JOURNAL = {json_embed(journal)};</script>
<script src="{vurl('/app.js')}" defer></script>
</body>
</html>
"""


def page_index(lang):
    L = LANGS[lang]
    lab = L['labels']
    posts = POSTS[lang]
    items = []
    for post in posts:
        items.append(f"""<li data-slug="{esc(post['slug'])}">
  <div class="post-date">{fmt_date(post['date'])}</div>
  <h2 class="post-title"><a href="{vurl(post['url'])}">{esc(post['title'])}</a></h2>
  <p class="post-summary">{esc(post['summary'])}</p>
</li>""")
    alt = LANGS[L['other']]['index']
    body = f"""
<h1 class="sr-only">{esc(L['brand'])} — {esc(L['tagline'])}</h1>
<form class="search" role="search">
  <input id="search" type="search" autocomplete="off"
         placeholder="{esc(lab['searchPlaceholder'])}" aria-label="{esc(lab['search'])}">
</form>
<section id="about" class="about">{esc(ABOUT[lang])}</section>
<section id="popular" class="popular" hidden>
  <div class="panel-head">{esc(lab['popular'])}</div>
  <ol id="popular-list"></ol>
</section>
<ul id="post-list">{''.join(items)}</ul>
<p id="empty" class="empty" hidden>{esc(lab['noPosts'])}</p>"""
    title = f"{L['brand']} — {L['tagline']}"
    return shell(lang, 'index', title, ABOUT[lang], body, alt, posts, L['index'])


def page_post(lang, post):
    L = LANGS[lang]
    lab = L['labels']
    posts = POSTS[lang]
    idx = next((i for i, p in enumerate(posts) if p['slug'] == post['slug']), 0)
    newer = posts[idx - 1] if idx > 0 else None
    older = posts[idx + 1] if idx + 1 < len(posts) else None
    related = sorted(
        [p for p in posts if p['slug'] != post['slug'] and set(p['tags']) & set(post['tags'])],
        key=lambda p: -len(set(p['tags']) & set(post['tags'])))[:3]
    related_html = ''
    if related:
        links = ''.join(f'<li><a href="{vurl(p["url"])}">{esc(p["title"])}</a></li>' for p in related)
        related_html = (f'<section class="related"><div class="panel-head">{esc(lab["related"])}</div>'
                        f'<ul>{links}</ul></section>')
    tags = ''.join(
        f'<a class="tag" data-tag="{esc(t)}" '
        f'href="{vurl(tag_url(lang, TAG_BY_NAME[lang].get(t, tag_slug(t))))}">#{esc(t)}</a>'
        for t in post['tags'])
    nav = []
    if newer:
        nav.append(f'<span>← {esc(lab["previous"])}: <a href="{vurl(newer["url"])}">{esc(newer["title"])}</a></span>')
    else:
        nav.append('<span></span>')
    if older:
        nav.append(f'<span>{esc(lab["next"])}: <a href="{vurl(older["url"])}">{esc(older["title"])}</a> →</span>')
    other = BY_SLUG[L['other']].get(post['slug'])
    alt = other['url'] if other else LANGS[L['other']]['index']

    series, part, sposts = None, 0, []
    for cand_series in SERIES:
        cand = series_posts(cand_series, lang)
        for i, sp in enumerate(cand):
            if sp['slug'] == post['slug']:
                series, part, sposts = cand_series, i + 1, cand
                break
        if series:
            break

    series_chip = ''
    series_nav = ''
    if series and len(sposts) > 1:
        s_url = series_index_url(lang, series['slug'])
        series_chip = (f'<a class="tag series-chip" href="{vurl(s_url)}">'
                       f'{esc(lab["seriesPart"])} {part} {esc(lab["partOf"])} {len(sposts)}'
                       f' · {esc(series_text(series, "title", lang))}</a>')
        links = []
        if part > 1:
            prev = sposts[part - 2]
            links.append(f'<span>← {esc(lab["seriesPart"])} {part - 1}: '
                         f'<a href="{vurl(prev["url"])}">{esc(prev["title"])}</a></span>')
        else:
            links.append('<span></span>')
        if part < len(sposts):
            nxt = sposts[part]
            links.append(f'<span>{esc(lab["seriesPart"])} {part + 1}: '
                         f'<a href="{vurl(nxt["url"])}">{esc(nxt["title"])}</a> →</span>')
        else:
            links.append('<span></span>')
        series_nav = (f'<nav class="post-nav series-nav" aria-label="{esc(lab["seriesIn"])}">'
                      f'{"".join(links)}</nav>')

    digest_note = ''
    if post.get('week'):
        digest_note = (f'<div class="digest-note"><span>{esc(lab["subscribeLead"])}</span>'
                       f'<a class="nav-sub" href="mailto:{L["email"]}?subject={quote(lab["digestMail"])}">'
                       f'{esc(lab["subscribeBtn"])}</a></div>')
    body = f"""
<article class="post">
  <div class="post-head">
    <div class="post-meta">{fmt_date(post['date'])}</div>
    <h1>{esc(post['title'])}</h1>
    <div class="tags">{tags}{series_chip}</div>
  </div>
  <div class="post-body">{md_to_html(post['body'])}</div>
  {digest_note}
  <div class="post-actions"><button type="button" class="share" data-url="{BASE + post['url']}" data-title="{esc(post['title'])}" data-copied="{esc(lab['copied'])}">{esc(lab['share'])}</button></div>
  {related_html}{series_nav}
  <div class="post-nav">{''.join(nav)}</div>
</article>"""
    title = f"{post['title']} — {L['brand']}"
    return shell(lang, 'post', title, post['summary'], body, alt, posts, post['url'],
                 og_path=f"/og/{lang}/{post['slug']}.png")



def page_start(lang):
    L = LANGS[lang]
    lab = L['labels']
    posts = POSTS[lang]
    by = {p['slug']: p for p in posts}
    picks = [by[s] for s in ('2026-11-29-stratum-start', '2026-11-30-stage-one',
                             '2026-12-02-bot-prototype') if s in by]
    if not picks:
        picks = posts[:3]
    links = ''.join(f'<li><a href="{vurl(p["url"])}">{esc(p["title"])}</a> — {esc(p["summary"])}</li>' for p in picks)
    if lang == 'ru':
        intro = ('Если вы здесь впервые — это бортжурнал проекта Stratum. Мы строим '
                 'сервер, на котором живёт агент: он работает руками, отвечает в вебе и '
                 'Telegram и оставляет след в документации. Здесь — только то, что '
                 'получилось, с числами и граблями.')
        head = 'Что почитать сначала'
        where = 'Куда ещё зайти'
        how = 'Как устроен журнал'
        where_items = (f'<li><a href="{L["map"]}">карта посещений</a> — откуда читают</li>'
                       '<li><a href="https://t.me/stratum_ai">телеграм-канал</a> — короткие анонсы</li>'
                       f'<li><a href="{L["feed"]}">RSS</a> — новые записи</li>'
                       f'<li><a href="mailto:{L["email"]}">{L["email"]}</a> — написать</li>')
        how_text = ('Каждая запись есть на русском и английском; флаги в шапке переключают '
                    'язык. Слева — календарь и теги, справа — карта читателей и технические '
                    'данные. Всё, что не относится к журналу, живёт на закрытом портале.')
    else:
        intro = ('If you are new here, this is the Stratum project log. We build a server '
                 'where an agent lives: it works with its own hands, answers in the web and '
                 'Telegram, and leaves a trail in the docs. Here is only what worked, with '
                 'numbers and rough edges.')
        head = 'Where to start'
        where = 'Where else to go'
        how = 'How the journal works'
        where_items = (f'<li><a href="{L["map"]}">visitor map</a> — where readers come from</li>'
                       '<li><a href="https://t.me/stratum_ai">Telegram channel</a> — short announcements</li>'
                       f'<li><a href="{L["feed"]}">RSS</a> — new posts</li>'
                       f'<li><a href="mailto:{L["email"]}">{L["email"]}</a> — write to us</li>')
        how_text = ('Every post exists in Russian and English; the flags in the header switch '
                    'the language. On the left are the calendar and tags, on the right the '
                    'reader map and technical data. Everything outside the journal lives on '
                    'the private portal.')
    body = f"""
<article class="post start">
  <div class="post-head">
    <div class="post-meta">{esc(L['brand'])}</div>
    <h1>{esc(head)}</h1>
  </div>
  <div class="post-body">
    <p>{esc(intro)}</p>
    <h2>{esc(head)}</h2>
    <ol>{links}</ol>
    <h2>{esc(where)}</h2>
    <ul>{where_items}</ul>
    <h2>{esc(how)}</h2>
    <p>{esc(how_text)}</p>
    <p><a href="{vurl(L['index'])}">{esc(lab['back'])} →</a></p>
  </div>
</article>"""
    title = f"{head} — {L['brand']}"
    alt = '/en/start.html' if lang == 'ru' else '/start.html'
    return shell(lang, 'start', title, intro, body, alt, posts,
                 '/start.html' if lang == 'ru' else '/en/start.html')

def page_search(lang):
    L = LANGS[lang]
    lab = L['labels']
    body = f"""
<h1 class="page-title">{esc(lab['searchTitle'])}</h1>
<p class="lead">{esc(lab['searchLead'])}</p>
<form class="search search-page" role="search" action="{L['search']}" method="get">
  <input id="search-page" type="search" name="q" autocomplete="off"
         placeholder="{esc(lab['searchPagePlaceholder'])}"
         aria-label="{esc(lab['searchTitle'])}" aria-describedby="search-hint">
</form>
<p class="search-hint" id="search-hint">{esc(lab['searchHint'])}</p>
<p class="search-count" id="search-count" role="status" aria-live="polite"></p>
<ol class="search-results" id="search-results"></ol>
<p class="empty" id="search-empty" hidden>{esc(lab['searchEmpty'])}</p>"""
    title = f"{lab['searchTitle']} — {L['brand']}"
    alt = '/en/search.html' if lang == 'ru' else '/search.html'
    return shell(lang, 'search', title, lab['searchLead'], body, alt, POSTS[lang],
                 '/search.html' if lang == 'ru' else '/en/search.html')


def strip_md(text):
    """Плоский текст записи для поискового индекса: без разметки и служебного."""
    text = re.sub(r'```[\s\S]*?```', ' ', text)
    text = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', text)
    text = re.sub(r'[#>*`|]+', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def search_index(lang):
    """Статический индекс поиска: только публичные записи этого языка."""
    return [{
        'slug': p['slug'],
        'url': p['url'],
        'date': p['date'],
        'title': p['title'],
        'summary': p['summary'],
        'tags': p['tags'],
        'text': strip_md(p['body'])[:6000],
    } for p in POSTS[lang]]


def page_series_index(lang):
    L = LANGS[lang]
    lab = L['labels']
    items = []
    for s in SERIES:
        sposts = series_posts(s, lang)
        if not sposts:
            continue
        items.append(
            '<li><a class="result-title" href="' + vurl(series_index_url(lang, s['slug'])) + '">'
            + esc(series_text(s, 'title', lang)) + '</a>'
            + f'<div class="result-meta">{len(sposts)} {esc(lab["parts"])}</div>'
            + f'<p class="result-text">{esc(series_text(s, "lead", lang))}</p></li>')
    body = f"""
<h1 class="page-title">{esc(lab['seriesTitle'])}</h1>
<p class="lead">{esc(lab['seriesLead'])}</p>
<ol class="search-results series-list">{''.join(items)}</ol>"""
    title = f"{lab['seriesTitle']} — {L['brand']}"
    alt = series_index_url(L['other'])
    return shell(lang, 'series', title, lab['seriesLead'], body, alt, POSTS[lang],
                 series_index_url(lang))


def page_series(lang, series):
    L = LANGS[lang]
    lab = L['labels']
    posts = series_posts(series, lang)
    items = []
    for i, p in enumerate(posts, 1):
        items.append(
            f'<li><span class="series-n">{i}</span>'
            f'<a class="result-title" href="{vurl(p["url"])}">{esc(p["title"])}</a>'
            f'<div class="result-meta">{fmt_date(p["date"])}</div>'
            f'<p class="result-text">{esc(p["summary"])}</p></li>')
    name = series_text(series, 'title', lang)
    lead = series_text(series, 'lead', lang)
    body = f"""
<article class="post series-page">
  <div class="post-head">
    <div class="post-meta">{esc(lab['seriesIn'])} · {len(posts)} {esc(lab['parts'])}</div>
    <h1>{esc(name)}</h1>
    <p class="lead">{esc(lead)}</p>
  </div>
  <ol class="search-results series-list">{''.join(items)}</ol>
  <div class="post-nav">
    <span><a href="{vurl(series_index_url(lang))}">{esc(lab['seriesAll'])}</a></span><span></span>
  </div>
</article>"""
    title = f"{name} — {L['brand']}"
    alt = series_index_url(L['other'], series['slug'])
    return shell(lang, 'series', title, lead, body, alt, POSTS[lang],
                 series_index_url(lang, series['slug']))



# ---------- tags ----------

TRANSLIT = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e', 'ж': 'zh',
    'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o',
    'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts',
    'ч': 'ch', 'ш': 'sh', 'щ': 'sch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e',
    'ю': 'yu', 'я': 'ya',
}


def tag_slug(tag):
    """Тег -> адрес. Кириллицу транслитерируем, чтобы ссылки были читаемыми."""
    out = ''.join(TRANSLIT.get(ch, ch) for ch in tag.lower())
    out = re.sub(r'[^a-z0-9]+', '-', out).strip('-')
    return out or 'tag'


def tag_registry(lang):
    """{slug: {'tag': tag, 'posts': [...]}} — без коллизий, по числу записей."""
    grouped = {}
    for post in POSTS[lang]:
        for tag in post['tags']:
            grouped.setdefault(tag, []).append(post)
    reg, used = {}, {}
    for tag in sorted(grouped, key=lambda t: (-len(grouped[t]), t)):
        base = slug = tag_slug(tag)
        n = 2
        while slug in used and used[slug] != tag:
            slug = f'{base}-{n}'
            n += 1
        used[slug] = tag
        reg[slug] = {'tag': tag, 'posts': grouped[tag]}
    return reg


TAGS = {lang: tag_registry(lang) for lang in ('ru', 'en')}
TAG_BY_NAME = {lang: {e['tag']: slug for slug, e in TAGS[lang].items()} for lang in TAGS}


def tag_url(lang, slug):
    return ('/en' if lang == 'en' else '') + '/tags/' + slug + '.html'


def page_tags_index(lang):
    L = LANGS[lang]
    lab = L['labels']
    items = []
    for slug, entry in TAGS[lang].items():
        items.append(
            f'<li><a class="tag" href="{vurl(tag_url(lang, slug))}">#{esc(entry["tag"])}'
            f'<span class="n">{len(entry["posts"])}</span></a></li>')
    body = f"""
<h1 class="page-title">{esc(lab['tagsTitle'])}</h1>
<p class="lead">{esc(lab['tagsLead'])}</p>
<div class="tags tags-page">{''.join(items)}</div>"""
    title = f"{lab['tagsTitle']} — {L['brand']}"
    return shell(lang, 'tags', title, lab['tagsLead'], body, '/en/tags.html' if lang == 'ru' else '/tags.html',
                 POSTS[lang], '/tags.html' if lang == 'ru' else '/en/tags.html')


def page_tag(lang, slug):
    L = LANGS[lang]
    lab = L['labels']
    entry = TAGS[lang][slug]
    posts = entry['posts']
    items = []
    for post in posts:
        items.append(f"""<li data-slug="{esc(post['slug'])}">
  <div class="post-date">{fmt_date(post['date'])}</div>
  <h2 class="post-title"><a href="{vurl(post['url'])}">{esc(post['title'])}</a></h2>
  <p class="post-summary">{esc(post['summary'])}</p>
</li>""")
    if lang == 'ru':
        post_count = f"{len(posts)} {ru_plural(len(posts), 'запись', 'записи', 'записей')}"
    else:
        post_count = f"{len(posts)} post" + ('' if len(posts) == 1 else 's')
    body = f"""
<h1 class="page-title">#{esc(entry['tag'])}</h1>
<p class="lead">{post_count} · <a href="{vurl(L['index'] + '?tag=' + quote(entry['tag']))}">{esc(lab['all'])}</a></p>
<ul id="post-list" class="tag-posts">{''.join(items)}</ul>"""
    title = f"#{entry['tag']} — {L['brand']}"
    other = TAGS[L['other']].get(slug)
    alt = tag_url(L['other'], slug) if other else LANGS[L['other']]['index'] + 'tags.html'
    self_url = tag_url(lang, slug)
    return shell(lang, 'tag', title, f"{lab['tagsTitle']}: {entry['tag']}", body, alt, posts, self_url)


def page_about(lang):
    L = LANGS[lang]
    lab = L['labels']
    if lang == 'ru':
        head = 'Как всё устроено'
        items = [
            'журнал — записи о том, что построено, с числами и граблями;',
            'карта посещений — агрегаты своего счётчика, без cookie и досье;',
            'серии — истории по частям, читаются по порядку;',
            'поиск — по всем записям, без внешних сервисов;',
            'статус — публичные числа Kuma, без внутренних адресов.',
        ]
        tail = ('Проект делает владелец вместе с агентом; агент пишет, собирает и '
                'проверяет сам. Почта для связи — в шапке, канал — в навигации.')
        sub = ('Дайджест выходит по воскресеньям. Хотите получать его письмом — '
               'напишите, добавим в список.')
    else:
        head = 'How it works'
        items = [
            'a journal of what was built, with numbers and rough edges;',
            'a visitor map from our own counter — no cookies, no dossier;',
            'series — stories in parts, read in order;',
            'search over every post, with no third-party services;',
            'status — public Kuma numbers, without internal addresses.',
        ]
        tail = ('The project is run by the owner together with an agent; the agent writes, '
                'builds and tests on its own. Email is in the header, the channel in the nav.')
        sub = ('The digest comes out on Sundays. If you want it by email, write to us and '
               'we will add you to the list.')
    body = f"""
<article class="post about-page">
  <div class="post-head">
    <div class="post-meta">{esc(L['brand'])}</div>
    <h1>{esc(lab['aboutTitle'])}</h1>
  </div>
  <div class="post-body">
    <p>{esc(ABOUT[lang])}</p>
    <h2>{esc(head)}</h2>
    <ul>{''.join(f'<li>{esc(x)}</li>' for x in items)}</ul>
    <p>{esc(tail)}</p>
    <div class="about-subscribe">
      <h2>{esc(lab['subscribeTitle'])}</h2>
      <p>{esc(sub)} <a class="nav-sub" href="mailto:{L['email']}?subject={quote(lab['digestMail'])}">{esc(lab['subscribeBtn'])}</a></p>
    </div>
    <p><a href="{vurl(L['index'])}">{esc(lab['back'])} →</a></p>
  </div>
</article>"""
    title = f"{lab['aboutTitle']} — {L['brand']}"
    alt = '/en/about.html' if lang == 'ru' else '/about.html'
    return shell(lang, 'about', title, ABOUT[lang], body, alt, POSTS[lang],
                 '/about.html' if lang == 'ru' else '/en/about.html')


def page_map(lang):
    L = LANGS[lang]
    lab = L['labels']
    alt = LANGS[L['other']]['map']
    body = f"""
<div class="map-page">
  <h1>{esc(lab['mapTitle'])}</h1>
  <p class="lead">{esc(lab['mapLead'])}</p>
  <div class="big-map">{WORLD_SVG}</div>
  <div class="map-total"><b id="big-total">—</b> {esc(lab['visitors'])} ·
    <span id="big-today">—</span> {esc(lab['today'])}</div>
  <p id="map-empty" class="empty" hidden>{esc(lab['noVisits'])}</p>
  <section id="cities" class="cities" hidden>
    <div class="panel-head">{esc(lab['cities'])}</div>
    <p class="lead small">{esc(lab['citiesLead'])}</p>
    <p class="attribution" id="cities-hidden" hidden></p>
  </section>
  <table class="country-table">
    <thead><tr><th>{esc(lab['country'])}</th><th class="n">{esc(lab['visitors'])}</th></tr></thead>
    <tbody></tbody>
  </table>
  <p class="attribution">IP Geolocation by <a href="https://db-ip.com">DB-IP</a>.</p>
</div>"""
    title = f"{lab['mapTitle']} — {L['brand']}"
    return shell(lang, 'map', title, lab['mapLead'], body, alt, POSTS[lang], L['map'])


# ---------- build ----------


DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
             'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def rfc822(value):
    try:
        d = date.fromisoformat(value)
    except (TypeError, ValueError):
        return ''
    return f'{DAYS[d.weekday()]}, {d.day:02d} {MONTHS_EN[d.month - 1]} {d.year} 00:00:00 +0300'


def feed(lang):
    L = LANGS[lang]
    items = []
    for post in POSTS[lang][:20]:
        url = BASE + post['url']
        items.append(
            '<item>'
            f'<title>{esc(post["title"])}</title>'
            f'<link>{url}</link>'
            f'<guid isPermaLink="true">{url}</guid>'
            f'<pubDate>{rfc822(post["date"])}</pubDate>'
            f'<description>{esc(post["summary"])}</description>'
            '</item>')
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<rss version="2.0"><channel>'
            f'<title>{esc(L["brand"])}</title>'
            f'<link>{BASE + L["index"]}</link>'
            f'<description>{esc(ABOUT[lang])}</description>'
            f'<language>{"ru" if lang == "ru" else "en"}</language>'
            f'<lastBuildDate>{rfc822(date.today().isoformat())}</lastBuildDate>'
            + ''.join(items) +
            '</channel></rss>')


def sitemap():
    """Карта сайта с hreflang: поисковик видит, что у страницы есть пара."""
    units = [
        ('/', '/en/', '', '1.0'),
        ('/start.html', '/en/start.html', '', '0.9'),
        ('/about.html', '/en/about.html', '', '0.7'),
        ('/map.html', '/en/map.html', '', '0.6'),
        ('/search.html', '/en/search.html', '', '0.5'),
        ('/series.html', '/en/series.html', '', '0.5'),
        ('/tags.html', '/en/tags.html', '', '0.5'),
    ]
    for slug in sorted(set(BY_SLUG['ru']) | set(BY_SLUG['en'])):
        ru, en = BY_SLUG['ru'].get(slug), BY_SLUG['en'].get(slug)
        units.append((ru['url'] if ru else '/en/posts/' + slug + '.html',
                      en['url'] if en else '/posts/' + slug + '.html',
                      (ru or en)['date'], '0.8'))
    for item in SERIES:
        if series_posts(item, 'ru') and series_posts(item, 'en'):
            units.append((series_index_url('ru', item['slug']),
                          series_index_url('en', item['slug']), '', '0.6'))
    for slug in TAGS['ru']:
        units.append((tag_url('ru', slug),
                      tag_url('en', slug) if slug in TAGS['en'] else '/en/tags.html', '', '0.4'))

    rows = []
    for ru_url, en_url, lastmod, priority in units:
        alternates = (f'<xhtml:link rel="alternate" hreflang="ru" href="{esc(BASE + ru_url)}"/>'
                      f'<xhtml:link rel="alternate" hreflang="en" href="{esc(BASE + en_url)}"/>'
                      f'<xhtml:link rel="alternate" hreflang="x-default" href="{esc(BASE + ru_url)}"/>')
        lm = f'<lastmod>{lastmod}</lastmod>' if lastmod else ''
        for loc in (ru_url, en_url):
            rows.append(f'<url><loc>{esc(BASE + loc)}</loc>{lm}{alternates}'
                        f'<changefreq>monthly</changefreq><priority>{priority}</priority></url>')
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
            'xmlns:xhtml="http://www.w3.org/1999/xhtml">'
            + ''.join(rows) + '</urlset>')


ROBOTS = """User-agent: *
Allow: /

Sitemap: https://offlinenet.tech/sitemap.xml
"""

def main():
    global WORLD_SVG, ASSET_V
    ASSET_V = asset_version()
    open(os.path.join(ROOT, 'asset-version'), 'w', encoding='utf-8').write(ASSET_V + '\n')
    shutil.rmtree(DIST, ignore_errors=True)
    os.makedirs(os.path.join(DIST, 'posts'), exist_ok=True)
    os.makedirs(os.path.join(DIST, 'en', 'posts'), exist_ok=True)
    os.makedirs(os.path.join(DIST, 'series'), exist_ok=True)
    os.makedirs(os.path.join(DIST, 'en', 'series'), exist_ok=True)
    os.makedirs(os.path.join(DIST, 'tags'), exist_ok=True)
    os.makedirs(os.path.join(DIST, 'en', 'tags'), exist_ok=True)

    WORLD_SVG = world_svg()
    open(os.path.join(DIST, 'world.svg'), 'w', encoding='utf-8').write(WORLD_SVG)
    with open(os.path.join(DIST, 'countries.json'), 'w', encoding='utf-8') as f:
        json.dump(countries_json(), f, ensure_ascii=False, separators=(',', ':'))
    # Публичный снимок статуса: страница перечитывает его в браузере. Внутри —
    # только счётчики и время, без имён мониторов, адресов и токенов.
    public_status = {
        'generated_at': KUMA.get('generated_at'),
        'available': bool(KUMA.get('available')),
        'services': KUMA.get('services') or {'total': 0, 'up': 0, 'down': 0, 'pending': 0},
        'backup': KUMA.get('backup') or {'state': 'unknown'},
    }
    with open(os.path.join(DIST, 'status-kuma.json'), 'w', encoding='utf-8') as f:
        json.dump(public_status, f, ensure_ascii=False, separators=(',', ':'))
    shutil.copyfile(os.path.join(STATIC, 'style.css'), os.path.join(DIST, 'style.css'))
    shutil.copyfile(os.path.join(STATIC, 'app.js'), os.path.join(DIST, 'app.js'))
    os.makedirs(os.path.join(DIST, 'icons'), exist_ok=True)
    for name in BRAND_FILES:
        shutil.copyfile(os.path.join(BRAND, name), os.path.join(DIST, 'icons', name))
    # На reg.ru-хостинге каталог /icons/ отдаёт только картинки: не-image (ico,
    # json) там 404. Поэтому favicon.ico и манифест лежат в корне сайта.
    shutil.copyfile(os.path.join(BRAND, 'favicon.ico'), os.path.join(DIST, 'favicon.ico'))
    shutil.copyfile(os.path.join(BRAND, 'manifest.journal.json'),
                    os.path.join(DIST, 'site.json'))

    open(os.path.join(DIST, 'index.html'), 'w', encoding='utf-8').write(page_index('ru'))
    open(os.path.join(DIST, 'map.html'), 'w', encoding='utf-8').write(page_map('ru'))
    open(os.path.join(DIST, 'start.html'), 'w', encoding='utf-8').write(page_start('ru'))
    open(os.path.join(DIST, 'search.html'), 'w', encoding='utf-8').write(page_search('ru'))
    open(os.path.join(DIST, 'en', 'index.html'), 'w', encoding='utf-8').write(page_index('en'))
    open(os.path.join(DIST, 'en', 'map.html'), 'w', encoding='utf-8').write(page_map('en'))
    open(os.path.join(DIST, 'en', 'start.html'), 'w', encoding='utf-8').write(page_start('en'))
    open(os.path.join(DIST, 'en', 'search.html'), 'w', encoding='utf-8').write(page_search('en'))
    open(os.path.join(DIST, 'tags.html'), 'w', encoding='utf-8').write(page_tags_index('ru'))
    open(os.path.join(DIST, 'about.html'), 'w', encoding='utf-8').write(page_about('ru'))
    open(os.path.join(DIST, 'en', 'tags.html'), 'w', encoding='utf-8').write(page_tags_index('en'))
    open(os.path.join(DIST, 'en', 'about.html'), 'w', encoding='utf-8').write(page_about('en'))
    for tag_lang, tag_folder in (('ru', 'tags'), ('en', 'en/tags')):
        for tag_slug_name in TAGS[tag_lang]:
            open(os.path.join(DIST, tag_folder, tag_slug_name + '.html'), 'w',
                 encoding='utf-8').write(page_tag(tag_lang, tag_slug_name))
    open(os.path.join(DIST, 'series.html'), 'w', encoding='utf-8').write(page_series_index('ru'))
    open(os.path.join(DIST, 'en', 'series.html'), 'w', encoding='utf-8').write(page_series_index('en'))
    for item in SERIES:
        for s_lang, folder in (('ru', 'series'), ('en', 'en/series')):
            if not series_posts(item, s_lang):
                continue
            open(os.path.join(DIST, folder, item['slug'] + '.html'), 'w', encoding='utf-8').write(
                page_series(s_lang, item))

    for lang in ('ru', 'en'):
        with open(os.path.join(DIST, f'search-index-{lang}.json'), 'w', encoding='utf-8') as f:
            json.dump(search_index(lang), f, ensure_ascii=False, separators=(',', ':'))

    for lang in ('ru', 'en'):
        folder = os.path.join(DIST, 'posts') if lang == 'ru' else os.path.join(DIST, 'en', 'posts')
        for post in POSTS[lang]:
            open(os.path.join(folder, post['slug'] + '.html'), 'w', encoding='utf-8').write(
                page_post(lang, post))

    for lng, path in (('ru', 'feed.xml'), ('en', 'en/feed.xml')):
        open(os.path.join(DIST, path), 'w', encoding='utf-8').write(feed(lng))
    open(os.path.join(DIST, 'sitemap.xml'), 'w', encoding='utf-8').write(sitemap())
    open(os.path.join(DIST, 'robots.txt'), 'w', encoding='utf-8').write(ROBOTS)

    print(f"built ru={len(POSTS['ru'])} en={len(POSTS['en'])} posts; "
          f"world={len(load_world())} features")


if __name__ == '__main__':
    main()
