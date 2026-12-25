#!/usr/bin/env python3
"""Страница «VS Code» портала core.offlinenet.io.

Источник, а не копия: docs/portal/vscode.md — тот же текст читается в GitHub.
"""
import os
import md

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(ROOT, 'vscode.md')

LEAD = ('<p class=lead>VS Code в Stratum: code-server в одном контуре с DSH, '
        'общий /workspace, DSH-чат и три боковых дерева — сессии с exclusive-фильтром '
        'архива, плагины DSH и расширения VS Code. Что внедрено, зачем и как '
        'пользоваться; проверки и честные границы.</p>')


def page(shell):
    text = open(SOURCE, encoding='utf-8').read()
    body_html, toc = md.render(text)
    body = LEAD + toc + '<div class="guide">' + body_html + '</div>'
    return shell('VS Code', 'code.offlinenet.io · DSH в VS Code · доработки и границы', body, 'vscode.html')
