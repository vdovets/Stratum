#!/usr/bin/env python3
"""Проверка сборки портала: меню, карта, ссылки, без JS, разметка рендера.

Зачем: 06.12.2026 выяснилось, что меню и карта портала собирались из двух разных
списков — три страницы были в меню, но выпали из карты (21 строка при 24 живых).
Теперь список один (реестр `docs/portal/registry.json`), а этот тест ловит недопустимые состояния сборки:
страница без строки, строка без страницы, ссылка в никуда, появление JS.
С 08.12 проверяет и разметку: `<thead>`/`scope` у таблиц, один атрибут `class` у блоков
кода. С 09.12 — семантику таблиц на всех собранных страницах (таблицы «ключ–значение»
с `scope="row"`), склейку продолжения строки списка и её ограничители, отсутствие
«topic: …» в индексе документов.

Запуск: python3 docs/portal/test_portal.py [каталог сборки]
Без аргумента проверяется docs/portal/html (то, что лежит рядом с build.py).
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build  # noqa: E402  (PAGES и nav_tree должны быть в одном месте)
import md  # noqa: E402  (рендер markdown: заголовки таблиц и блоки кода)

# Исключения из правила «в портале нет JS»: теги, инвентаризация и скрипты.
# Данные тегов живые (`/tags/export`, обновление раз в минуту), у инвентаризации —
# кнопка запуска и регламент (`/inventory/*`), у скриптов — выключатели
# (`/scripts/state`, `/scripts/toggle`); страницы собираются статически —
# без запроса в браузере это не показать. Правило и причина — docs/portal/README.md.
JS_PAGES = {'tags.html', 'inventory.html', 'scripts.html', 'dispatcher.html', 'admin.html'}
# Что обязано быть в этой странице: источник данных, порог обновления, тема.
TAGS_CHECKS = ('/tags/export', 'setInterval(load, REFRESH_MS)', 'prefers-color-scheme',
               'id="tw-theme"', 'tags-dark')


def fail(message):
    print('ОШИБКА:', message)
    return 1


def check_render(errors):
    """Рендер markdown: у таблиц есть <thead> и scope, у блока кода один `class`.

    Зачем: 2026-12-08 находили два дефекта разметки — таблица собиралась как
    `<table><tr><th>…`, без `<thead>` и `scope` (читалка не отличает заголовки
    от данных), а блок кода — как `<pre class=block class="lang-sh">`, то есть
    два атрибута `class` в одном теге: браузер берёт первый и язык пропадает.
    """
    body, _ = md.render(
        '## Таблица\n\n'
        '| a | b |\n'
        '|---|---|\n'
        '| 1 | 2 |\n\n'
        '```sh\necho ok\n```\n\n'
        '```\nбез языка\n```\n')
    for needle, problem in (
            ('<table><thead><tr><th scope="col">a</th><th scope="col">b</th></tr></thead><tbody>',
             'в таблице нет <thead>/scope — заголовки не отличить от данных'),
            ('</tbody></table>', 'у таблицы нет <tbody>'),
            ('<pre class="block lang-sh">', 'блок кода с языком собран не как «block lang-…»'),
            ('<pre class="block">', 'блок кода без языка потерял class')):
        if needle not in body:
            errors.append('md.render: ' + problem)
    for tag in re.findall(r'<pre\b[^>]*>', body):
        if tag.count('class=') > 1:
            errors.append('md.render: в теге два атрибута class — ' + tag)

    # Продолжение пункта списка: строка с отступом должна склеиваться с пунктом,
    # а не становиться отдельным абзацем (из-за этого пункты писали в одну строку).
    listed, _ = md.render('## Список\n\n- один\n  продолжение\n- два\n')
    if '<li>один продолжение</li>' not in listed:
        errors.append('md.render: продолжение строки списка не склеивается с пунктом')
    # Вложенный код внутри пункта — не текст: 4 пробела оставляют его отдельным блоком.
    nested, _ = md.render('## С\n\n- один\n    код в пункте\n')
    if '<li>один код в пункте</li>' in nested:
        errors.append('md.render: код с отступом 4 пробела склеен с пунктом')
    # Таблица, код, цитата и разделитель список обрывают, а не съедаются им.
    for sample, needle, what in (
            ('## С\n\n- один\n| a | b |\n|---|---|\n| 1 | 2 |\n', '<table>', 'таблица'),
            ('## С\n\n- один\n> цитата\n', '<blockquote>', 'цитата'),
            ('## С\n\n- один\n---\n', '<hr>', 'разделитель'),
            ('## С\n\n- один\n```\nкод\n```\n', '<pre class="block">', 'блок кода')):
        body_s, _ = md.render(sample)
        if needle not in body_s or '</ul>' not in body_s:
            errors.append(f'md.render: {what} после списка не рендерится (список съел блок)')

    # Те же два правила на реальных страницах: синтетический пример ловит регрессию
    # рендера, а исходники — страницу, которая ещё не пересобрана.
    for name in sorted(os.listdir(os.path.dirname(os.path.abspath(__file__)))):
        if not name.endswith('.md'):
            continue
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), name)
        page, _ = md.render(open(path, encoding='utf-8').read())
        for table in re.findall(r'<table\b.*?</table>', page, re.S):
            if '<thead>' not in table or 'scope="col"' not in table:
                errors.append(f'{name}: таблица без <thead>/scope — {table[:60]}')
        for tag in re.findall(r'<pre\b[^>]*>', page):
            if tag.count('class=') > 1:
                errors.append(f'{name}: в теге два атрибута class — {tag}')


def check_page_hash(errors):
    """Хеш зависит от содержимого, но не от версии, коммита и времени сборки."""
    a = ('<footer>v1.14.0 · abc1234 · хеш <span id="page-hash">deadbeef</span>'
         ' · собрано 2026-12-11 01:00 MSK</footer>'
         '<p class=meta>6 файлов · коммит abc1234 · собрано 2026-12-11 01:00 МСК</p>'
         '<p>тело</p>')
    b = (a.replace('2026-12-11 01:00', '2026-12-12 23:59')
         .replace('v1.14.0', 'v1.15.0').replace('abc1234', 'def5678'))
    if (build.page_hash(a, {'version': '1.14.0', 'commit': 'abc1234'})
            != build.page_hash(b, {'version': '1.15.0', 'commit': 'def5678'})):
        errors.append('page-hash: версия, коммит или время сборки попали в хеш')
    if build.page_hash(a, {'version': '1.14.0', 'commit': 'abc1234'}) == build.page_hash(
            a.replace('<p>тело</p>', '<p>другое</p>'),
            {'version': '1.14.0', 'commit': 'abc1234'}):
        errors.append('page-hash: правка содержимого не меняет хеш')


def check_rebuild(errors):
    """Повторная сборка в тот же каталог: старый versions.html не роняет финализацию."""
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        with open(os.path.join(tmp, build.VERSIONS_PAGE), 'w', encoding='utf-8') as fh:
            fh.write('<html>старый индекс без токена</html>')
        with open(os.path.join(tmp, 'page.html'), 'w', encoding='utf-8') as fh:
            fh.write('<meta name=page-hash content="' + build.PAGE_HASH_TOKEN + '">')
        try:
            hashes = build.finalize_pages(tmp)
        except SystemExit as exc:
            errors.append('повторная сборка падает на старом versions.html: ' + str(exc))
            return
        if build.VERSIONS_PAGE in hashes:
            errors.append('повторная сборка: versions.html не пропущен при финализации')
        if not hashes.get('page.html'):
            errors.append('повторная сборка: обычная страница не получила хеш')


def check_ledger(errors):
    """Канонический разбор ledger: закрытия по ссылкам и счётчики на странице «Долги»."""
    import tempfile
    fixture = '\n'.join([
        '- [ ] P2. 2026-12-01: один',
        '- [x] P2. 2026-12-02: ЗАКРЫТО (строка 1)',
        '- [ ] P3. 2026-12-03: два',
        '- [x] P2. 2026-12-04 (3): СДЕЛАНО',
        '- [ ] P3. 2026-12-05: три',
        '- [ ] P2. 2026-12-06: четыре',
    ])
    stats = build.ledger_stats(fixture)
    if (stats['open'], stats['total'], stats['closedRefs']) != (2, 6, 2):
        errors.append('ledger_stats: ожидалось open=2 total=6 closedRefs=2, получено %r' % (stats,))
    if [it['line'] for it in stats['items']] != [5, 6]:
        errors.append('ledger_stats: открытые строки не 5 и 6: %r' % ([it['line'] for it in stats['items']],))
    old = build.LEDGER
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, 'ledger.md')
        with open(path, 'w', encoding='utf-8') as fh:
            fh.write(fixture)
        build.LEDGER = path
        try:
            page = build.page_debts()
        finally:
            build.LEDGER = old
    if 'Открытых долгов: 2' not in page:
        errors.append('page_debts: счётчик открытых долгов не взят из ledger')
    if 'inbox/duty/ledger.md' not in page:
        errors.append('page_debts: нет источника inbox/duty/ledger.md')
    if 'Бэклог (история)' not in page:
        errors.append('page_debts: бэклог не помечен как исторический')


def main(out=None):
    out = out or build.OUT
    errors = []
    pages = {p[0]: p for p in build.PAGES}

    # Рендер markdown проверяем до сборки: ошибка тут объясняет все страницы сразу.
    check_render(errors)
    check_page_hash(errors)
    check_rebuild(errors)
    check_ledger(errors)

    if not os.path.isdir(out):
        return fail(f'нет каталога сборки: {out}')

    built = {f for f in os.listdir(out) if f.endswith('.html')}
    catalog_pages = set(build.catalog_page.page_names()) | set(build.analytics_page.page_names())
    # claims.html — переход для старых ссылок, в меню не входит.
    # claims.html и RETIRED — переходы для старых ссылок, в меню не входят.
    retired = set(getattr(build, 'RETIRED', {}))
    for name in sorted(built - set(pages) - {build.VERSIONS_PAGE} - catalog_pages - {'claims.html'} - retired):
        errors.append(f'страница собрана, но её нет в PAGES: {name}')
    for name in sorted(set(pages) - built):
        errors.append(f'страница есть в PAGES, но не собрана: {name}')

    # Меню строится из реестра; проверяем, что в нём ровно те же страницы.
    # Папка меню — тройка ('folder', имя, [(href, label), …]) — разворачиваем.
    def menu_pages(items):
        for item in items:
            if len(item) == 3 and item[0] == 'folder':
                yield from item[2]
            else:
                yield item
    nav_pages = [href for _group, items in build.nav_tree()
                 for href, _label in menu_pages(items)
                 if not href.startswith('http')]
    if len(nav_pages) != len(set(nav_pages)):
        errors.append('в меню есть повторы: ' + ', '.join(
            sorted({h for h in nav_pages if nav_pages.count(h) > 1})))
    for name in sorted(set(nav_pages) - set(pages)):
        errors.append(f'в меню страница без строки в PAGES: {name}')
    for name in sorted(set(pages) - set(nav_pages)):
        errors.append(f'страница PAGES не попала в меню: {name}')

    # Карта портала: строка на каждую страницу, ни одной лишней.
    sitemap = os.path.join(out, 'sitemap.html')
    if os.path.exists(sitemap):
        rows = set(re.findall(r'<tr><td><a href="([^"]+)"',
                              open(sitemap, encoding='utf-8').read()))
        for name in sorted(set(pages) - rows):
            errors.append(f'страница не попала в карту портала: {name}')
        for name in sorted(rows - set(pages)):
            errors.append(f'в карте портала лишняя строка: {name}')
    else:
        errors.append('нет sitemap.html')

    # Каждая страница: без JS, все внутренние ссылки ведут на собранный файл.
    for name in sorted(built):
        text = open(os.path.join(out, name), encoding='utf-8').read()
        # Дубль атрибута в одном теге — невидимая поломка: браузер берёт первый,
        # второй теряется без ошибки. Так вышел `class` у блоков кода.
        for tag in re.findall(r'<[a-z]+\b[^>]*>', text):
            if tag.count(' class=') > 1:
                errors.append(f'{name}: дубль атрибута class — {tag[:70]}')
        # Таблицы данных: шапка в <thead> + scope="col" или заголовки строк
        # scope="row" в таблицах «ключ–значение». Таблицы кода (class=code,
        # номера строк) — единственное исключение: заголовков в них нет.
        for table in re.findall(r'<table\b.*?</table>', text, re.S):
            if re.match(r'<table\b[^>]*class=["\']?code', table):
                continue
            if 'scope="col"' in table and ('<thead>' not in table or '</thead>' not in table):
                errors.append(f'{name}: таблица со scope="col" без <thead> — {table[:70]}')
            if '<th' not in table:
                errors.append(f'{name}: таблица данных без заголовков и без scope="row"')
            for th in re.findall(r'<th\b[^>]*>', table):
                if 'scope=' not in th:
                    errors.append(f'{name}: th без scope — {th[:60]}')
        if '<script' in text and name not in JS_PAGES:
            errors.append(f'{name}: в портале не должно быть JS (исключение — {sorted(JS_PAGES)})')
        if name in JS_PAGES and '<script' not in text:
            errors.append(f'{name}: исключение без JS — страница не получит данные')
        if name == 'registry.html':
            # Реестр: в CI снимка нет — допустима только честная заглушка;
            # при данных — таблица с заголовками (это ловит цикл выше).
            if 'Реестр тем' not in text:
                errors.append('registry.html: нет заголовка «Реестр тем»')
            if 'Снимка реестра нет' not in text and '<table' not in text:
                errors.append('registry.html: ни снимка, ни заглушки — нечего показывать')
        if name == 'mechanics.html':
            for target in ('zodchy-protocol.md', 'zodchy-start.md', 'zodchy-map.yaml',
                           'zodchy-card.md', 'zodchy-map-template.yaml'):
                if f'href="{target}"' not in text:
                    errors.append(f'mechanics.html: нет кнопки выгрузки {target}')
                if not os.path.exists(os.path.join(out, target)):
                    errors.append(f'mechanics.html: нет файла выгрузки {target}')
        if f'v{build.VERSION}' not in text:
            errors.append(f'{name}: в подвале нет версии v{build.VERSION}')
        for href in re.findall(r'href="?([^"> ]+)', text):
            if href.startswith(('http', 'mailto:', '#')):
                continue
            if href.endswith('.html') and href not in built:
                errors.append(f'{name}: ссылка в никуда — {href}')
            # Иконки и манифест: сборка обязана положить их в html/icons.
            if href.startswith('icons/') and not os.path.exists(os.path.join(out, href)):
                errors.append(f'{name}: нет файла бренда — {href}')

    # Версии и хеши страниц (docs/spiral-stratum.md §13): у каждой страницы хеш в
    # <meta> и в подвале, он пересчитывается из содержимого; /versions.html
    # перечисляет все страницы PAGES с той же версией, коммитом и хешем.
    page_hashes = {}
    page_builds = {}
    for name in sorted(built):
        text = open(os.path.join(out, name), encoding='utf-8').read()
        version = re.search(r'<meta name=build-version content="([^\"]+)">', text)
        commit = re.search(r'<meta name=build-commit content="([^\"]+)">', text)
        meta = None
        if not version or not commit:
            errors.append(f'{name}: нет meta версии/коммита сборки')
        else:
            meta = {'version': version.group(1), 'commit': commit.group(1)}
            page_builds[name] = (meta['version'], meta['commit'])
        metas = build.PAGE_HASH_META.findall(text)
        foots = build.PAGE_HASH_FOOT.findall(text)
        if len(metas) != 1 or len(foots) != 1:
            errors.append(f'{name}: нет одного хеша в meta и подвале')
            continue
        if metas[0] != foots[0]:
            errors.append(f'{name}: хеш в meta и подвале разный')
        elif build.page_hash(text, meta) != metas[0]:
            errors.append(f'{name}: хеш не совпадает с содержимым — страницу правили после сборки')
        else:
            page_hashes[name] = metas[0]

    # Реальная страница с метаданными сборки: смена коммита/времени хеш не меняет.
    code_html = os.path.join(out, 'code.html')
    if os.path.exists(code_html):
        text = open(code_html, encoding='utf-8').read()
        changed = re.sub(r'\d{4}-\d{2}-\d{2} \d{2}:\d{2} (?:MSK|МСК)',
                         '2020-01-01 00:00 МСК', text)
        changed = re.sub(r'(коммит )[0-9a-f]{7,40}', r'\1deadbee', changed)
        if build.page_hash(text) != build.page_hash(changed):
            errors.append('code.html: хеш зависит от коммита или времени сборки')

    versions_html = os.path.join(out, build.VERSIONS_PAGE)
    if not os.path.exists(versions_html):
        errors.append('нет versions.html — индекса версий страниц')
    else:
        text = open(versions_html, encoding='utf-8').read()
        rows = re.findall(r'<tr><td><a href="([^"]+)">', text)
        external = build.scan_site_pages()
        allowed = {row['href'] for row in external}
        for href in rows:
            if href not in pages and href not in allowed:
                errors.append(f'versions.html: лишняя строка — {href}')
        expected = len(pages) + len(external)
        if len(rows) != expected:
            errors.append(f'versions.html: строк {len(rows)}, а ожидается {expected}'
                          f' ({len(pages)} портал + {len(external)} другие сайты)')
        for row in external:
            if row['site'] == 'Журнал' and not row['href'].startswith('https://offlinenet.tech/'):
                errors.append(f'versions.html: у журнала чужой домен — {row["href"]}')
            found = re.search(
                rf'<tr><td><a href="{re.escape(row["href"])}">.*?</tr>', text)
            if not found:
                errors.append(f'versions.html: нет строки для {row["href"]}')
                continue
            cells = re.findall(r'<td[^>]*>(.*?)</td>', found.group(0), re.S)
            if len(cells) != 5:
                errors.append(f'versions.html: у {row["href"]} не пять колонок')
            elif row['hash'] not in cells[3]:
                errors.append(f'versions.html: у {row["href"]} хеш не совпадает')
        for href, title, _group, _source, _checked in build.PAGES:
            row = re.search(
                rf'<tr><td><a href="{re.escape(href)}">.*?</tr>', text)
            if not row:
                errors.append(f'versions.html: нет строки для {href}')
                continue
            cells = re.findall(r'<td[^>]*>(.*?)</td>', row.group(0), re.S)
            if len(cells) != 5:
                errors.append(f'versions.html: у {href} не пять колонок')
                continue
            if page_builds.get(href, ('', ''))[0] not in cells[1]:
                errors.append(f'versions.html: у {href} не версия сборки')
            if page_builds.get(href, ('', ''))[1] not in cells[2]:
                errors.append(f'versions.html: у {href} не коммит сборки')
            if page_hashes.get(href) and page_hashes[href] not in cells[3]:
                errors.append(f'versions.html: у {href} хеш не совпадает со страницей')
    # Страница тегов: данные живые, поэтому проверяем источник и порог обновления.
    tags_html = os.path.join(out, 'tags.html')
    if os.path.exists(tags_html):
        text = open(tags_html, encoding='utf-8').read()
        for needle in TAGS_CHECKS:
            if needle not in text:
                errors.append(f'tags.html: нет «{needle}» — страница не обновится')
        if '60000' not in text:
            errors.append('tags.html: обновление должно быть не реже 60 секунд')
    # Снимок Kuma: страница мониторинга обязана показать либо таблицу, либо честное
    # «снимок не получен» — пустой блок означает, что сборка потеряла данные.
    mon = os.path.join(out, 'monitoring.html')
    if os.path.exists(mon):
        text = open(mon, encoding='utf-8').read()
        if 'снимок' not in text:
            errors.append('monitoring.html: нет блока снимка Kuma')

    # Сессии: активные, журнал, версии и T-ID на одной странице; старый
    # адрес claims.html — переход, а не вторая копия таблицы.
    sessions_html = os.path.join(out, 'sessions.html')
    if os.path.exists(sessions_html):
        text = open(sessions_html, encoding='utf-8').read()
        if 'свободна' not in text and 'снимок чисел не найден' not in text:
            errors.append('sessions.html: нет ни таблицы версий, ни честной пометки')
        for cells in build.active_sessions():
            if html.escape(cells[0]) not in text:
                errors.append('sessions.html: нет строки сессии — ' + cells[0])
        snapshot = os.path.join(build.REPO, 'docs', 'portal', 'claims.json')
        if not os.path.exists(snapshot):
            errors.append('docs/portal/claims.json: нет снимка — node scripts/portal-claims.mjs')
        elif shutil.which('node'):
            result = subprocess.run(
                ['node', os.path.join(build.REPO, 'scripts', 'portal-claims.mjs'), '--check'],
                capture_output=True, text=True)
            if result.returncode != 0:
                errors.append('claims.json расходится с версиями — пересоберите: '
                              + (result.stderr or result.stdout).strip()[:200])
    else:
        errors.append('нет sessions.html')
    claims = os.path.join(out, 'claims.html')
    if os.path.exists(claims):
        text = open(claims, encoding='utf-8').read()
        if 'переехала' not in text or 'sessions.html' not in text:
            errors.append('claims.html: должен быть переход на sessions.html')
    else:
        errors.append('нет claims.html (переход для старых ссылок)')
    for old, (target, _title, _subtitle) in getattr(build, 'RETIRED', {}).items():
        path = os.path.join(out, old)
        if not os.path.exists(path):
            errors.append(f'нет {old} (переход для старой ссылки)')
            continue
        text = open(path, encoding='utf-8').read()
        if 'переехала' not in text or target not in text:
            errors.append(f'{old}: должен быть переход на {target}')
    # GitHub: правила и цикл — страница обязана показать шаги цикла, GH-11 и опасные
    # пути, иначе она теряет смысл при правке источника.
    gh = os.path.join(out, 'github.html')
    if os.path.exists(gh):
        text_gh = open(gh, encoding='utf-8').read()
        for needle, label in (('09:30', 'шаги цикла'), ('GH-11', 'GH-11'),
                              ('Опасные пути', 'опасные пути'), ('[GH-IDEA]', 'метка идей')):
            if needle not in text_gh:
                errors.append(f'github.html: нет блока — {label}')
    else:
        errors.append('нет github.html')
    # «Долги» (бывшие improvements/tasks/backlog): разделы очереди, улучшений и задач.
    debts = os.path.join(out, 'backlog.html')
    if os.path.exists(debts):
        text_debts = open(debts, encoding='utf-8').read()
        for needle, label in (('Реестр улучшений', 'сводка улучшений'), ('Ждут вашего решения', 'ожидание решения'),
                              ('G-01', 'запись реестра'), ('Реестр фоновых задач', 'раздел задач'),
                              ('Очередь', 'раздел очереди')):
            if needle not in text_debts:
                errors.append(f'backlog.html: нет блока — {label}')
        if 'Очередь долгов' not in text_debts:
            errors.append('backlog.html: нет канонического раздела «Очередь долгов»')
        if 'недоступен' not in text_debts and 'Открытых долгов:' not in text_debts:
            errors.append('backlog.html: долги не показывают канон и не пишут о недоступности ledger')
    else:
        errors.append('нет backlog.html')
    # Тема сессии: файл с шапкой front matter не должен терять название —
    # на /sessions.html раньше в колонке «тема» стояло имя файла.
    sessions_dir = os.path.join(build.REPO, 'docs', 'sessions')
    if os.path.isdir(sessions_dir):
        for sname in sorted(os.listdir(sessions_dir)):
            if not sname.endswith('.md') or sname == 'active.md':
                continue
            spath = os.path.join(sessions_dir, sname)
            text_s = open(spath, encoding='utf-8').read()
            title = build.session_title(text_s, sname)
            if title == sname:
                errors.append(f'session_title: у {sname} нет темы (осталось имя файла)')
            elif html.escape(title) not in open(os.path.join(out, 'sessions.html'), encoding='utf-8').read():
                errors.append(f'{sname}: тема «{title}» не попала в sessions.html')

    # Реестр: ветка с данными — на фикстуре (в CI снимка нет, но функция обязана уметь).
    try:
        import registry_page
        fixture = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'testdata', 'registry.json')
        previous = os.environ.get('PORTAL_REGISTRY')
        os.environ['PORTAL_REGISTRY'] = fixture
        html_reg = registry_page.page(lambda title, subtitle, body, active: body)
        if previous is None:
            os.environ.pop('PORTAL_REGISTRY', None)
        else:
            os.environ['PORTAL_REGISTRY'] = previous
        if 'https://t.me/c/3959616343/3' not in html_reg:
            errors.append('registry: нет ссылки t.me/c при chatId')
        if 'Требуют действия: <b>0' not in html_reg:
            errors.append('registry: счётчик действий не прочитан с фикстуры')
    except Exception as exc:
        errors.append(f'registry: фикстура не прошла — {exc}')
    loop_page = os.path.join(out, 'portal-loop.html')
    if os.path.exists(loop_page):
        loop_text = open(loop_page, encoding='utf-8').read()
        for needle, label in (('id=pulse', 'блок пульса'), ('Пульс:', 'подпись пульса'),
                              ('pulse.last / pulse.next', 'поля pulse.last/pulse.next')):
            if needle not in loop_text:
                errors.append(f'portal-loop.html: нет элемента — {label}')
    else:
        errors.append('нет portal-loop.html')
    docs_page = os.path.join(out, 'documents.html')
    if os.path.exists(docs_page):
        if 'topic:' in open(docs_page, encoding='utf-8').read():
            errors.append('documents.html: в индексе видно «topic: …» из front matter')

    if errors:
        for message in errors:
            print('ОШИБКА:', message)
        return 1
    print(f'портал: {len(pages)} страниц в PAGES, в меню и в карте; '
          f'ссылки живые, JS — только {sorted(JS_PAGES)}, версия v{build.VERSION}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
