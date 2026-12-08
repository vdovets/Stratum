"""Минимальный markdown → HTML для страницы-инструкции портала.

Поддерживает ровно то, что нужно лонгриду: заголовки h2–h4 (с якорями и
содержанием), абзацы, списки, таблицы, блоки кода, цитаты, разделители и
инлайн-разметку (`код`, **жирный**, *курсив*, [ссылка](url)).

Без зависимостей и без JS: страница должна открываться даже когда всё лежит.
"""
import html
import re


def _inline(text):
    """Инлайн-разметка одной строки. HTML экранируется до разметки."""
    t = html.escape(text, quote=False).replace('\\|', '|')
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<b>\1</b>', t)
    t = re.sub(r'(?<![\w*])\*([^*\n]+)\*(?![\w*])', r'<i>\1</i>', t)
    t = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', r'<a href="\2">\1</a>', t)
    return t


def _slug(index):
    return 's%d' % index


def _is_table_sep(line):
    return bool(re.match(r'^\|[\s:|-]+\|$', line.strip()))


def _split_row(line):
    # ячейки разделяются неэкранированным |; \| остаётся внутри ячейки
    cells = re.split(r'(?<!\\)\|', line.strip().strip('|'))
    return [c.strip().replace('\\|', '|') for c in cells]


def render(text):
    """Вернуть (html_body, toc_html)."""
    lines = text.split('\n')
    out = []
    toc = []
    section = 0
    sub = 0
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        # --- блок кода
        if stripped.startswith('```'):
            lang = stripped[3:].strip()
            i += 1
            code = []
            while i < len(lines) and not lines[i].strip().startswith('```'):
                code.append(lines[i])
                i += 1
            i += 1
            classes = ['block']
            if lang:
                # только первый токен: ```sh copy дал бы class="block lang-sh copy" —
                # то есть лишний класс из шума fence.
                classes.append('lang-%s' % html.escape(lang.split()[0], quote=True))
            out.append('<pre class="%s"><code>%s</code></pre>'
                       % (' '.join(classes), html.escape('\n'.join(code), quote=False)))
            continue

        # --- заголовки
        m = re.match(r'^(#{2,4})\s+(.*)$', stripped)
        if m:
            level = len(m.group(1))
            title = m.group(2).strip()
            if level == 2:
                section += 1
                sub = 0
                anchor = _slug(section)
                toc.append((anchor, title))
            else:
                sub += 1
                anchor = '%s-%d' % (_slug(section), sub)
            out.append('<h%d id="%s">%s</h%d>' % (level, anchor, _inline(title), level))
            i += 1
            continue

        # --- разделитель
        if re.match(r'^-{3,}$', stripped):
            out.append('<hr>')
            i += 1
            continue

        # --- таблица
        if stripped.startswith('|') and i + 1 < len(lines) and _is_table_sep(lines[i + 1]):
            head = _split_row(stripped)
            i += 2
            rows = []
            while i < len(lines) and lines[i].strip().startswith('|'):
                rows.append(_split_row(lines[i]))
                i += 1
            th = ''.join('<th scope="col">%s</th>' % _inline(c) for c in head)
            trs = ''.join('<tr>%s</tr>' % ''.join('<td>%s</td>' % _inline(c) for c in r) for r in rows)
            out.append('<table><thead><tr>%s</tr></thead><tbody>%s</tbody></table>'
                       % (th, trs))
            continue

        # --- цитата
        if stripped.startswith('> '):
            quote = []
            while i < len(lines) and lines[i].strip().startswith('> '):
                quote.append(lines[i].strip()[2:])
                i += 1
            out.append('<blockquote>%s</blockquote>' % _inline(' '.join(quote)))
            continue

        # --- списки
        if re.match(r'^(-|\d+\.)\s+', stripped):
            ordered = bool(re.match(r'^\d+\.\s+', stripped))
            items = []
            while i < len(lines):
                cur = lines[i]
                item = re.match(r'^(-|\d+\.)\s+', cur.strip())
                if item:
                    items.append(cur.strip()[item.end():])
                    i += 1
                    continue
                # Продолжение пункта: отступ 2–3 пробела (или таб) без своего
                # маркера. 4+ пробела — это код внутри пункта, а таблица, код,
                # цитата и разделитель список обрывают. Раньше любая строка с
                # отступом обрывала список и уходила отдельным абзацем, поэтому
                # пункты писали одной длинной строкой (ui-review 08.12).
                indent = len(cur) - len(cur.lstrip(' '))
                continuation = (2 <= indent <= 3) or cur.startswith('\t')
                if (items and continuation and cur.strip()
                        and not re.match(r'^(-|\d+\.)\s|```|> |-{3,}$|\|', cur.strip())):
                    items[-1] = (items[-1] + ' ' + cur.strip()).strip()
                    i += 1
                    continue
                break
            tag = 'ol' if ordered else 'ul'
            out.append('<%s>%s</%s>' % (tag, ''.join('<li>%s</li>' % _inline(x) for x in items), tag))
            continue

        # --- абзац
        para = [stripped]
        i += 1
        while i < len(lines) and lines[i].strip() and not re.match(
                r'^(#{2,4}\s|```|\||> |-\s|\d+\.\s|-{3,}$)', lines[i].strip()):
            para.append(lines[i].strip())
            i += 1
        out.append('<p>%s</p>' % _inline(' '.join(para)))

    toc_html = ''
    if toc:
        toc_html = ('<nav class=toc><div class=toc-title>содержание</div><ol>'
                    + ''.join('<li><a href="#%s">%s</a></li>' % (a, _inline(t)) for a, t in toc)
                    + '</ol></nav>')
    return '\n'.join(out), toc_html
