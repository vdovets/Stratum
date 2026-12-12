#!/usr/bin/env python3
"""Страница «Команды» портала core.offlinenet.io.

Источник текста — docs/portal/commands.md (тот же текст читается в GitHub).
Без JS: всё считается при сборке.
"""
import os

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'commands.md')


def page(shell):
    with open(SOURCE, encoding='utf-8') as handle:
        text = handle.read()
    body, _toc = md.render(text)
    return shell('Команды', 'готовые фразы · что сказать агенту', body, 'commands.html')
