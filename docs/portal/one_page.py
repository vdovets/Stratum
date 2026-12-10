#!/usr/bin/env python3
"""Страницы раздела «Stratum One» портала core.offlinenet.io.

Один источник текста — docs/planedhs.md (он же читается в GitHub): «Карта»
берёт разделы 1–2, «Движок» — 3, 9, 10, «Дорога» — 6–7. Текст не копируется,
поэтому правило из документа не может разойтись со страницей. Схема —
docs/portal/one.svg. Живых данных нет: страница объясняет устройство проекта,
а состояние — в Plane и в отчётах сессий.

Дату сверки и штамп сборки даёт `build.meta()` — здесь они не пишутся руками
(их источник — строка `PAGES` и время сборки).
"""
import os
import re

import md

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
SOURCE = os.path.join(REPO, 'docs', 'planedhs.md')
PROJECT = ('https://plane.offlinenet.io/stratum/projects/'
           '34d9dbea-6ba3-4108-81a5-0b674be0aa7b/')

MAP_LEAD = ('<p class=lead>Что такое Stratum One и из чего он собран: один человек, '
            'один вход, одно пространство фактов. Где живут задачи, сессии и темы, '
            'и где что видно. Правила — на странице «Движок», порядок работ — '
            'на странице «Дорога», зачем всё это — в «Манифесте».</p>')

ENGINE_LEAD = ('<p class=lead>Правила движка: три стороны — DSH, Telegram и Plane — '
               'показывают одно состояние. Здесь то, по чему работают агент, бот и '
               'вебхуки, и по чему же проверяется, что синхронизация жива.</p>')

ROAD_LEAD = ('<p class=lead>Порядок работ: семь фаз от правил до автоматики. Каждая '
             'фаза закрывается проверяемым условием, поэтому «сделано» здесь — это '
             'не обещание, а факт. Текущие задачи фаз — в проекте Plane.</p>')

MAP_TAIL = """
## Где что видно

| Что | Где смотреть |
|---|---|
| Задачи, доски, статусы | Plane, проект «Stratum One» (`SO`) — состояния Бэклог, В работе, Ждёт меня, Готово, Отменено |
| Сессии агента | DSH. По решению §2 имя рабочего пространства совпадает с именем в Plane; приведение имён (DSH ↔ Plane) — ещё не сделано |
| Темы и пульт | Telegram-группа рабочего пространства, тема — одна сессия; привязка темы к пространству — задача в Plane |
| Правила синхронизации | страница «Движок» этого раздела и `docs/planedhs.md` §3 |
| Порядок работ | страница «Дорога» этого раздела |
| Зачем это всё | страница «Манифест» этого раздела и `docs/manifest.md` |
| Расхождения «сессия ↔ задача» | пока вручную — фаза 5 «Дороги» и задачи проекта `SO` |
"""

MAP_LINKS = ('схема: <code>docs/portal/one.svg</code> · рядом: '
             '<a href="one-engine.html">движок</a>, <a href="one-road.html">дорога</a>, '
             '<a href="manifest.html">манифест</a>')

ENGINE_LINKS = ('рядом: <a href="one.html">карта</a>, '
                '<a href="one-road.html">дорога</a> · состояние сторон проверяется '
                'живыми вызовами и записывается в отчётах сессий')

ROAD_LINKS = ('рядом: <a href="one.html">карта</a>, '
              '<a href="one-engine.html">движок</a> · задачи фаз — в '
              f'<a href="{PROJECT}">Plane «Stratum One»</a>')


def sections():
    """Разделы документа по номеру `## N.`; подзаголовки `###` остаются внутри."""
    text = open(SOURCE, encoding='utf-8').read()
    chunks = re.split(r'^## (?=\d+\.)', text, flags=re.M)
    out = {}
    for chunk in chunks[1:]:
        number = re.match(r'(\d+)\.', chunk)
        if number:
            out[int(number.group(1))] = '## ' + chunk
    return out


def _figure():
    try:
        with open(os.path.join(ROOT, 'one.svg'), encoding='utf-8') as fh:
            svg = fh.read()
    except OSError:
        return ''
    return ('<div class=figure style="overflow-x:auto">'
            f'<div style="min-width:820px">{svg}</div></div>')


def _block(*numbers, extra=''):
    """Markdown выбранных разделов в порядке документа + необязательный хвост."""
    found = sections()
    missing = [n for n in numbers if n not in found]
    if missing:
        raise SystemExit('docs/planedhs.md: нет разделов ' + ', '.join(map(str, missing)))
    text = '\n\n'.join(found[n] for n in numbers) + extra
    body_html, toc = md.render(text)
    return toc + '<div class=guide>' + body_html + '</div>'


def _meta(meta, links):
    """Строка источника от `build.meta` + ссылки этого раздела в том же абзаце."""
    return meta('docs/planedhs.md').replace('</p>', f' · {links}</p>')


def page_map(shell, meta):
    body = MAP_LEAD + _figure() + _block(1, 2, extra=MAP_TAIL) + _meta(meta, MAP_LINKS)
    return shell('Карта Stratum One', 'проект · пространства · где что видно',
                 body, 'one.html')


def page_engine(shell, meta):
    body = ENGINE_LEAD + _block(3, 9, 10) + _meta(meta, ENGINE_LINKS)
    return shell('Движок Stratum One', 'правила · три стороны · одно состояние',
                 body, 'one-engine.html')


def page_road(shell, meta):
    body = ROAD_LEAD + _block(6, 7) + _meta(meta, ROAD_LINKS)
    return shell('Дорога Stratum One', 'фазы 0–6 · что решено, что ждёт',
                 body, 'one-road.html')
