#!/usr/bin/env python3
"""Страница «Наши плагины» портала core.offlinenet.io.

Источник — docs/portal/plugins.md (тот же текст читается в GitHub).
Формат — как у «Контроля» и инструкции: шапка, оглавление, тело.
"""
import os
import md

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'plugins.md')

LEAD = ('<p class=lead>Наши плагины к DSH: что делают, какими командами управляются, '
        'как проверить и как откатить. Код — в <code>infra/dsh-control</code>, '
        '<code>infra/approvals-plugin</code> и других <code>infra/dsh-*</code>, включая полигон '
        'на ноутбуке (<code>infra/dsh-laptop</code>); документация пакетов — в их README, '
        'DETAIL и CHANGELOG.</p>')


def page(shell):
    text = open(SOURCE, encoding='utf-8').read()
    body_html, toc = md.render(text)
    body = LEAD + toc + '<div class="guide">' + body_html + '</div>'
    return shell('Плагины', 'наши плагины к DSH · что, зачем, команды, откат', body, 'plugins.html')
