#!/usr/bin/env python3
"""Командный пункт владельца: внутренние страницы портала core.offlinenet.io.

Собирает bot.html (команды из кода бота), resources.html (домены, стеки и внешние
кабинеты из docs/inventory.md и схема) и кладёт рядом с ручной панелью index.html.
Правила разделения сайтов — docs/portal-map.md.
"""
import os, re, html, json, time, shutil, subprocess, urllib.request, urllib.error, hashlib
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
import checks_page
import code_page
import code_review_page
import inventory_page
import map_page
import md
import journal_tests
import loop_page
import one_page
import control_page
import vscode_page
import spiral_page
import program_page
import tasks_page
import engine_page
import deploy_page
import releases_page
import registry_page
import agent_page
import plugins_page
import commands_page
import knowledge_page
import catalog_page
import analytics_page
import dispatcher_page
import admin_page
import tags_page
import scripts_page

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
DNS_MAP = os.path.join(REPO, 'docs', 'dns-map.md')
RECOVERY = os.path.join(REPO, 'docs', 'recovery.md')
PAYMENTS = os.path.join(REPO, 'docs', 'payments.json')
REPOSITORIES = os.path.join(REPO, 'docs', 'repositories.md')
RECIPES = os.path.join(REPO, 'docs', 'recipes.json')
DSH_DOC = os.path.join(ROOT, 'dsh.md')
MODELS_DOC = os.path.join(ROOT, 'models.md')
MEMORY_DOC = os.path.join(ROOT, 'memory.md')
CRYPTO_DOC = os.path.join(ROOT, 'crypto.md')
MCP_DOC = os.path.join(ROOT, 'mcp.md')
PERPLEXITY_DOC = os.path.join(ROOT, 'perplexity.md')
TOOLS_DOC = os.path.join(ROOT, 'tools.md')
RULES_DOC = os.path.join(ROOT, 'rules.md')
JOURNAL_DOC = os.path.join(ROOT, 'journal.md')
SECURITY = os.path.join(REPO, 'docs', 'security.md')
BACKLOG = os.path.join(REPO, 'docs', 'backlog.md')
LEDGER = os.path.join(REPO, 'inbox', 'duty', 'ledger.md')
POLYGON = os.path.join(REPO, 'docs', 'polygon.md')
BACKUP_CHECKS = os.path.join(REPO, 'docs', 'backup-checks.md')
PARALLEL = os.path.join(REPO, 'docs', 'parallel-sessions.md')
SESSION_ARCHIVE = os.path.join(REPO, 'docs', 'session-archive.md')
SESSIONS_DIR = os.path.join(REPO, 'docs', 'sessions')
CLAIMS_JSON = os.path.join(REPO, 'docs', 'portal', 'claims.json')
GITHUB_PORTAL = os.path.join(REPO, 'docs', 'github', 'portal.md')
RULES_REGISTRY = os.path.join(REPO, 'docs', 'rules', 'registry.json')
IMPROVEMENTS_JSON = os.path.join(REPO, 'docs', 'improvements.json')
KUMA_PUBLIC = os.environ.get('KUMA_PUBLIC', 'https://status.offlinenet.io').rstrip('/')
KUMA_SLUG = os.environ.get('KUMA_SLUG', 'stratum')

# Одна версия на сборку. Перед правкой любой страницы поднимать выше последнего
# тега portal-v*: деплой не выпускает ту же версию дважды.
VERSION = '1.48.2'

# Хеш страницы (docs/spiral-stratum.md §13): sha256 от HTML, в котором поля хеша
# пусты, а версия, коммит и время сборки заменены метками. Так хеш зависит только
# от содержимого, а проверка повторяет тот же расчёт. Версий блоков намеренно нет.
PAGE_HASH_TOKEN = '__page_hash__'
BUILD_AT_TOKEN = '__build_at__'
VERSIONS_PAGE = 'versions.html'

# Сайты, страницы которых собираются вне портала, но входят в общий индекс версий.
# Сканируются локальные артефакты сборки; на CI журнала может не быть — тогда таблица
# сайта просто не появляется, ошибки нет.
SITE_SCAN = (
    ('Журнал', 'https://offlinenet.tech/',
     os.path.join(REPO, 'journal', 'dist'), 'journal/dist'),
    ('Сайт Spiral', 'https://spiral.stratum.is/',
     os.path.join(REPO, 'infra', 'spiral-site', 'html'), 'infra/spiral-site/html'),
)
META_VERSION = re.compile(r'<meta name=build-version content="([^"]+)">')
META_COMMIT = re.compile(r'<meta name=build-commit content="([^"]+)">')
PAGE_HASH_META = re.compile(r'<meta name=page-hash content="([0-9a-f]{8})">')
PAGE_HASH_FOOT = re.compile(r'<span id="page-hash">([0-9a-f]{8})</span>')

ICONS = os.path.join(REPO, 'infra', 'pwa', 'assets')
ICON_FILES = (
    'favicon.svg', 'favicon.ico', 'favicon-16.png', 'favicon-32.png', 'favicon-48.png',
    'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
    'icon-monochrome-512.png',
    'mask-icon.svg', 'og-image.png', 'browserconfig.xml', 'mstile-150x150.png',
)


def install_icons(out):
    """Положить бренд-набор рядом с HTML: иконки генерируются скриптом, не правятся руками."""
    dst = os.path.join(out, 'icons')
    os.makedirs(dst, exist_ok=True)
    for name in ICON_FILES:
        shutil.copyfile(os.path.join(ICONS, name), os.path.join(dst, name))
    shutil.copyfile(os.path.join(ICONS, 'manifest.portal.json'),
                    os.path.join(dst, 'site.json'))


def build_info():
    commit = os.environ.get('PORTAL_COMMIT', '').strip()
    if not commit:
        try:
            commit = subprocess.check_output(
                ['git', '-c', 'safe.directory=*', '-C', REPO, 'rev-parse', '--short', 'HEAD'],
                text=True, stderr=subprocess.DEVNULL).strip()
        except Exception:
            commit = '—'
    try:
        now = datetime.now(ZoneInfo('Europe/Moscow'))
    except Exception:
        now = datetime.now()
    return {'version': VERSION, 'commit': commit,
            'at': now.strftime('%Y-%m-%d %H:%M') + ' MSK'}


BUILD = build_info()

# Страница → подпись в меню → группа → источник → дата проверки.
# Единственный список — реестр docs/portal/registry.json: меню (NAV_TREE больше нет),
# карта портала и проверки собираются из него, поэтому страница не может
# выпасть из одного места и остаться в другом. PAGES ниже — вид реестра для читателей.
REGISTRY_JSON = os.path.join(REPO, 'docs', 'portal', 'registry.json')


def load_pages(path=REGISTRY_JSON):
    """Страницы портала из реестра: строка реестра → кортеж PAGES и папка меню."""
    with open(path, encoding='utf-8') as handle:
        registry = json.load(handle)
    rows = registry.get('pages', [])
    pages = [
        (row['slug'], row['title'], row['group'], row['source'], row['checked'])
        for row in rows
    ]
    folders = {row['slug']: (row.get('folder') or '') for row in rows}
    if not pages:
        raise SystemExit('registry.json: нет списка страниц')
    return pages, folders


PAGES, PAGE_FOLDER = load_pages()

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
/* th scope=row — заголовок строки в таблицах «ключ–значение»: семантика для
   читалки, вид — как у обычной ячейки (иначе первая колонка станет КАПСОМ). */
th[scope=row] { font:inherit; color:inherit; text-transform:none; letter-spacing:normal;
  border-top:1px solid var(--line); }
th { font:10.5px/1.4 ui-monospace,Consolas,monospace; color:var(--muted);
  text-transform:uppercase; letter-spacing:1px; border-top:none; }
td code { font:12.5px ui-monospace,Consolas,monospace; background:#f1efe9; padding:1px 4px; }
/* Длинный URL в ячейке больше не раздвигает таблицу: на телефоне страница
   уезжала в горизонтальный скролл (нашла ui-review страницы /mcp.html 08.12). */
td { overflow-wrap:anywhere; }
td code { overflow-wrap:anywhere; }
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
.downloads { display:flex; flex-wrap:wrap; gap:10px; margin:14px 0 18px; }
.downloads a { display:inline-block; padding:8px 12px; border:1px solid var(--accent); color:var(--accent); text-decoration:none; font:11.5px/1.4 ui-monospace,Consolas,monospace; }
.downloads a:hover { background:var(--accent); color:#fff; }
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
.figure .figure-cap { margin:10px 0 0; font-size:12px; line-height:1.5; color:var(--muted); }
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
.k { display:block; margin-top:3px; color:var(--muted); font:10.5px/1.3 ui-monospace,Consolas,monospace; }
.meta { color:var(--muted); font:10.5px/1.4 ui-monospace,Consolas,monospace; margin:6px 0 14px; }
.meta code { background:none; padding:0; }
.dot { display:inline-block; width:8px; height:8px; border-radius:50%; background:#bbb; margin-right:6px; }
.dot.g { background:#2f6b3a; } .dot.y { background:#c08a1e; } .dot.r { background:#a33; }
.rc { border-top:1px solid var(--line); padding:14px 0 6px; }
.rc h3 { margin:0 0 2px; font-size:14px; }
.rc ol { margin:6px 0; padding-left:20px; }
.note { border:1px solid var(--line); background:#fff; padding:10px 14px; margin:12px 0; }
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

.program-svg { display:block; width:100%; height:auto; margin:8px 0 16px; border:1px solid var(--line); background:#fff; }
.program-flow { display:block; width:100%; max-width:680px; height:auto; margin:8px 0; }
details.plan-item { border:1px solid var(--line); background:#fff; margin:0 0 8px; }
details.plan-item summary { cursor:pointer; padding:8px 10px; font:13px/1.45 ui-monospace,Consolas,monospace; }
details.plan-item[open] summary { border-bottom:1px solid var(--line); }
details.plan-item p { margin:8px 10px; }
.program-stage { margin:18px 0; }
"""

# Внешние ссылки меню — единственное, что не является страницей портала.
# Ставятся в конец своей группы.
NAV_EXTERNAL = {
    'Инфраструктура': [('https://status.offlinenet.io', 'статус · Kuma'),
               ('https://infra.offlinenet.io', 'стеки · Portainer'),
               ('https://logs.offlinenet.io', 'логи · Dozzle')],
    'Проект': [('https://offlinenet.tech', 'витрина · offlinenet.tech'),
               ('https://stratum.is', 'stratum.is')],
}


def nav_tree():
    """Группы меню: страницы реестра в их порядке (с папками) плюс внешние ссылки.

    Отдельного списка меню нет намеренно: пока их было два (NAV_TREE и PAGES),
    три страницы (control, plugins, mobile) жили в меню, но выпали из карты
    портала — владелец видел 21 страницу при 24 живых. Теперь разойтись нечему.
    Папка (поле `folder` в реестре) собирает подряд идущие страницы группы в
    сворачиваемый подсписок — один уровень, корень → папка → страница.
    """
    tree, seen, seen_folders = [], set(), set()
    for href, label, group, _source, _checked in PAGES:
        if not tree or tree[-1][0] != group:
            if group in seen:
                raise SystemExit(f'PAGES: группа «{group}» должна идти подряд')
            seen.add(group)
            seen_folders = set()
            tree.append((group, []))
        folder = PAGE_FOLDER.get(href, '')
        items = tree[-1][1]
        last = items[-1] if items else None
        last_folder = last[1] if isinstance(last, tuple) and len(last) == 3 and last[0] == 'folder' else None
        if folder:
            if last_folder == folder:
                last[2].append((href, label))
            else:
                if folder in seen_folders:
                    raise SystemExit(f'PAGES: папка «{folder}» в группе «{group}» должна идти подряд')
                seen_folders.add(folder)
                items.append(('folder', folder, [(href, label)]))
        else:
            items.append((href, label))
    external = {g: list(items) for g, items in NAV_EXTERNAL.items()}
    for _group, items in tree:
        items.extend(external.pop(_group, []))
    if external:
        raise SystemExit('NAV_EXTERNAL: группа без страниц в PAGES: ' + ', '.join(external))
    return tree


def _nav_link(href, label, active):
    return f'<li{" class=active" if href == active else ""}><a href="{href}">{label}</a></li>'


def nav(active):
    parts = ['<aside class="sidenav"><div class="navtitle">навигатор</div>']
    for group, items in nav_tree():
        chunks = []
        for item in items:
            if isinstance(item, tuple) and len(item) == 3 and item[0] == 'folder':
                sub = ''.join(_nav_link(href, label, active) for href, label in item[2])
                chunks.append(f'<li><details open><summary>{item[1]}</summary><ul>{sub}</ul></details></li>')
            else:
                href, label = item
                chunks.append(_nav_link(href, label, active))
        parts.append(f'<details open><summary>{group}</summary><ul>{"".join(chunks)}</ul></details>')
    parts.append('</aside>')
    return ''.join(parts)


def shell(title, subtitle, body, active):
    return f"""<!doctype html><html lang=ru><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1">
<title>{html.escape(title)} — Stratum</title>
<link rel=stylesheet href=style.css>
<link rel=icon href="icons/favicon.ico" sizes="48x48">
<link rel=icon type=image/svg+xml href="icons/favicon.svg">
<link rel=apple-touch-icon href="icons/apple-touch-icon.png">
<link rel=mask-icon href="icons/mask-icon.svg" color="#0d1631">
<link rel=manifest href="icons/site.json">
<meta name=theme-color content="#0d1631">
<meta name=msapplication-TileColor content="#0d1631">
<meta name=msapplication-config content="icons/browserconfig.xml">
<meta property=og:site_name content="Stratum">
<meta property=og:type content=website>
<meta property=og:title content="{html.escape(title)} — Stratum">
<meta property=og:description content="{html.escape(subtitle)}">
<meta property=og:image content="https://stratum.is/icons/og-image.png">
<meta name=twitter:card content=summary_large_image>
<meta name=build-version content="{BUILD['version']}">
<meta name=build-commit content="{BUILD['commit']}">
<meta name=page-hash content="{PAGE_HASH_TOKEN}">
</head>
<body><div class=wrap><div class=shell>
{nav(active)}
<main>
<header><h1><a href=index.html>Stratum</a></h1>
<div class=sub>{html.escape(subtitle)}</div></header>
{body}
<footer>внутренняя панель · доступ по списку · <a href="https://offlinenet.tech">журнал</a>
 · <a href=sitemap.html>карта портала</a>
 · v{BUILD['version']} · {BUILD['commit']} · хеш <span id="page-hash">{PAGE_HASH_TOKEN}</span>
 · собрано {BUILD['at']} · <a href=versions.html>версии</a></footer>
</main>
</div></div></body></html>"""


def canonical_page(text, meta=None):
    """HTML без собственных метаданных сборки — вход для расчёта и проверки.

    Из хеша исключены поля хеша, версия, коммит и время сборки: иначе он менялся бы
    на каждой сборке и каждом коммите, вопреки правилу §13. meta — версия и коммит
    именно этой страницы (по умолчанию — текущая сборка).
    """
    meta = meta or BUILD
    text = PAGE_HASH_META.sub(
        '<meta name=page-hash content="' + PAGE_HASH_TOKEN + '">', text)
    text = PAGE_HASH_FOOT.sub(
        '<span id="page-hash">' + PAGE_HASH_TOKEN + '</span>', text)
    text = text.replace('v' + meta['version'], PAGE_HASH_TOKEN)
    if re.fullmatch(r'[0-9a-f]{7,40}', meta['commit']):
        text = re.sub(r'(?<![0-9a-f])' + re.escape(meta['commit']) + r'(?![0-9a-f])',
                      PAGE_HASH_TOKEN, text)
    text = re.sub(r'(коммит )[0-9a-f]{7,40}', r'\1' + PAGE_HASH_TOKEN, text)
    return re.sub(r'\d{4}-\d{2}-\d{2} \d{2}:\d{2} (?:MSK|МСК)', BUILD_AT_TOKEN, text)


def page_hash(text, meta=None):
    """Хеш страницы: sha256 от HTML с пустыми метаданными сборки, 8 символов."""
    return hashlib.sha256(canonical_page(text, meta).encode('utf-8')).hexdigest()[:8]


def finalize_page(path):
    """Подставить хеш в мета и подвал одной страницы; вернуть хеш."""
    name = os.path.basename(path)
    with open(path, encoding='utf-8') as fh:
        text = fh.read()
    if PAGE_HASH_TOKEN not in text:
        raise SystemExit(f'{name}: нет поля page-hash — страница собрана без shell')
    digest = page_hash(text)
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(text.replace(PAGE_HASH_TOKEN, digest))
    return digest


def finalize_pages(out):
    """Подставить хеш во все страницы, кроме индекса версий (он пишется после)."""
    return {name: finalize_page(os.path.join(out, name))
            for name in sorted(f for f in os.listdir(out) if f.endswith('.html'))
            if name != VERSIONS_PAGE}


def scan_site_pages():
    """Страницы других наших сайтов: локальные артефакты сборки и их хеши."""
    rows = []
    for site, base, directory, source_root in SITE_SCAN:
        if not os.path.isdir(directory):
            continue
        files = []
        for root, _dirs, names in os.walk(directory):
            files.extend(os.path.join(root, name) for name in names if name.endswith('.html'))
        for path in sorted(files):
            rel = os.path.relpath(path, directory).replace(os.sep, '/')
            with open(path, encoding='utf-8') as fh:
                text = fh.read()
            found = PAGE_HASH_META.search(text)
            version = META_VERSION.search(text)
            commit = META_COMMIT.search(text)
            digest = found.group(1) if found else hashlib.sha256(
                text.encode('utf-8')).hexdigest()[:8]
            if rel == 'index.html':
                href = base
            elif rel == 'en/index.html':
                href = base + 'en/'
            else:
                href = base + rel
            rows.append({
                'site': site, 'title': rel, 'href': href,
                'version': ('v' + version.group(1)) if version else '—',
                'commit': commit.group(1) if commit else '—',
                'hash': digest, 'source': source_root + '/' + rel,
            })
    return rows


def versions_table(rows):
    trs = ''.join(
        f'<tr><td><a href="{html.escape(row["href"])}">{html.escape(row["title"])}</a></td>'
        f'<td class=d>{html.escape(row["version"])}</td>'
        f'<td class=d><code>{html.escape(row["commit"])}</code></td>'
        f'<td class=d><code>{html.escape(row["hash"])}</code></td>'
        f'<td class=d><code>{html.escape(row["source"])}</code></td></tr>'
        for row in rows)
    return ('<table><thead><tr><th scope="col">страница</th><th scope="col">версия</th>'
            '<th scope="col">коммит</th><th scope="col">хеш</th><th scope="col">источник</th>'
            '</tr></thead><tbody>' + trs + '</tbody></table>')


def page_versions(hashes):
    """Индекс версий всех сайтов: страница · версия · коммит · хеш · источник."""
    portal = []
    for href, title, _group, source, _checked in PAGES:
        portal.append({'title': title, 'href': href, 'version': 'v' + BUILD['version'],
                       'commit': BUILD['commit'], 'hash': hashes.get(href, '—'),
                       'source': source})
    external = scan_site_pages()
    sections = ['<h2>Портал</h2>' + versions_table(portal)]
    for site, _base, _directory, _source in SITE_SCAN:
        rows = [row for row in external if row['site'] == site]
        if rows:
            sections.append(f'<h2>{html.escape(site)}</h2>' + versions_table(rows))
    total = len(portal) + len(external)
    sites = 1 + len({row['site'] for row in external})
    body = f"""<p class=lead>Страницы всех сайтов, которые мы собираем: портал, журнал и сайт
Spiral. Хеш — sha256 от HTML (8 символов); у страниц без своего <code>meta page-hash</code>
он считается от отданного файла. Сгенерированные страницы журнала
лежат в git и пересобираются шагом CI: иначе сборка на хосте (там нет node) их не
видит и строка без хеша остаётся навсегда. Список строится сборкой из реестра страниц (`registry.json`) и локальных
артефактов сайтов; руками не правится.</p>
<div class=note><b>v{BUILD['version']}</b> · коммит {BUILD['commit']} · собрано {BUILD['at']}
 · {sites} сайта · {total} страниц</div>
{''.join(sections)}
<p class=meta>Хеш страницы дополняет номера объектов реестра (<code>docs/recon/</code>),
а не заменяет их: у объектов свои номера и версии. Версий блоков нет намеренно.</p>"""
    return shell('Версии', 'все сайты · страница · версия · коммит · хеш · источник',
                 body, VERSIONS_PAGE)


def plural(n, one, few, many):
    """Русское склонение: 1 команда, 2 команды, 5 команд."""
    n = abs(n) % 100
    if 11 <= n <= 14:
        return many
    n %= 10
    return one if n == 1 else (few if 2 <= n <= 4 else many)


def page_index(cmds):
    body = open(os.path.join(ROOT, 'index_body.html'), encoding='utf-8').read()
    # Цифры на панели не пишутся руками: количество команд считается из ui.js.
    total = sum(len(v) for v in cmds.values())
    body = body.replace('{{BOT_COMMANDS}}',
                        f'{total} {plural(total, "команда", "команды", "команд")}')
    if '{{' in body:
        raise SystemExit('index_body.html: незаполненный плейсхолдер')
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
    # Порядок канонический, но новые группы не теряются: 1.17.0 добавила «Теги»,
    # а жёсткий список групп оставил её за бортом страницы бота (60 команд вместо 66).
    order = ['Справка', 'Проект', 'Теги', 'ИИ', 'Сервер', '360', 'Прочее']
    ordered = {g: groups[g] for g in order if g in groups}
    for g, rows in groups.items():
        if g not in ordered:
            ordered[g] = rows
    return ordered


INVENTORY_SECTIONS = {
    'server': 'Сервер', 'domains': 'Домены', 'stacks': 'Стеки', 'mail': 'Почта',
    'cabinets': 'Внешние кабинеты', 'monitoring': 'Мониторинг',
    'certs': 'Сертификаты', 'timers': 'Таймеры', 'logins': 'Вход',
    'checks': 'Проверки хостинга',
}


def inventory_tables():
    """Таблицы инвентаря по разделам: имя → строки ячеек.

    Одна функция и один словарь: новый раздел в inventory.md виден на страницах
    без правки каждой страницы — достаточно добавить его в INVENTORY_SECTIONS.
    """
    try:
        text = open(INVENTORY, encoding='utf-8').read()
    except OSError:
        return {}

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
            if cells and cells[0].lower() in ('домен', 'стек', 'адрес', 'таймер', 'что',
                                              'проверка', 'сервис', 'параметр',
                                              'сертификат'):
                continue
            rows.append(cells)
        return rows

    return {key: table_after(heading) for key, heading in INVENTORY_SECTIONS.items()}


def page_bot(commands):
    count = sum(len(v) for v in commands.values())
    sections = []
    for group, rows in commands.items():
        body = ''.join(f'<tr><td><code>/{c}</code></td><td class=d>{html.escape(t)}</td></tr>'
                       for c, t in rows)
        sections.append(f'<h2>{html.escape(group)}</h2><table>{body}</table>')
    # Что умеет бот и как идёт сообщение — отдельным источником (bot-features.md
    # и bot-flow.svg): текст читается в GitHub, а страница собирается из него же.
    # Источник страницы — обязателен: пропал файл, сборка падает, а не отдаёт
    # «страницу без книги» (гейт portal ищет ровно этот файл в диффе).
    with open(os.path.join(ROOT, 'bot-features.md'), encoding='utf-8') as handle:
        features, _toc = md.render(handle.read())
    features = '<div class=guide>' + features + '</div>'
    with open(os.path.join(ROOT, 'bot-flow.svg'), encoding='utf-8') as handle:
        cap = ('<p class=figure-cap>Путь сообщения: тема → приём → очередь → '
               'агент → ответ в тему и в веб. Красный пунктир — служебная тема, '
               'где задача не запускается.</p>')
        figure = '<div class=figure>' + handle.read() + cap + '</div>'
    body = f"""<p class=lead>Бот — тонкое окно к тому же агенту, что и веб: тема в Telegram
и вкладка в браузере смотрят в один разговор. Ниже — что бот умеет, схема пути
сообщения и все {count} команд; список команд собирается из кода бота при сборке
портала. Подробный разбор со сценариями, кнопками и глоссарием —
<a href="guide.html">инструкция</a>.</p>
{figure}{features}<h2>Все команды · {count}</h2>
<div class=lead>По группам, как в меню бота. Описание — из того же списка, что
показывает Telegram.</div>
{''.join(sections)}"""
    return shell('Бот', f'Telegram-бот · {count} команд', body, 'bot.html')


def page_guide():
    src = open(os.path.join(ROOT, 'guide.md'), encoding='utf-8').read()
    body_html, toc = md.render(src)
    body = ('<p class=lead>Инструкция к боту: модель работы, сценарии, каждая кнопка, '
            'каждая команда, нюансы и глоссарий. Читать целиком не обязательно — '
            'в начале оглавление.</p>' + toc + '<div class=guide>' + body_html + '</div>')
    return shell('Инструкция', 'бот · сценарии, кнопки, команды, глоссарий', body, 'guide.html')

def page_mechanics():
    src = open(os.path.join(REPO, 'docs', 'architecture', 'zodchy.md'), encoding='utf-8').read()
    body_html, toc = md.render(src)
    body = ('<p class=lead>Механика «Зодчий»: как новая мысль находит место в контуре, '
            'что проверяется до решения и какие правила не дают проекту превратиться в ОС. '
            'Протокол можно выгрузить и положить в новый проект.</p>'
            '<div class=downloads>'
            '<a href="zodchy-protocol.md" download>Выгрузить протокол</a>'
            '<a href="zodchy-start.md" download>Промт для нового проекта</a>'
            '<a href="zodchy-map.yaml" download>Карта spiral-ui (YAML)</a>'
            '<a href="zodchy-map-template.yaml" download>Шаблон карты</a>'
            '<a href="zodchy-card.md" download>Карточка идеи</a>'
            '</div>' + toc + '<div class=guide>' + body_html + '</div>')
    return shell('Механика «Зодчий»', 'архитектурный диспетчер контура · протокол и выгрузка',
                 body, 'mechanics.html')

def page_second_opinion():
    src = open(os.path.join(ROOT, 'second-opinion.md'), encoding='utf-8').read()
    body_html, toc = md.render(src)
    body = ('<p class=lead>Как просить второе мнение у Perplexity без утечек: когда это '
            'полезно, как собрать контекст, что делать с ответом. Отправляет владелец — '
            'автоматики нет.</p>' + toc + '<div class=guide>' + body_html + '</div>')
    return shell('Второе мнение', 'perplexity · сценарии · границы', body, 'second-opinion.html')

def page_mobile():
    src = open(os.path.join(ROOT, 'mobile.md'), encoding='utf-8').read()
    body_html, toc = md.render(src)
    body = ('<p class=lead>Как поставить агента на домашний экран iPhone, что это даёт '
            'и что будет дальше — своя иконка и нативное приложение.</p>' + toc +
            '<div class=guide>' + body_html + '</div>')
    return shell('С телефона', 'вход · iPhone · PWA', body, 'mobile.html')


def page_resources(tables):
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

    def cab_rows(items):
        """Внешние кабинеты: имя — ссылкой, если в инвентаре адрес; ключ — пометкой."""
        out = []
        for i in items:
            if len(i) < 3:
                continue
            name, url, what = i[0].replace('`', ''), i[1].strip(), i[2].replace('`', '')
            key = i[3].replace('`', '') if len(i) > 3 else ''
            title = (f'<a href="{html.escape(url)}">{html.escape(name)}</a>'
                     if url.startswith('http') else html.escape(name))
            tail = html.escape(what)
            if key:
                tail += f'<span class=k>{html.escape(key)}</span>'
            out.append(f'<tr><td>{title}</td><td class=d>{tail}</td></tr>')
        return ''.join(out)

    def cert_rows(items):
        """Сертификаты: три колонки — номер, хосты, срок."""
        out = []
        for i in items:
            if len(i) < 3:
                continue
            out.append(f'<tr><td><code>{html.escape(i[0].strip("`"))}</code></td>'
                       f'<td class=d>{html.escape(i[1].strip("`"))}</td>'
                       f'<td class=d>{html.escape(i[2])}</td></tr>')
        return ''.join(out)

    body = f"""<p class=lead>Домены, стеки, таймеры, входы, почта, сертификаты, регулярные проверки
и внешние кабинеты — всё из <code>docs/inventory.md</code>. Пароли и ключи здесь не
публикуются — только места, где они лежат.</p>
<section><h2>Домены</h2><table><tr><th>домен</th><th>где DNS · назначение</th></tr>{rows(tables.get('domains', []))}</table>
<h2>Внешние кабинеты</h2>
<table><tr><th>сервис</th><th>что держим · где ключ</th></tr>{cab_rows(tables.get('cabinets', []))}</table>
{section('Почта', ('адрес', 'где · как работает'), tables.get('mail', []))}
<h2>Стеки</h2><table><tr><th>стек</th><th>что внутри · тома</th></tr>{rows(tables.get('stacks', []))}</table>
{section('Таймеры', ('таймер', 'когда · что делает'), tables.get('timers', []))}
{section('Вход', ('что', 'адрес · механизм'), tables.get('logins', []))}
{section('Проверки хостинга', ('проверка', 'где · периодичность · последний раз'), tables.get('checks', []))}
<h2>Сертификаты</h2>
<table><tr><th>№</th><th>хост(ы)</th><th>действует до</th></tr>{cert_rows(tables.get('certs', []))}</table>
<h2>Где что смотреть</h2>
<table>
<tr><td><a href="https://status.offlinenet.io">Статус</a></td><td class=d>мониторы Kuma, алерты в Telegram</td></tr>
<tr><td><a href="https://infra.offlinenet.io">Portainer</a></td><td class=d>стеки и контейнеры</td></tr>
<tr><td><a href="https://nginx.offlinenet.io">NPM</a></td><td class=d>маршруты и сертификаты</td></tr>
<tr><td><a href="https://logs.offlinenet.io">Логи</a></td><td class=d>Dozzle</td></tr>
<tr><td><a href="https://beszel.offlinenet.io">Ресурсы</a></td><td class=d>CPU, память, диск</td></tr>
<tr><td><a href="https://searxng.offlinenet.io">Поиск</a></td><td class=d>свой SearXNG; история — <a href="https://searxng.offlinenet.io/history">/history</a></td></tr>
<tr><td><a href="https://agents.offlinenet.io">Агент</a></td><td class=d>веб-интерфейс DSH</td></tr>
</table>
<h2>Код и документы</h2>
<table>
<tr><td><a href="https://github.com/vdovets/Stratum">Репозиторий</a></td><td class=d>GitHub: код, PR, история</td></tr>
<tr><td><a href="documents.html">Документы</a></td><td class=d>все файлы docs/ с описанием</td></tr>
<tr><td><a href="recon.html">Сверка</a></td><td class=d>реестр, матрица, пробелы</td></tr>
</table></section>"""
    body = body.replace('</section>', '') + '<section>' + _infra_body(tables) + '</section>'
    return shell('Сервер: ресурсы', 'кабинеты, домены, стеки, почта, сертификаты и схема', body, 'resources.html')


def _infra_body(tables):
    svg = open(os.path.join(ROOT, 'infra.svg'), encoding='utf-8').read()
    server = ''.join(
        f'<tr><td>{html.escape(i[0])}</td>'
        f'<td class=d>{html.escape(" · ".join(i[1:]).replace("`", ""))}</td></tr>'
        for i in tables.get('server', []) if len(i) > 1)
    return f"""<h2>Схема</h2>
<div class=figure>{svg}</div>
<h2>Железо и ОС</h2>
<table>{server}</table>
<h2>Принципы</h2>
<table>
<tr><td>Один вход</td><td class=d>наружу смотрят только NPM (80/443) и SSH (2222); сервисы не публикуют порты</td></tr>
<tr><td>Всё в стеках</td><td class=d>никаких <code>docker run</code> для сервисов — только compose в Portainer</td></tr>
<tr><td>Один агент</td><td class=d>веб и бот — два окна к живому агенту, а не два разных агента</td></tr>
<tr><td>Свои данные</td><td class=d>поиск и распознавание речи работают локально, без внешних API</td></tr>
<tr><td>Всё видно</td><td class=d>маршруты — в NPM, стеки — в Portainer, мониторы — в Kuma, логи — в Dozzle</td></tr>
</table>"""

def meta(source, checked=None):
    if checked is None:
        checked = next((p[4] for p in PAGES if p[3] == source), '2026-12-03')
    return (f'<p class=meta>источник: <code>{html.escape(source)}</code>'
            f' · сверено {checked} · сборка {BUILD["at"]}</p>')


def dot(checked):
    try:
        days = (date.today() - date.fromisoformat(checked)).days
    except ValueError:
        return '<span class=dot></span>'
    cls = 'g' if days <= 14 else ('y' if days <= 45 else 'r')
    return f'<span class="dot {cls}" title="{days} дн."></span>'


def page_dns():
    text = re.sub(r'^#\s+.*\n', '', open(DNS_MAP, encoding='utf-8').read(), count=1)
    body_html, _ = md.render(text)
    body = ('<p class=lead>Зона <code>offlinenet.io</code> из панели reg.ru: 48 записей, '
            '11 рабочих сервисов, 12 зарезервированных имён без маршрута и три странности. '
            'Что делать с новым именем — в конце.</p>'
            + meta('docs/dns-map.md') + '<div class=guide>' + body_html + '</div>')
    return shell('DNS', 'зона offlinenet.io · записи и маршруты', body, 'dns.html')


def page_recovery():
    text = re.sub(r'^#\s+.*\n', '', open(RECOVERY, encoding='utf-8').read(), count=1)
    body_html, _ = md.render(text)
    body = ('<p class=lead>Если сервер умер: порядок от «упал стек» до «нового VPS с нуля», '
            'с командами restic и проверкой после подъёма.</p>'
            + meta('docs/recovery.md') + '<div class=guide>' + body_html + '</div>')
    return shell('Восстановление', 'авария · шаги · бэкапы', body, 'recovery.html')


def page_repositories():
    return page_md(REPOSITORIES, 'Наши репозитории', 'GitHub · рабочий и резервные', 'repositories.html',
                   'Три репозитория на GitHub под аккаунтом <code>vdovets</code>: рабочий '
                   '<code>Stratum</code> и два занятых «на будущее» имени. Как есть на 2026-12-06.')


MEMORY_INDEX = os.path.join(REPO, '.cache', 'memory-index.json')
MEMORY_STATE = os.path.join(REPO, 'var', 'state', 'memory.json')


def memory_state_md():
    """Блок чисел памяти для страницы: состояние с хоста, а не текст руками (0023).

    Сборка на сервере видит .cache и var/state; сборка в CI — нет, и тогда
    страница честно говорит, что состояние не подхвачено.
    """
    index = None
    try:
        with open(MEMORY_INDEX, encoding='utf-8') as handle:
            index = json.load(handle)
    except Exception:
        index = None
    last = None
    try:
        with open(MEMORY_STATE, encoding='utf-8') as handle:
            last = json.load(handle)
    except Exception:
        last = None
    if not isinstance(index, dict):
        return '_Состояние в этой сборке недоступно: числа печатает `node scripts/memory-state.mjs`._'
    files = index.get('files') if isinstance(index.get('files'), dict) else {}
    chunks = 0
    for item in files.values():
        if isinstance(item, dict) and isinstance(item.get('chunks'), list):
            chunks += len(item['chunks'])
    size = os.path.getsize(MEMORY_INDEX) / 1048576 if os.path.exists(MEMORY_INDEX) else 0
    rows = [
        ('Документов в индексе', str(len(files))),
        ('Фрагментов', str(chunks)),
        ('Размер индекса', '%.1f МБ' % size),
        ('Собран', str(index.get('builtAt') or '—')),
        ('Модель', str(index.get('model') or '—')),
    ]
    if isinstance(last, dict) and last.get('code') == 0:
        rows.append(('Последний прогон таймера',
                     'код 0, %s с, %s' % (last.get('durationSec') or '?', last.get('finishedAt') or '—')))
    body = ['| Показатель | Значение |', '|---|---|']
    body += ['| %s | %s |' % (key, value) for key, value in rows]
    body.append('')
    body.append('_Числа собраны из состояния при сборке страницы; повторить: `node scripts/memory-state.mjs`._')
    return '\n'.join(body)


def page_md(path, title, subtitle, active, lead):
    text = re.sub(r'^#\s+.*\n', '', open(path, encoding='utf-8').read(), count=1)
    if '<!-- state:memory -->' in text:
        text = text.replace('<!-- state:memory -->', memory_state_md())
    body_html, _ = md.render(text)
    body = (f'<p class=lead>{lead}</p>' + meta(os.path.relpath(path, REPO))
            + '<div class=guide>' + body_html + '</div>')
    return shell(title, subtitle, body, active)


def page_dsh():
    return page_md(DSH_DOC, 'DSH', 'агент · инструменты, плагины, сценарии', 'dsh.html',
                   'Что умеет агент, что можно попросить и где границы. Проверено на 0.2.2-rc.5.')


def page_memory():
    return page_md(MEMORY_DOC, 'Память', 'память · слои · качество поиска', 'memory.html',
                   'Что лежит в памяти, как она обновляется и стало ли от неё лучше: '
                   'Hit@1, Hit@5, MRR и цена ответа в токенах.')


def page_models():
    return page_md(MODELS_DOC, 'ИИ-модели', 'модели · задачи, формулировки, контекст', 'models.html',
                   'Какая модель под какую задачу, как формулировать и где границы. Цены — только в панелях провайдеров.')


LEDGER_CLOSED = r'(?:ЗАКРЫТ[ОА]?|ЗАКРЫТА?|СДЕЛАНО|ПРОВЕРЕНО|ВЫПОЛНЕНО)'


def ledger_stats(text):
    """Канонический разбор очереди долгов (зеркало scripts/lib/duty-ledger.mjs).

    Возвращает открытые пункты с учётом закрывающих ссылок в `[x]`-строках;
    порядок строк и номера — как в inbox/duty/ledger.md.
    """
    lines = re.split(r'\r?\n', text or '')
    closed = set()
    for line in lines:
        if not re.match(r'^\s*-\s*\[[xX]\]', line):
            continue
        for m in re.finditer(r'\((\d+(?:\s*/\s*\d+)+)\)\s*:\s*' + LEDGER_CLOSED, line):
            for n in m.group(1).split('/'):
                closed.add(int(n.strip()))
        for m in re.finditer(LEDGER_CLOSED + r'[^\n]{0,80}?\(строка\s+(\d+)\)', line):
            closed.add(int(m.group(1)))
        for m in re.finditer(r'\((\d+)\)\s*:\s*' + LEDGER_CLOSED, line):
            closed.add(int(m.group(1)))
    items = []
    total = sum(1 for line in lines if re.match(r'^\s*-\s*\[[ xX]\]', line))
    for idx, line in enumerate(lines, 1):
        m = re.match(r'^\s*-\s*\[\s\]\s+(?:P([0-3])\.\s*)?(?:(\d{4}-\d{2}-\d{2})\s*[:—-]?\s*)?(.*)$', line)
        if not m or idx in closed:
            continue
        items.append({
            'line': idx,
            'priority': ('P' + m.group(1)) if m.group(1) else '',
            'date': m.group(2) or '',
            'text': re.sub(r'\s+', ' ', m.group(3)).strip(),
        })
    return {'open': len(items), 'total': total, 'closedRefs': len(closed), 'items': items}


def _ledger_body():
    """Очередь долгов из ledger (канон); без ledger в сборке — честно «недоступен»."""
    try:
        with open(LEDGER, encoding='utf-8') as fh:
            text = fh.read()
    except Exception:
        text = ''
    if not text.strip():
        return ('<p class=hint>Леджер <code>inbox/duty/ledger.md</code> недоступен в этой сборке '
                '(в CI его нет; выкладка на хосте передаёт файл). Канонические счётчики не показаны, '
                'чтобы не подменять их устаревшим бэклогом.</p>')
    stats = ledger_stats(text)
    by_priority = {}
    for item in stats['items']:
        key = item['priority'] or '—'
        by_priority[key] = by_priority.get(key, 0) + 1
    counts = ', '.join('%s: %d' % (key, by_priority[key]) for key in sorted(by_priority))
    head = ('<p class=lead><b>Открытых долгов: %d</b> (всего строк: %d; закрыто ссылками: %d; %s). '
            'Источник — <code>inbox/duty/ledger.md</code>, канон.</p>'
            % (stats['open'], stats['total'], stats['closedRefs'], html.escape(counts or 'нет')))
    if not stats['items']:
        return head + '<p class=hint>Открытых долгов нет.</p>'
    rows = []
    for item in stats['items']:
        rows.append('<tr><td>%d</td><td>%s</td><td>%s</td><td>%s</td></tr>' % (
            item['line'], html.escape(item['priority'] or '—'),
            html.escape(item['date'] or '—'), html.escape(item['text'][:500])))
    table = ('<table class=tests><thead><tr><th scope="col">строка</th><th scope="col">P</th>'
             '<th scope="col">дата</th><th scope="col">долг</th></tr></thead><tbody>'
             + ''.join(rows) + '</tbody></table>')
    return head + meta('inbox/duty/ledger.md') + table


def page_debts():
    """«Долги»: очередь из ledger (канон), улучшения, задачи; бэклог — история."""
    text = re.sub(r'^#\s+.*\n', '', open(BACKLOG, encoding='utf-8').read(), count=1)
    if '<!-- state:memory -->' in text:
        text = text.replace('<!-- state:memory -->', memory_state_md())
    backlog_html, _ = md.render(text)
    body = ('<p class=lead>Что осталось сделать, что ждёт решения и что запускается само: '
            'очередь долгов — канон <code>inbox/duty/ledger.md</code> (счётчики и открытые пункты), '
            'бэклог <code>docs/backlog.md</code> — исторический снимок, '
            'реестр улучшений <code>docs/improvements.json</code> и задачи <code>docs/tasks/registry.json</code>.</p>'
            '<h2>Очередь долгов</h2>' + _ledger_body()
            + '<h2>Бэклог (история)</h2>' + meta('docs/backlog.md')
            + '<div class=guide>' + backlog_html + '</div>'
            + '<h2>Улучшения</h2>' + _improvements_body()
            + '<h2>Задачи</h2>' + tasks_page.body())
    return shell('Долги', 'очередь · улучшения · задачи', body, 'backlog.html')


def page_security():
    return page_md(SECURITY, 'Безопасность', 'доступы · 2FA · правила', 'security.html',
                   'Как устроен доступ к серверу: ключи, 2FA, Access List, что делать при утечке. '
                   'Источник — <code>docs/security.md</code>.')


def page_polygon():
    return page_md(POLYGON, 'Полигон', 'стенд бота · tgbridge-test', 'polygon.html',
                   'Второй экземпляр моста, изолированный от боевого: свой бот, группа и состояние. '
                   'Всё, что относится к стенду, носит слово «Полигон».')


def page_crypto():
    return page_md(CRYPTO_DOC, 'Крипто', 'BTC-проект · данные, дашборд, план', 'crypto.html',
                   'BTC-проект: что уже работает, что дальше и где документы. Источник — '
                   '<code>docs/portal/crypto.md</code>.')


def page_mcp():
    return page_md(MCP_DOC, 'Мост Stratum', 'MCP · данные проекта для Perplexity и агента', 'mcp.html',
                   'Как внешние ИИ-клиенты читают журнал сигналов и снимок рынка: адрес, два инструмента,'
                   ' быстрые коды, границы, проверка и все команды PowerShell ноутбука простыми словами.')


def page_tools():
    return page_md(TOOLS_DOC, 'Инструменты', 'что агент может позвать · цена · примеры', 'tools.html',
                   'Справочник инструментов: Perplexity через ноутбук, наши плагины и мосты —'
                   ' зачем каждый, сколько стоит и с чего начать.')
def page_rules():
    return page_md(RULES_DOC, 'Карта правил', 'что действует · где описано · чем проверено', 'rules.html',
                   'Правила реестра и AGENTS.md в одном месте: что действует, где описано и чем проверено;'
                   ' источники — docs/rules/registry.json и AGENTS.md, таблица обновляется scripts/rules-map.mjs.')



def page_perplexity():
    return page_md(PERPLEXITY_DOC, 'Perplexity', 'второй агент · кредиты тарифа · границы', 'perplexity.html',
                   'Второй агент внутри подписки: что уже работает с телефона, почему из агента нельзя,'
                   ' сценарии и правила безопасности.')


MANIFEST_DOC = os.path.join(REPO, "docs", "manifest.md")
MAIL_DOC = os.path.join(REPO, "docs", "mail-routes.md")
PLANE_DOC = os.path.join(ROOT, "plane.md")


def page_manifest():
    return page_md(MANIFEST_DOC, "Манифест", "зачем · человек нового типа · принципы", "manifest.html",
                   "Манифест Stratum One: зачем мы это строим, каким видим человека и какие "
                   "правила нельзя нарушать ради удобства. Источник — <code>docs/manifest.md</code>.")


def page_mail():
    return page_md(MAIL_DOC, 'Почта и темы', 'адреса · алиасы · теги в теме · маршруты', 'mail.html',
                   'Кто пишет, на какой адрес и с каким тегом в теме: алиасы ящика, языки темы '
                   '[ALERT]/[GH]/[CORE]/[PLANE], правила сортировки и маршруты «откуда → куда». '
                   'Источник — <code>docs/mail-routes.md</code>.')


def page_plane():
    return page_md(PLANE_DOC, 'Планер', 'пространства · люди · что включено', 'plane.html',
                   'Plane: три пространства, кто в них участник, что включено в проектах и как '
                   'устроены приглашения. Источник — <code>docs/portal/plane.md</code>.')



def page_journal():
    return page_md(JOURNAL_DOC, 'Журнал', 'offlinenet.tech · двуязычный, деплой', 'journal.html',
                   'Публичный бортжурнал проекта: страницы, сборка, деплой и правила. Источник — '
                   '<code>docs/portal/journal.md</code>.')


KUMA_STATES = {1: 'в норме', 0: 'лежит', 2: 'проверяется', 3: 'обслуживание'}


def kuma_snapshot():
    """Снимок публичной статус-страницы Kuma: (время снимка, строки, ошибка).

    Берём только опубликованное: имя, группа, состояние, последний отклик и
    uptime. Адреса, токены и владельцы в снимок не попадают. Если Kuma
    недоступна — честное «нет данных», а не зелёная картинка (так же делает
    журнал, journal/kuma.py).
    """
    def fetch(path):
        req = urllib.request.Request(KUMA_PUBLIC + path,
                                     headers={'User-Agent': 'stratum-portal/1.3'})
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read().decode('utf-8'))

    try:
        page = fetch(f'/api/status-page/{KUMA_SLUG}')
        beats = fetch(f'/api/status-page/heartbeat/{KUMA_SLUG}')
    except Exception as exc:
        return None, [], exc
    hb = beats.get('heartbeatList') or {}
    up = beats.get('uptimeList') or {}
    rows = []
    for group in page.get('publicGroupList') or []:
        for mon in group.get('monitorList') or []:
            mid = mon.get('id')
            if not isinstance(mid, int):
                continue
            beats_list = hb.get(str(mid)) or []
            last = beats_list[-1] if beats_list else {}
            u24 = up.get(f'{mid}_24')
            stamp = str(last.get('time') or '')[:19]
            try:  # Kuma отдаёт UTC — показываем МСК, как везде в панели
                stamp = (datetime.strptime(stamp, '%Y-%m-%d %H:%M:%S')
                         + timedelta(hours=3)).strftime('%Y-%m-%d %H:%M MSK')
            except ValueError:
                pass
            rows.append([
                str(mon.get('name') or f'monitor {mid}'),
                str(group.get('name') or ''),
                KUMA_STATES.get(last.get('status'), '—'),
                stamp,
                f'{u24 * 100:.2f}%' if isinstance(u24, (int, float)) else '—',
            ])
    rows.sort(key=lambda r: (r[2] == 'в норме', r[0]))
    try:
        at = datetime.now(ZoneInfo('Europe/Moscow')).strftime('%Y-%m-%d %H:%M MSK')
    except Exception:
        at = datetime.now().strftime('%Y-%m-%d %H:%M')
    return at, rows, None


def page_monitoring(tables):
    rows = ''.join(
        f'<tr><td>{html.escape(i[0].replace("`", ""))}</td>'
        f'<td class=d>{html.escape(i[1].replace("`", ""))}</td>'
        f'<td class=d>{html.escape("? ".join(i[2:]))}</td></tr>'
        for i in tables.get('monitoring', []) if len(i) > 2)
    at, monitors, error = kuma_snapshot()
    if monitors:
        state_rows = ''.join(
            f'<tr><td>{html.escape(r[0])}</td><td class=d>{html.escape(r[1])}</td>'
            f'<td>{html.escape(r[2])}</td><td class=d>{html.escape(r[3])}</td>'
            f'<td class=d>{html.escape(r[4])}</td></tr>'
            for r in monitors)
        kuma_html = (f'<p class=meta>публичная страница Kuma · снимок {html.escape(at)} · '
                     f'мониторов: {len(monitors)}</p>'
                     '<table><tr><th>монитор</th><th>группа</th><th>состояние</th>'
                     '<th>последний отклик</th><th>uptime 24 ч</th></tr>'
                     + state_rows + '</table>')
        not_ok = [r[0] for r in monitors if r[2] != 'в норме']
        if not_ok:
            kuma_html += '<p class=note>не в норме: ' + html.escape(', '.join(not_ok)) + '</p>'
    else:
        kuma_html = ('<p class=meta>снимок Kuma не получен — '
                     + html.escape(re.sub(r'[<>]', '', str(error))[:120])
                     + ' · <a href="https://status.offlinenet.io">открыть статус</a></p>')
    body = f"""<p class=lead>Кто следит за сервисами, что с ними сейчас и куда приходит тревога.
Список мониторов — снимок публичной страницы Kuma на момент сборки портала; живой
статус — по кнопке справа.</p>
<h2>Мониторы</h2>{kuma_html}
<h2>Что мониторим</h2><table><tr><th>сервис</th><th>адрес</th><th>что смотрит</th></tr>{rows}</table>
<h2>Куда приходит тревога</h2>
<table>
<tr><td>Telegram</td><td class=d>личка и тема «Алерты» группы; у бота — <code>/status</code>, <code>/alerts</code></td></tr>
<tr><td>Почта</td><td class=d>копия на ящик проекта через Яндекс 360</td></tr>
<tr><td>Кнопки</td><td class=d><a href="https://status.offlinenet.io/status/stratum">публичная страница Kuma</a> — группа «Сервисы»</td></tr>
</table>
<h2>Отдельно</h2>
<table>
<tr><td>Антивирус сайтов</td><td class=d>рег.ру, ежедневно; напоминание — таймер <code>stratum-antivirus-reminder.timer</code> + push-монитор Kuma id 20 (служебный, не публикуется); проверка — <code>scripts/antivirus-check-mark.sh</code></td></tr>
<tr><td>Ресурсы сервера</td><td class=d><a href="https://beszel.offlinenet.io">Beszel</a>: CPU, память, диск, сеть</td></tr>
<tr><td>Логи</td><td class=d><a href="https://logs.offlinenet.io">Dozzle</a> — stdout всех контейнеров</td></tr>
<tr><td>Как добавить монитор</td><td class=d><code>node scripts/kuma-monitor.mjs add …</code>; 2FA-код — через <code>scripts/ask-secret.sh</code>, <code>docs/kuma-monitor.md</code></td></tr>
</table>"""
    return shell('Мониторинг', 'Kuma, Beszel, алерты', body, 'monitoring.html')


def page_backup(tables):
    text = re.sub(r'^#\s+.*\n', '', open(BACKUP_CHECKS, encoding='utf-8').read(), count=1)
    body_html, _ = md.render(text)
    rows = ''.join(
        f'<tr><td><code>{html.escape(i[0].replace("`", ""))}</code></td>'
        f'<td class=d>{html.escape(" · ".join(i[1:]).replace("`", ""))}</td></tr>'
        for i in tables.get('timers', []) if len(i) > 1)
    body = ('<p class=lead>Бэкап, который ни разу не восстанавливали, — надежда. Ниже: что и куда '
            'копируется, когда и как проверяется. Восстановление — <a href="recovery.html">отдельная страница</a>.</p>'

            + meta('docs/backup-checks.md')
            + f'<h2>Расписание</h2><table><tr><th>таймер</th><th>когда · что делает</th></tr>{rows}</table>'
            + '<div class=guide><h2>Что и как проверяем</h2>' + body_html + '</div>')
    return shell('Бэкапы', 'restic · офсайт · проверки', body, 'backup.html')


def active_sessions():
    """Строки «Сейчас в работе» из docs/sessions/active.md (он генерируется из шапок)."""
    rows = []
    try:
        text = open(os.path.join(SESSIONS_DIR, 'active.md'), encoding='utf-8').read()
    except OSError:
        return rows
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith('|') or set(line) <= set('|-: '):
            continue
        cells = [c.strip() for c in line.strip('|').split('|')]
        if cells and cells[0] not in ('Тема',) and len(cells) > 4:
            rows.append(cells)
    return rows


def sessions_rows(rows):
    """Шестиколоночная таблица сессий — одна для /sessions.html и /claims.html."""
    if not rows:
        return ('<tr><td colspan=6 class=d>активных сессий нет — '
                'все строки сняты как «влито»</td></tr>')
    return ''.join(
        f'<tr><td>{html.escape(c[0])}</td><td class=d><code>{html.escape(c[1].strip("`"))}</code></td>'
        f'<td class=d>{html.escape(c[2].strip("`"))}</td><td class=d>{html.escape(c[3])}</td>'
        f'<td class=d>{html.escape(c[4])}</td><td class=d>{html.escape(c[5]) if len(c) > 5 else ""}</td></tr>'
        for c in rows)


TABLE_BLOCK = re.compile(r'<table\b[^>]*>.*?</table>', re.S)
CODE_TABLE = re.compile(r'<table\b[^>]*class=["\']?code')
OPEN_TABLE = re.compile(r'<table\b[^>]*>')
ROW = re.compile(r'<tr\b[^>]*>.*?</tr>', re.S)
TH = re.compile(r'<th\b[^>]*>')


def _scope(match):
    """Добавить scope="col" в th, если его ещё нет (атрибуты сохраняются)."""
    tag = match.group(0)
    if 'scope=' in tag:
        return tag
    return re.sub(r'^<th', '<th scope="col"', tag)


def semantic_tables(text):
    """Довести таблицы с шапкой до семантики: <thead> и scope="col".

    Зачем: страницы собираются шаблонами, и каждая таблица писалась как
    <table><tr><th>… — читалка и скринридер не отличают заголовки от данных
    (находка ui-review 2026-12-08, закрыта сплошным проходом 09.12). Правим
    готовый HTML в одном месте, а не сотни литералов в пяти сборщиках.
    Таблицы без <th> в первой строке и таблицы кода (class=code) не трогаем:
    заголовков в них нет, там работают другие правила (row scope — ниже).
    """
    def fix(match):
        table = match.group(0)
        # Фрагмент с вложенной таблицей не правим: закрывающий </table> был бы
        # не тем, и разметка поехала бы (сейчас таких таблиц в портале нет).
        if table.lower().count('<table') > 1:
            return table
        open_tag = OPEN_TABLE.match(table).group(0)
        first = ROW.search(table)
        if not first:
            return table
        has_thead = '<thead>' in table
        if has_thead:
            # Шапка уже есть — дозаполняем scope у th (иначе регрессия пройдёт CI).
            return open_tag + TH.sub(_scope, table[len(open_tag):])
        if '<th' not in first.group(0):
            return table
        header = TH.sub(_scope, first.group(0))
        body = table[first.end():]
        if body.endswith('</table>'):
            body = body[:-len('</table>')]
        return f'{open_tag}<thead>{header}</thead><tbody>{body}</tbody></table>'

    return TABLE_BLOCK.sub(fix, text)


def kv_scope_rows(text):
    """Таблицы «ключ–значение»: первая ячейка строки — заголовок строки.

    У таких таблиц нет шапки, зато каждый ряд — пара «что / что это»; для читалки
    первая ячейка и есть заголовок строки (scope="row"). Оформление не меняется:
    CSS даёт th[scope=row] те же шрифт и цвет, что td. Таблицы кода
    (class=code, номера строк) не трогаем — заголовков там нет.
    """
    def fix(match):
        table = match.group(0)
        if table.lower().count('<table') > 1:
            return table
        if '<thead>' in table or '<th' in table or CODE_TABLE.match(table):
            return table
        return re.sub(r'(<tr\b[^>]*>\s*)<td(\s[^>]*)?>', r'\1<th scope="row"\2>', table)

    return TABLE_BLOCK.sub(fix, text)


def apply_semantic_tables():
    """Проход по собранным страницам: семантика таблиц после всей сборки."""
    for name in sorted(os.listdir(OUT)):
        if not name.endswith('.html'):
            continue
        path = os.path.join(OUT, name)
        with open(path, encoding='utf-8') as fh:
            src = fh.read()
        fixed = kv_scope_rows(semantic_tables(src))
        if fixed != src:
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write(fixed)


def session_title(text, name):
    """Тема сессии: `topic:` из front matter, иначе первый `# …`, иначе имя файла."""
    body = text
    if body.startswith('---\n'):
        end = body.find('\n---', 4)
        if end >= 0:
            for line in body[4:end].split('\n'):
                match = re.match(r'\s*topic:\s*(.+)$', line)
                if match:
                    return match.group(1).strip().strip("'\"")
            body = body[end + 4:]
    for line in body.split('\n'):
        if line.startswith('# '):
            return line[2:].strip()
    return name


def _improvements_body():
    """Реестр улучшений docs/improvements.json: что ждёт решения и история."""
    try:
        data = json.loads(open(IMPROVEMENTS_JSON, encoding='utf-8').read())
    except Exception:
        data = {}
    items = data.get('items') if isinstance(data, dict) else None
    items = [item for item in (items or []) if isinstance(item, dict)]
    labels = {'new': 'ждёт решения', 'accepted': 'принято', 'done': 'сделано',
              'rejected': 'отклонено', 'later': 'позже'}

    def row(item):
        status = labels.get(item.get('status'), item.get('status') or '—')
        return (f'<tr><td class=d>{html.escape(str(item.get("date") or ""))}</td>'
                f'<td class=d><code>{html.escape(str(item.get("id") or ""))}</code></td>'
                f'<td class=d>{html.escape(str(item.get("area") or ""))}</td>'
                f'<td>{html.escape(str(item.get("title") or ""))}</td>'
                f'<td class=d>{html.escape(status)}</td>'
                f'<td class=d>{html.escape(str(item.get("note") or ""))}</td></tr>')

    ordered = sorted(items, key=lambda item: (str(item.get('at') or item.get('date') or ''),
                                              str(item.get('id') or '')), reverse=True)
    pending = [item for item in ordered if item.get('status') == 'new']
    history = [item for item in ordered if item.get('status') != 'new']
    header = ('<tr><th>дата</th><th>ID</th><th>область</th><th>что</th><th>статус</th>'
              '<th>где видно</th></tr>')
    pending_html = ('<table>' + header + ''.join(row(item) for item in pending) + '</table>'
                    if pending else '<p class=meta>нет предложений, ждущих решения</p>')
    history_html = ('<table>' + header + ''.join(row(item) for item in history) + '</table>'
                    if history else '<p class=meta>история пуста</p>')
    counts = {key: sum(1 for item in items if item.get('status') == key) for key in labels}
    body = (f'<p class=lead>Реестр улучшений: идеи и уже сделанное — от последних к старым. '
            f'Всего {len(items)}: новых {counts["new"]}, принято {counts["accepted"]}, '
            f'сделано {counts["done"]}, позже {counts["later"]}, отклонено {counts["rejected"]}.</p>'
            + meta('docs/improvements.json')
            + '<h2>Ждут вашего решения</h2>' + pending_html
            + '<h2>Реестр</h2>' + history_html)
    return body


def page_github():
    """GitHub-контур: правила из реестра, сценарии и действия владельца."""
    try:
        data = json.loads(open(RULES_REGISTRY, encoding='utf-8').read())
    except Exception:
        data = {}
    rule_rows = []
    for item in (data.get('rules') if isinstance(data, dict) else None) or []:
        check = item.get('check') or '—'
        label = 'вручную' if item.get('kind') == 'manual' else check
        rule_rows.append(f'| {item.get("id")} | {item.get("rule")} | `{label}` |')
    table = '\n'.join(['| ID | Правило | Проверка |', '|---|---|---|'] + rule_rows) \
        if rule_rows else 'реестр не прочитан'
    text = open(GITHUB_PORTAL, encoding='utf-8').read().replace('<!-- rules:table -->', table)
    body_html, _ = md.render(text)
    body = ('<p class=lead>GitHub-контур целиком: что происходит само, правила и их проверка, '
            'сценарии и что в каждом из них делаете вы.</p>'
            + meta('docs/github/portal.md')
            + '<div class=guide>' + body_html + '</div>')
    return shell('GitHub: правила и цикл', 'правила · сценарии · действия владельца',
                 body, 'github.html')


def _claims_snapshot():
    """Блоки «версии» и «T-ID» из снимка docs/portal/claims.json."""
    try:
        data = json.loads(open(CLAIMS_JSON, encoding='utf-8').read())
    except Exception:
        data = {}
    if not isinstance(data, dict):
        data = {}
    version_rows = ''
    for item in (data.get('versions') or []):
        near = ' · '.join(
            f'{html.escape(str(x.get("version") or ""))} — {_owner(x.get("owner"))}'
            for x in (item.get('near') or [])) or 'никто'
        version_rows += (
            f'<tr><td><code>{html.escape(str(item.get("project") or ""))}</code></td>'
            f'<td class=d>{html.escape(str(item.get("base") or "—"))}</td>'
            f'<td class=d>{near}</td>'
            f'<td class=d><b>{html.escape(str(item.get("next") or "—"))}</b></td></tr>')
    if version_rows:
        versions_html = ('<table><tr><th>проект</th><th>в main</th><th>заняли другие</th>'
                         '<th>свободна</th></tr>' + version_rows + '</table>')
    else:
        versions_html = ('<p class=meta>снимок чисел не найден — проверьте '
                         '<code>docs/portal/claims.json</code></p>')
    ids = data.get('testIds') or {}
    ids_near = ' · '.join(
        f'T-{html.escape(str(x.get("max") or ""))} — {_owner(x.get("owner"))}'
        for x in (ids.get('near') or [])) or 'никто'
    if ids.get('range'):
        ids_html = ('<table><tr><th>занято до</th><th>свободно</th><th>рядом</th></tr>'
                    f'<tr><td class=d>T-{html.escape(str(ids.get("max") or "—"))}</td>'
                    f'<td class=d><b>{html.escape(str(ids.get("range")))}</b></td>'
                    f'<td class=d>{ids_near}</td></tr></table>')
    else:
        ids_html = ('<p class=meta>снимок T-ID не найден — проверьте '
                    '<code>docs/portal/claims.json</code></p>')
    stamp = str(data.get('generatedAt') or '')
    stamp = (stamp.replace('T', ' ')[:16] + ' UTC') if stamp else 'снимок не найден'
    base = html.escape(str(data.get('base') or '—'))
    return (f'<p class=meta>{stamp} · база <code>{base}</code> · источник: '
            '<code>docs/portal/claims.json</code></p>'
            f'<h3>Версии</h3>{versions_html}<h3>T-ID</h3>{ids_html}')


CLAIMS_DIR = os.path.join(REPO, '.cache', 'session-claims')
NOTES_DIR = os.path.join(REPO, '.cache', 'session-notes')


def live_claims(now=None):
    """Живые заявки сессий: кто что трогает (scripts/session-claim.mjs).

    Читает общий том .cache — его копирует в дерево сборки deploy-tgbridge.sh;
    в CI каталога нет, и раздел честно says «карта пуста».
    """
    now = now or time.time()
    rows = []
    try:
        names = [n for n in os.listdir(CLAIMS_DIR) if n.endswith('.json')]
    except OSError:
        return rows
    for name in names:
        try:
            claim = json.load(open(os.path.join(CLAIMS_DIR, name), encoding='utf-8'))
            age = now - float(claim.get('ts', 0)) / 1000
            if age > float(claim.get('ttl', 90)) * 60:
                continue
            rows.append((claim.get('topic') or 'без темы', claim.get('paths') or [],
                         int(age // 60), name[:-5]))
        except Exception:
            continue
    return sorted(rows, key=lambda r: r[2])


def live_notes(now=None, limit=20):
    """Живые заметки между сессиями: текст уже проверен при записи; здесь только экран."""
    now = now or time.time()
    rows = []
    try:
        names = [n for n in os.listdir(NOTES_DIR) if n.endswith('.json')]
    except OSError:
        return rows
    for name in names:
        try:
            with open(os.path.join(NOTES_DIR, name), encoding='utf-8') as handle:
                row = json.load(handle)
            if not row.get('id') or not row.get('to') or not row.get('text'):
                continue
            exp = str(row.get('expires') or '')
            if exp:
                try:
                    if datetime.fromisoformat(exp.replace('Z', '+00:00')).timestamp() <= now:
                        continue
                except ValueError:
                    pass
            rows.append(row)
        except Exception:
            continue
    rows.sort(key=lambda row: str(row.get('ts') or ''), reverse=True)
    return rows[:limit]


def _note_text(row):
    text = str(row.get('text') or '')
    return text[:120] + ('…' if len(text) > 120 else '')


def notes_block():
    rows = live_notes()
    if not rows:
        return ('<p class=hint>Заметок нет: карта заявок есть, диалог ещё не начался. '
                'Механизм — <code>scripts/session-note.mjs</code>.</p>')
    body = ''.join(
        f'<tr><td class=d>{html.escape(str(row.get("ts") or "")[:16].replace("T", " "))}</td>'
        f'<td class=d>{html.escape(str(row.get("from") or "—"))}</td>'
        f'<td class=d>{html.escape("всем" if row.get("to") == "all" else str(row.get("to") or "—"))}</td>'
        f'<td class=d>{html.escape(str(row.get("topic") or "—"))}</td>'
        f'<td>{html.escape(_note_text(row))}</td>'
        f'<td class=d>{"✓" if row.get("read") else "•"}</td></tr>'
        for row in rows)
    return ('<table><tr><th>когда (UTC)</th><th>от</th><th>кому</th><th>тема</th>'
            '<th>заметка</th><th></th></tr>' + body + '</table>')


def claims_block():
    rows = live_claims()
    if not rows:
        return ('<p class=hint>Карта заявок пуста: никто ничего не заявил '
                '(или заявки истекли). Механизм — <code>scripts/session-claim.mjs</code>, '
                'описание — <code>docs/session-coordination.md</code>.</p>')
    body = ''.join(
        f'<tr><td>{html.escape(topic)}</td><td class=d><code>{html.escape(", ".join(paths))}</code></td>'
        f'<td class=d>{age} мин</td><td class=d>{html.escape(cid)}</td></tr>'
        for topic, paths, age, cid in rows)
    return ('<table><tr><th>тема</th><th>пути</th><th>держится</th><th>сессия</th></tr>'
            + body + '</table>')


def page_coordination():
    """Страница «сессии без помех»: текст из coordination.md, схема — coordination.svg."""
    with open(os.path.join(ROOT, 'coordination.md'), encoding='utf-8') as handle:
        body, _toc = md.render(handle.read())
    with open(os.path.join(ROOT, 'coordination.svg'), encoding='utf-8') as handle:
        figure = handle.read()
    body = body.replace('{{coordination-svg}}', figure)
    body = body.replace('<p>{{session-notes}}</p>', notes_block())
    body = body.replace('{{session-notes}}', notes_block())
    return shell('Сессии без помех', 'карта заявок · гейты · память', body, 'coordination.html')


def page_sessions():
    active_rows = sessions_rows(active_sessions())
    files = []
    try:
        for name in sorted(os.listdir(SESSIONS_DIR), reverse=True):
            if not name.endswith('.md') or name == 'active.md':
                continue
            path = os.path.join(SESSIONS_DIR, name)
            try:
                text = open(path, encoding='utf-8').read()
            except OSError:
                text = ''
            title = session_title(text, name)
            files.append((name, title))
    except OSError:
        pass
    file_rows = ''.join(
        f'<tr><td class=d>{html.escape(name[:10])}</td><td>{html.escape(title)}</td>'
        f'<td class=d><a href="https://github.com/vdovets/Stratum/blob/main/docs/sessions/{name}">docs/sessions/{name}</a></td></tr>'
        for name, title in files)
    body = f"""<p class=lead>Одна тема — одна сессия, не больше двух сразу, каждая в своём дереве
<code>.worktrees/&lt;тема&gt;</code> и на своей ветке. Правила целиком — <code>docs/parallel-sessions.md</code>,
метка «(архив)» и выгрузка — <code>docs/session-archive.md</code>. Живая консоль — в DSH
(Plugins → Manage session), здесь — журнал и правила.</p>
<h2>Сейчас в работе</h2>
<table><tr><th>тема</th><th>ветка</th><th>дерево</th><th>PR</th><th>статус</th><th>обновлено</th></tr>{active_rows}</table>
<h2>Кто что трогает сейчас</h2>
<p class=meta>Заявки <code>scripts/session-claim.mjs</code>: путь и тема на 90 минут. Путь в чужой
заявке — повод договориться, а не запрет; <code>preflight.sh</code> печатает ту же карту,
а <code>gh-pr.mjs</code> предупреждает, если дифф задевает чужое.</p>
{claims_block()}
<h2>Версии и T-ID</h2>
<p class=meta>Снимок — <code>node scripts/portal-claims.mjs</code>; правки страницы руками не нужны.
Правила чисел — <code>docs/branch-guard.md</code>.</p>
{_claims_snapshot()}
<h2>Короткие правила</h2>
<table>
<tr><td>Дерево</td><td class=d><code>/workspace</code> — только <code>main</code> без грязи; работа — <code>.worktrees/&lt;тема&gt;</code></td></tr>
<tr><td>Ветка</td><td class=d><code>feat|fix|chore|docs/&lt;тема&gt;-&lt;номер&gt;</code>, одна на сессию</td></tr>
<tr><td>PR</td><td class=d><code>docs/chore/journal</code> — авто-мерж; <code>feat/fix</code>, <code>infra/</code>, <code>.github/</code> — владелец</td></tr>
<tr><td>Переход</td><td class=d>«(архив)» — новая сессия с handoff-промтом, текущая в архиве; контекст — в репозитории</td></tr>
</table>
<h2>Журнал сессий</h2>
<table><tr><th>дата</th><th>тема</th><th>файл</th></tr>{file_rows}</table>"""
    return shell('Сессии', 'параллельная работа · активные · журнал', body, 'sessions.html')


def _owner(value):
    return html.escape(str(value or '').replace('`', ''))


def page_claims():
    """Старый адрес: содержимое переехало в «Сессии»; оставляем переход."""
    body = ('<p class=lead>Страница переехала: активные сессии, версии и T-ID теперь '
            'на одной странице.</p><p><a href="sessions.html">Открыть «Сессии»</a></p>'
            '<meta http-equiv="refresh" content="0; url=sessions.html">')
    return shell('Сессии и претензии', 'страница переехала в «Сессии»', body, 'sessions.html')


# Старые адреса сведённых страниц: файл-переход, в меню и карту не входит.
# Значение — (новый адрес, заголовок, подзаголовок).
RETIRED = {
    'deploy.html': ('releases.html', 'Выкладки', 'страница переехала в «Релизы и выкладки»'),
    'infra.html': ('resources.html', 'Инфраструктура', 'страница переехала к ресурсам'),
    'improvements.html': ('backlog.html', 'Улучшения', 'страница переехала в «Долги»'),
    'tasks.html': ('backlog.html', 'Задачи', 'страница переехала в «Долги»'),
}


def page_retired(target, title, subtitle):
    """Переход со старого адреса: meta refresh плюс ссылка, без меню-дубля."""
    body = (f'<p class=lead>Страница переехала: {html.escape(title)} теперь на другой '
            f'странице.</p><p><a href="{target}">Открыть страницу</a></p>'
            f'<meta http-equiv="refresh" content="0; url={target}">')
    return shell(title, subtitle, body, target)


def page_documents():
    """Индекс всех документов: заголовок, первая строка, дата, ссылка на GitHub."""
    groups = [
        ('docs/', os.path.join(REPO, 'docs')),
        ('ADR', os.path.join(REPO, 'docs', 'decisions')),
        ('история уборки', os.path.join(REPO, 'docs', 'history')),
        ('отчёты', os.path.join(REPO, 'docs', 'reports')),
        ('сессии', os.path.join(REPO, 'docs', 'sessions')),
        ('сверка', os.path.join(REPO, 'docs', 'recon')),
        ('аудит', os.path.join(REPO, 'docs', 'audit')),
        ('крипто-проект', os.path.join(REPO, 'projects', 'crypto', 'docs')),
    ]
    sections = []
    total = 0
    for title, folder in groups:
        rows = []
        try:
            names = sorted(f for f in os.listdir(folder) if f.endswith('.md'))
        except OSError:
            continue
        for name in names:
            path = os.path.join(folder, name)
            try:
                text = open(path, encoding='utf-8').read()
            except OSError:
                continue
            rel = os.path.relpath(path, REPO)
            lines = text.splitlines()
            # Файлы с шапкой `---` (front matter): и заголовок, и «первую строку»
            # берём из тела, иначе в индексе видно «topic: …».
            body = lines
            if lines and lines[0].strip() == '---':
                for idx, line in enumerate(lines[1:], start=1):
                    if line.strip() == '---':
                        body = lines[idx + 1:]
                        break
            head = next((re.sub(r'^#\s+', '', l).strip() for l in body if l.startswith('# ')), name)
            summary = ''
            for line in body[1:]:
                line = line.strip()
                if not line or line.startswith(('#', '>', '|', '-', '*', '```', '!')):
                    continue
                if re.match(r'^(Обновлено|Дата|Статус|Фиксировано|Записано):', line):
                    continue
                summary = re.sub(r'[`*_\[\]]', '', line)
                summary = re.sub(r'\(([^)]+)\)', r'\1', summary)
                break
            date = ''
            m = re.search(r'(?:Обновлено|Дата|Зафиксировано)[:\s]+(\d{4}-\d{2}-\d{2})', text[:2000])
            if m:
                date = m.group(1)
            rows.append(f'<tr><td><a href="https://github.com/vdovets/Stratum/blob/main/{html.escape(rel)}">'
                        f'{html.escape(head[:90])}</a></td>'
                        f'<td class=d>{html.escape(summary[:170])}</td>'
                        f'<td class=d>{date}</td></tr>')
            total += 1
        if rows:
            sections.append(f'<h2>{html.escape(title)} · {len(rows)}</h2>'
                            f'<table><tr><th>документ</th><th>о чём</th><th>дата</th></tr>'
                            + ''.join(rows) + '</table>')
    body = f"""<p class=lead>Все документы проекта одним списком: заголовок, первая строка,
дата из шапки и ссылка на GitHub. {total} файлов. Источник истины — репозиторий;
эта страница только навигатор.</p>{''.join(sections)}"""
    return shell('Документы', 'индекс документов и ссылки', body, 'documents.html')

def page_payments():
    data = json.load(open(PAYMENTS, encoding='utf-8'))
    rows = []
    for s in data['services']:
        amount = '—' if s.get('amount') is None else f"{s['amount']} {s['currency']}"
        charge = s.get('next_charge') or '—'
        auto = 'да' if s.get('auto') else 'нет'
        rows.append(f'<tr><td><a href="{html.escape(s["url"])}">{html.escape(s["name"])}</a>'
                    f'<span class=k>{html.escape(s["ex"])}</span></td>'
                    f'<td class=d>{html.escape(s["what"])}'
                    + (f'<span class=k>оплата: {html.escape(s["method"])}</span>' if s.get('method') else '')
                    + '</td>'
                    f'<td class=d>{html.escape(s["period"])}</td>'
                    f'<td class=d>{amount}</td><td class=d>{charge}</td>'
                    f'<td class=d>{auto}</td><td class=d>{html.escape(s["risk"])}</td></tr>')
    topic = data.get('topic', {})
    topic_state = (f'тема «{topic["name"]}», id {topic["id"]}' if topic.get('id')
                   else f'тема «{topic.get("name", "Оплаты Сервисов")}» ещё не создана')
    days = ', '.join(str(d) for d in topic.get('notify_days', []))
    body = f"""<p class=lead>Kuma отвечает «сервис лежит», но не «завтра списание».
Это единственный сбой, который нельзя починить после факта: домен и VPS стоят денег
и времени. Ниже — восемь обязательств по семи сервисам.</p>
{meta('docs/payments.json')}
<div class=note><b>Напоминания:</b> {html.escape(topic_state)} · за {days} дней ·
в день списания без отметки «оплачено» — алерт в «Алерты».</div>
<table><tr><th>сервис</th><th>что</th><th>период</th><th>сумма</th><th>списание</th><th>авто</th><th>если не заплатить</th></tr>
{''.join(rows)}</table>
<p class=meta>Даты и суммы ждут владельца: он присылает ссылки на тарифы, агент
заполняет <code>payments.json</code>. Порядок и правила — <code>docs/payments.md</code>.</p>"""
    return shell('Оплаты', 'продления · напоминания · риски', body, 'payments.html')


def page_recipes():
    data = json.load(open(RECIPES, encoding='utf-8'))
    parts = []
    for r in data['recipes']:
        steps = []
        for s in r['steps']:
            cmd = f' — <code>{html.escape(s["command"])}</code>' if s.get('command') else ''
            steps.append(f'<li>{html.escape(s["text"])}{cmd}</li>')
        alt = (f'<p class=d><b>Если иначе:</b> {html.escape(r["alternative"])}</p>'
               if r.get('alternative') else '')
        parts.append(
            f'<div class=rc><h3>{r["id"]} · {html.escape(r["title"])}</h3>'
            f'<p class=meta>проверено {r["checked"]} · {html.escape(", ".join(r["objects"]))}</p>'
            f'<ol>{"".join(steps)}</ol>'
            f'<p class=d><b>Проверка:</b> {html.escape(r["verify"])}</p>{alt}</div>')
    body = f"""<p class=lead>Короткие ответы на частые вопросы: шаги, точные команды и чем
проверить. Каждый рецепт имеет номер и проверяется кросс-тестом — команды в нём
существуют в боте, а объекты есть в реестре. Это заготовка для <code>/ask</code>:
модель выбирает рецепт, а не сочиняет команды.</p>
{meta('docs/recipes.json')}
{''.join(parts)}"""
    return shell('Рецепты', 'частые задачи · шаги и команды', body, 'recipes.html')


def registry_count():
    try:
        text = open(os.path.join(REPO, 'docs', 'recon', 'registry.md'), encoding='utf-8').read()
        return len(set(re.findall(r'^\|\s*([A-Z]{2}-\d{2})\s*\|', text, re.M)))
    except OSError:
        return 0


def page_sitemap():
    rows = []
    for href, title, group, source, checked in PAGES:
        rows.append(f'<tr><td><a href="{href}">{html.escape(title)}</a></td>'
                    f'<td class=d>{html.escape(group)}</td>'
                    f'<td class=d><code>{html.escape(source)}</code></td>'
                    f'<td class=d>{dot(checked)} {checked}</td></tr>')
    try:
        recipes = len(json.load(open(RECIPES, encoding='utf-8')).get('recipes', []))
    except (OSError, ValueError):
        recipes = 0
    body = f"""<p class=lead>Все страницы портала, их источники и свежесть. Зелёный —
сверено за последние две недели, жёлтый — месяц, красный — пора перепроверить.
Список страниц — реестр <code>docs/portal/registry.json</code>: меню, эта карта и проверки
читают его же, поэтому список не может разойтись с тем, что реально собрано.</p>
<div class=note><b>v{BUILD['version']}</b> · коммит {BUILD['commit']} · собрано {BUILD['at']}
 · {len(PAGES)} страниц · {registry_count()} объектов реестра · {recipes} рецептов</div>
<table><tr><th>страница</th><th>группа</th><th>источник</th><th>сверено</th></tr>
{''.join(rows)}</table>
<p class=meta>Версия растёт при изменении состава страниц или данных: minor — новая
страница или блок, patch — правка. История — <code>docs/portal/CHANGELOG.md</code>.</p>"""
    return shell('Карта портала', 'страницы · источники · свежесть', body, 'sitemap.html')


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
    install_icons(OUT)
    cmds = bot_commands()
    open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(page_index(cmds))
    open(os.path.join(OUT, 'style.css'), 'w', encoding='utf-8').write(CSS)
    open(os.path.join(OUT, 'bot.html'), 'w', encoding='utf-8').write(page_bot(cmds))
    # Страница тегов — единственная с JS: данные из /tags/export обновляются
    # раз в минуту (право на исключение — docs/portal/README.md, test_portal.py).
    try:
        open(os.path.join(OUT, 'tags.html'), 'w', encoding='utf-8').write(tags_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('tags.html: сборка не удалась —', exc)
    open(os.path.join(OUT, 'guide.html'), 'w', encoding='utf-8').write(page_guide())
    try:
        open(os.path.join(OUT, 'dispatcher.html'), 'w', encoding='utf-8').write(dispatcher_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('dispatcher.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'admin.html'), 'w', encoding='utf-8').write(admin_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('admin.html: сборка не удалась —', exc)
    open(os.path.join(OUT, 'mechanics.html'), 'w', encoding='utf-8').write(page_mechanics())
    for src_name, dst_name in (
            ('docs/architecture/zodchy.md', 'zodchy-protocol.md'),
            ('docs/architecture/new-project-prompt.md', 'zodchy-start.md'),
            ('docs/architecture/idea-card.md', 'zodchy-card.md'),
            ('docs/architecture/map-template.yaml', 'zodchy-map-template.yaml'),
            ('docs/architecture/map.yaml', 'zodchy-map.yaml')):
        shutil.copyfile(os.path.join(REPO, src_name), os.path.join(OUT, dst_name))
    open(os.path.join(OUT, 'mobile.html'), 'w', encoding='utf-8').write(page_mobile())
    open(os.path.join(OUT, 'second-opinion.html'), 'w', encoding='utf-8').write(page_second_opinion())
    try:
        open(os.path.join(OUT, 'control.html'), 'w', encoding='utf-8').write(control_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('control.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'vscode.html'), 'w', encoding='utf-8').write(vscode_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('vscode.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'code-review.html'), 'w', encoding='utf-8').write(code_review_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('code-review.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'inventory.html'), 'w', encoding='utf-8').write(inventory_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('inventory.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'inventory-engine.html'), 'w', encoding='utf-8').write(inventory_page.engine_page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('inventory-engine.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'scripts.html'), 'w', encoding='utf-8').write(scripts_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('scripts.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'registry.html'), 'w', encoding='utf-8').write(registry_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('registry.html: сборка не удалась —', exc)
    for old, (target, title, subtitle) in RETIRED.items():
        try:
            open(os.path.join(OUT, old), 'w', encoding='utf-8').write(
                page_retired(target, title, subtitle))
        except Exception as exc:  # переход не должен ронять остальной портал
            print(f'{old}: переход не удался —', exc)
    try:
        open(os.path.join(OUT, 'releases.html'), 'w', encoding='utf-8').write(releases_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('releases.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'spiral.html'), 'w', encoding='utf-8').write(spiral_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('spiral.html: сборка не удалась —', exc)
    for name, builder in [
        ('program-about.html', program_page.page_about),
        ('program.html', program_page.page),
        ('program-map.html', program_page.page_map),
        ('program-log.html', program_page.page_log),
        ('program-school.html', program_page.page_school),
    ]:
        try:
            open(os.path.join(OUT, name), 'w', encoding='utf-8').write(builder(shell))
        except Exception as exc:  # одна страница не должна ронять остальной портал
            print(name + ': сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'commands.html'), 'w', encoding='utf-8').write(commands_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('commands.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'knowledge.html'), 'w', encoding='utf-8').write(knowledge_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('knowledge.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'agent.html'), 'w', encoding='utf-8').write(agent_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('agent.html: сборка не удалась —', exc)
    try:
        open(os.path.join(OUT, 'plugins.html'), 'w', encoding='utf-8').write(plugins_page.page(shell))
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('plugins.html: сборка не удалась —', exc)
    try:
        for name, html_text in catalog_page.pages(shell):
            open(os.path.join(OUT, name), 'w', encoding='utf-8').write(html_text)
    except Exception as exc:  # одна страница не должна ронять остальной портал
        print('catalog: сборка не удалась —', exc)
    try:
        for name, html_text in analytics_page.pages(shell):
            open(os.path.join(OUT, name), 'w', encoding='utf-8').write(html_text)
    except Exception as exc:  # страницы аналитики не должны ронять сборку
        print('analytics: сборка не удалась —', exc)
    map_html = map_page.page(cmds, shell)
    open(os.path.join(OUT, 'map.html'), 'w', encoding='utf-8').write(map_html)
    server_html = checks_page.server_page(shell)
    open(os.path.join(OUT, 'server-tests.html'), 'w', encoding='utf-8').write(server_html)
    security_html = checks_page.security_page(shell)
    open(os.path.join(OUT, 'security-tests.html'), 'w', encoding='utf-8').write(security_html)
    tables = inventory_tables()
    open(os.path.join(OUT, 'resources.html'), 'w', encoding='utf-8').write(
        page_resources(tables))
    open(os.path.join(OUT, 'monitoring.html'), 'w', encoding='utf-8').write(page_monitoring(tables))
    open(os.path.join(OUT, 'backup.html'), 'w', encoding='utf-8').write(page_backup(tables))
    open(os.path.join(OUT, 'dns.html'), 'w', encoding='utf-8').write(page_dns())
    open(os.path.join(OUT, 'recovery.html'), 'w', encoding='utf-8').write(page_recovery())
    open(os.path.join(OUT, 'repositories.html'), 'w', encoding='utf-8').write(page_repositories())
    open(os.path.join(OUT, 'payments.html'), 'w', encoding='utf-8').write(page_payments())
    open(os.path.join(OUT, 'recipes.html'), 'w', encoding='utf-8').write(page_recipes())
    open(os.path.join(OUT, 'backlog.html'), 'w', encoding='utf-8').write(page_debts())
    open(os.path.join(OUT, 'sessions.html'), 'w', encoding='utf-8').write(page_sessions())
    open(os.path.join(OUT, 'coordination.html'), 'w', encoding='utf-8').write(page_coordination())
    open(os.path.join(OUT, 'claims.html'), 'w', encoding='utf-8').write(page_claims())
    open(os.path.join(OUT, 'github.html'), 'w', encoding='utf-8').write(page_github())
    open(os.path.join(OUT, 'portal-loop.html'), 'w', encoding='utf-8').write(
        loop_page.page(shell, meta, REPO, IMPROVEMENTS_JSON, VERSION, len(PAGES)))
    open(os.path.join(OUT, 'documents.html'), 'w', encoding='utf-8').write(page_documents())
    open(os.path.join(OUT, 'security.html'), 'w', encoding='utf-8').write(page_security())
    open(os.path.join(OUT, 'polygon.html'), 'w', encoding='utf-8').write(page_polygon())
    open(os.path.join(OUT, 'crypto.html'), 'w', encoding='utf-8').write(page_crypto())
    open(os.path.join(OUT, 'mcp.html'), 'w', encoding='utf-8').write(page_mcp())
    open(os.path.join(OUT, 'perplexity.html'), 'w', encoding='utf-8').write(page_perplexity())
    open(os.path.join(OUT, 'tools.html'), 'w', encoding='utf-8').write(page_tools())
    open(os.path.join(OUT, 'rules.html'), 'w', encoding='utf-8').write(page_rules())
    open(os.path.join(OUT, 'journal.html'), 'w', encoding='utf-8').write(page_journal())
    open(os.path.join(OUT, 'manifest.html'), 'w', encoding='utf-8').write(page_manifest())
    open(os.path.join(OUT, 'mail.html'), 'w', encoding='utf-8').write(page_mail())
    open(os.path.join(OUT, 'plane.html'), 'w', encoding='utf-8').write(page_plane())
    open(os.path.join(OUT, 'one.html'), 'w', encoding='utf-8').write(
        one_page.page_map(shell, meta))
    open(os.path.join(OUT, 'one-engine.html'), 'w', encoding='utf-8').write(
        one_page.page_engine(shell, meta))
    open(os.path.join(OUT, 'one-road.html'), 'w', encoding='utf-8').write(
        one_page.page_road(shell, meta))
    open(os.path.join(OUT, 'dsh.html'), 'w', encoding='utf-8').write(page_dsh())
    open(os.path.join(OUT, 'models.html'), 'w', encoding='utf-8').write(page_models())
    open(os.path.join(OUT, 'memory.html'), 'w', encoding='utf-8').write(page_memory())
    open(os.path.join(OUT, 'engine.html'), 'w', encoding='utf-8').write(engine_page.page(shell))
    open(os.path.join(OUT, 'sitemap.html'), 'w', encoding='utf-8').write(page_sitemap())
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
    missing = [p[0] for p in PAGES if not os.path.exists(os.path.join(OUT, p[0]))]
    if missing:
        raise SystemExit('нет страниц из PAGES: ' + ', '.join(missing))
    # Обратная проверка: собранная страница без строки в PAGES не попадёт ни в меню,
    # ни в карту портала. Это дефект сборки, а не косметика.
    # claims.html — переход для старых ссылок: собирается, но в меню и карту не входит.
    generated = set(catalog_page.page_names()) | set(analytics_page.page_names()) | {'claims.html'} | set(RETIRED)
    stray = sorted(set(f for f in os.listdir(OUT) if f.endswith('.html'))
                   - {p[0] for p in PAGES} - {VERSIONS_PAGE} - generated)
    if stray:
        raise SystemExit('страницы собраны, но их нет в PAGES: ' + ', '.join(stray))
    apply_semantic_tables()
    # Хеш ставится последним: после него страницу уже никто не правит, иначе он врёт.
    hashes = finalize_pages(OUT)
    versions = page_versions(hashes)
    open(os.path.join(OUT, VERSIONS_PAGE), 'w', encoding='utf-8').write(versions)
    finalize_page(os.path.join(OUT, VERSIONS_PAGE))
    print(f'portal built: {sum(len(v) for v in cmds.values())} commands, '
          f'{len(tables.get("domains", []))} domains, {len(tables.get("stacks", []))} stacks, '
          f'{len(PAGES)} pages, v{BUILD["version"]} {BUILD["commit"]}, '
          f'code {len(code_html) // 1024} КБ, '
          f'map {len(map_html) // 1024} КБ, server {len(server_html) // 1024} КБ, '
          f'security {len(security_html) // 1024} КБ')


if __name__ == '__main__':
    main()
