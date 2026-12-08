#!/usr/bin/env python3
"""Проверка сборки портала: меню, карта, ссылки, без JS, разметка рендера.

Зачем: 06.12.2026 выяснилось, что меню и карта портала собирались из двух разных
списков — три страницы были в меню, но выпали из карты (21 строка при 24 живых).
Теперь список один (`PAGES`), а этот тест ловит недопустимые состояния сборки:
страница без строки, строка без страницы, ссылка в никуда, появление JS.
С 08.12 проверяет и разметку markdown-рендера: `<thead>`/`scope` у таблиц и один
атрибут `class` у блоков кода (и на синтетическом примере, и на исходниках страниц).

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

# Единственное исключение из правила «в портале нет JS»: страница тегов.
# Данные в ней живые (`/tags/export`, обновление раз в минуту), а страницы
# собираются статически — без запроса в браузере их не показать. Правило и
# причина — docs/portal/README.md, § «Страница тегов».
JS_PAGES = {'tags.html'}
# Что обязано быть в этой странице: источник данных, порог обновления, тема.
TAGS_CHECKS = ('/tags/export', 'setInterval(load, REFRESH_MS)', 'prefers-color-scheme')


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


def main(out=None):
    out = out or build.OUT
    errors = []
    pages = {p[0]: p for p in build.PAGES}

    # Рендер markdown проверяем до сборки: ошибка тут объясняет все страницы сразу.
    check_render(errors)

    if not os.path.isdir(out):
        return fail(f'нет каталога сборки: {out}')

    built = {f for f in os.listdir(out) if f.endswith('.html')}
    for name in sorted(built - set(pages)):
        errors.append(f'страница собрана, но её нет в PAGES: {name}')
    for name in sorted(set(pages) - built):
        errors.append(f'страница есть в PAGES, но не собрана: {name}')

    # Меню строится из PAGES; проверяем, что в нём ровно те же страницы.
    nav_pages = [href for _group, items in build.nav_tree() for href, _label in items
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
        if '<script' in text and name not in JS_PAGES:
            errors.append(f'{name}: в портале не должно быть JS (исключение — {sorted(JS_PAGES)})')
        if name in JS_PAGES and '<script' not in text:
            errors.append(f'{name}: исключение без JS — страница не получит данные')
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

    # Сессии и претензии: сессии страница берёт из active.md (он актуален в любой
    # сборке), числа — из снимка docs/portal/claims.json (на хосте нет node).
    # Проверяем, что строки сессий попали в HTML, а снимок не разошёлся с версиями.
    claims = os.path.join(out, 'claims.html')
    snapshot = os.path.join(build.REPO, 'docs', 'portal', 'claims.json')
    if os.path.exists(claims):
        text = open(claims, encoding='utf-8').read()
        if 'претендуют' not in text:
            errors.append('claims.html: нет вводного блока о претензиях')
        if 'свободна' not in text and 'снимок чисел не найден' not in text:
            errors.append('claims.html: нет ни таблицы версий, ни честной пометки')
        for cells in build.active_sessions():
            if html.escape(cells[0]) not in text:
                errors.append('claims.html: нет строки сессии — ' + cells[0])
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
        errors.append('нет claims.html')
    if errors:
        for message in errors:
            print('ОШИБКА:', message)
        return 1
    print(f'портал: {len(pages)} страниц в PAGES, в меню и в карте; '
          f'ссылки живые, JS — только {sorted(JS_PAGES)}, версия v{build.VERSION}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
