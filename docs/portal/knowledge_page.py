#!/usr/bin/env python3
"""Страница «Карта знаний» портала core.offlinenet.io.

Источник — docs/knowledge-map.md (тот же файл читается в GitHub и в агенте).
Страница собирается как остальные markdown-страницы: оглавление + тело в .guide.
"""
import os

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))  # portal/ → docs/ → корень репозитория
SOURCE = os.path.join(REPO, 'docs', 'knowledge-map.md')
LEAD = ('<p class="lead">Одна строка на документ: о чём он, ключевые слова и разделы. '
        'Ищется командой <code>node scripts/knowledge-map.mjs --query "вопрос"</code>.</p>')


def page(shell):
    with open(SOURCE, encoding='utf-8') as handle:
        text = handle.read()
    # Служебные маркеры карты в страницу не нужны.
    text = text.replace('<!-- map:start -->', '').replace('<!-- map:end -->', '')
    body_html, toc = md.render(text)
    body = LEAD + toc + '<div class="guide">' + body_html + '</div>'
    return shell('Карта знаний', 'содержание проекта · что где лежит', body, 'knowledge.html')
