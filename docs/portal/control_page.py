#!/usr/bin/env python3
"""Страница «Контроль» портала core.offlinenet.io.

Источник, а не копия: docs/portal/control.md — тот же текст читается в GitHub.
Формат тот же, что у страницы инструкции (guide.html): шапка, оглавление, тело.
"""
import os
import md

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'control.md')

LEAD = ('<p class=lead>Слой контроля и прозрачности агента: что он делает, где это видно, '
        'как проверить и как откатить. Один плагин <code>@stratum/control</code> плюс '
        'ежедневная сводка в Telegram. В шапке сессии — панель «Диспетчерская»: '
        'живые субагенты и фоновые задания с «стопом» на каждой строке. Подробное '
        'решение — <code>docs/control-and-safety.md</code>, проверка — разделы 18 и 23.</p>')


def page(shell):
    text = open(SOURCE, encoding='utf-8').read()
    body_html, toc = md.render(text)
    body = LEAD + toc + '<div class="guide">' + body_html + '</div>'
    return shell('Контроль', 'контроль и прозрачность · плагин @stratum/control', body, 'control.html')
