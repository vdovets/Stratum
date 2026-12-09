#!/usr/bin/env python3
"""Страница «Агент» портала core.offlinenet.io.

Источник — docs/spiral-stratum.md: тот же текст читается в GitHub. Схема —
docs/portal/agent.svg. Живых данных нет: страница объясняет контур, а не состояние.
"""
import os

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
SOURCE = os.path.join(REPO, 'docs', 'spiral-stratum.md')

LEAD = ('<p class=lead>Как устроен агент и весь контур: Plane — пульт и карта, '
        'git — ДНК и источник правды, DSH — руки, Спираль — иммунитет, портал — '
        'витрина. Что уже сделано, где границы и куда идём.</p>')


def page(shell):
    text = open(SOURCE, encoding='utf-8').read()
    # Заголовок H1 — для GitHub; на странице его роль играет шапка shell().
    if text.startswith('# '):
        text = text.split('\n', 1)[1].lstrip('\n')
    body_html, toc = md.render(text)
    try:
        with open(os.path.join(ROOT, 'agent.svg'), encoding='utf-8') as fh:
            figure = ('<div class=figure style="overflow-x:auto">'
                      f'<div style="min-width:760px">{fh.read()}</div></div>')
    except OSError:
        figure = ''
    body = (LEAD + figure + toc + '<div class="guide">' + body_html + '</div>'
            + '<p class=meta>Проект Plane: '
              '<a href="https://plane.offlinenet.io/stratum/projects/df746ce7-3752-4292-9735-088f3fbaea15/">Spiral Stratum</a>'
              ' · контур — <a href="spiral.html">Спираль</a>'
              ' · правила — <a href="github.html">GitHub</a></p>')
    return shell('Агент', 'как устроен контур: Plane · git · DSH · Спираль',
                 body, 'agent.html')
