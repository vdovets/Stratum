#!/usr/bin/env python3
"""Страница «Каталог» и страницы записей: плагины, скиллы, промты.

Источник — docs/portal/catalog.json (одна строка — одна запись). Без JS:
таблица и страницы считаются при сборке. Ссылка на источник ведёт в GitHub.
"""
import html
import json
import os

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'catalog.json')
GITHUB = 'https://github.com/vdovets/Stratum/blob/main/'
KINDS = [
    ('plugin', 'Плагины'),
    ('skill', 'Скиллы'),
    ('prompt', 'Промты'),
]
LEAD = ('<p class="lead">Что у нас установлено и что мы умеем: по строке на запись, '
        'с источником и датой появления.</p>')


def load():
    with open(SOURCE, encoding='utf-8') as handle:
        return json.load(handle)['entries']


def _index(entries):
    rows = []
    for kind, title in KINDS:
        group = [e for e in entries if e['kind'] == kind]
        if not group:
            continue
        rows.append('<h2>' + html.escape(title) + '</h2>')
        rows.append('<table><tr><th scope="col">Запись</th><th scope="col">Что даёт</th><th scope="col">Появилась</th></tr>')
        for entry in group:
            link = entry['kind'] + '-' + entry['slug'] + '.html'
            version = ' <code>' + html.escape(entry['version']) + '</code>' if entry.get('version') else ''
            rows.append(
                '<tr><td><a href="' + link + '">' + html.escape(entry['title']) + '</a>' + version +
                '</td><td>' + html.escape(entry['summary']) + '</td><td>' +
                html.escape(entry.get('since', '—')) + '</td></tr>')
        rows.append('</table>')
    return '<div class="guide">' + LEAD + ''.join(rows) + '</div>'


def _entry(entry):
    body = ['<p class="lead">' + html.escape(entry['summary']) + '</p>', '<div class="guide">']
    body.append('<table>')
    body.append('<tr><th scope="row">Тип</th><td>' + html.escape(entry['kind']) + '</td></tr>')
    if entry.get('version'):
        body.append('<tr><th scope="row">Версия</th><td><code>' + html.escape(entry['version']) + '</code></td></tr>')
    if entry.get('since'):
        body.append('<tr><th scope="row">Появилась</th><td>' + html.escape(entry['since']) + '</td></tr>')
    body.append('<tr><th scope="row">Источник</th><td><a href="' + GITHUB + entry['doc'] + '">' +
                html.escape(entry['doc']) + '</a></td></tr>')
    body.append('</table>')
    body.append('<p><a href="catalog.html">← весь каталог</a></p>')
    body.append('</div>')
    return ''.join(body)


def page_names():
    """Имена страниц записей: они не в меню, но обязаны быть в сборке."""
    return [entry['kind'] + '-' + entry['slug'] + '.html' for entry in load()]


def pages(shell):
    """Список (имя файла, html): индекс каталога и страница на каждую запись."""
    entries = load()
    out = [('catalog.html', shell('Каталог', 'плагины · скиллы · промты', _index(entries), 'catalog.html'))]
    for entry in entries:
        name = entry['kind'] + '-' + entry['slug'] + '.html'
        out.append((name, shell(entry['title'], entry['kind'] + ' · запись каталога', _entry(entry), name)))
    return out
