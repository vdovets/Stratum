#!/usr/bin/env python3
"""Проверка собранного портала: одно меню, карта без потерь, живые ссылки, без JS.

Зачем: 06.12.2026 выяснилось, что меню и карта портала собирались из двух разных
списков — три страницы были в меню, но выпали из карты (21 строка при 24 живых).
Теперь список один (`PAGES`), а этот тест ловит недопустимые состояния сборки:
страница без строки, строка без страницы, ссылка в никуда, появление JS.

Запуск: python3 docs/portal/test_portal.py [каталог сборки]
Без аргумента проверяется docs/portal/html (то, что лежит рядом с build.py).
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build  # noqa: E402  (PAGES и nav_tree должны быть в одном месте)


def fail(message):
    print('ОШИБКА:', message)
    return 1


def main(out=None):
    out = out or build.OUT
    errors = []
    pages = {p[0]: p for p in build.PAGES}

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
        if '<script' in text:
            errors.append(f'{name}: в портале не должно быть JS')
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

    # Снимок Kuma: страница мониторинга обязана показать либо таблицу, либо честное
    # «снимок не получен» — пустой блок означает, что сборка потеряла данные.
    mon = os.path.join(out, 'monitoring.html')
    if os.path.exists(mon):
        text = open(mon, encoding='utf-8').read()
        if 'снимок' not in text:
            errors.append('monitoring.html: нет блока снимка Kuma')
    if errors:
        for message in errors:
            print('ОШИБКА:', message)
        return 1
    print(f'портал: {len(pages)} страниц в PAGES, в меню и в карте; '
          f'ссылки живые, JS нет, версия v{build.VERSION}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
