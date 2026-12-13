#!/usr/bin/env python3
"""Страница «Секреты» портала core.offlinenet.io.

Источник, а не копия: docs/portal/secrets.md — тот же текст читается в GitHub.
Формат тот же, что у страницы «Контроль» (control_page.py): шапка, оглавление, тело.
"""
import os
import md

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'secrets.md')

LEAD = ('<p class=lead>Правила обращения с секретами: почему токен не попадает в текст, '
        'какой механизм за какой слой отвечает и где граница слабее — без обещаний. '
        'Одиннадцать инцидентов утечки в истории, после каждого правило переезжало '
        'из памяти в механизм. Подробно — <code>docs/secrets-contour.md</code>, '
        'остаточные риски — <code>docs/control-and-safety.md</code> §24 и §27.</p>')


def page(shell):
    text = open(SOURCE, encoding='utf-8').read()
    body_html, toc = md.render(text)
    body = LEAD + toc + '<div class="guide">' + body_html + '</div>'
    return shell('Секреты', 'секреты · правила, слои и границы', body, 'secrets.html')
