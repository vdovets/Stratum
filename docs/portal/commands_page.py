#!/usr/bin/env python3
"""Страница «Команды» портала core.offlinenet.io.

Источник текста — docs/portal/commands.md (тот же текст читается в GitHub).
Собирается как остальные markdown-страницы: оглавление + тело в .guide.
"""
import os

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'commands.md')
LEAD = '<p class="lead">Готовые фразы для чата: скопируйте и отправьте.</p>'


def page(shell):
    with open(SOURCE, encoding='utf-8') as handle:
        text = handle.read()
    body_html, toc = md.render(text)
    body = LEAD + toc + '<div class="guide">' + body_html + '</div>'
    return shell('Команды', 'готовые фразы · что сказать агенту', body, 'commands.html')
