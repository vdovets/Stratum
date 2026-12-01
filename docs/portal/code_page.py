"""Страница «код бота» для core.offlinenet.io.

Единственный источник — `projects/tgbridge/src` в git. Страница генерируется при
сборке портала и не редактируется руками: иначе сайт и репозиторий разойдутся —
та же болезнь, которую лечим в боте. Правки — только в коде через git/VS Code.
"""
import hashlib
import html
import os
import re
import subprocess
from datetime import datetime, timedelta, timezone

REPO_DIR = os.path.join('projects', 'tgbridge')
SRC_DIR = os.path.join(REPO_DIR, 'src')
MSK = timezone(timedelta(hours=3))


def _role(text):
    """Роль файла из шапки: строка `@role …`."""
    if not text.startswith('/**'):
        return ''
    block = text[:text.find('*/')] if '*/' in text else text
    m = re.search(r'@role\s+([^\n]+)', block)
    return m.group(1).strip() if m else ''


def _header(text):
    """Шапка /** … */ целиком — то, чем файл «подписан»."""
    if not text.startswith('/**'):
        return ''
    end = text.find('*/')
    return text[:end + 2] if end >= 0 else ''


def _files(repo):
    root = os.path.join(repo, SRC_DIR)
    out = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for name in sorted(filenames):
            if not name.endswith('.js'):
                continue
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, os.path.join(repo, REPO_DIR)).replace(os.sep, '/')
            text = open(full, encoding='utf-8').read()
            out.append({
                'rel': rel,
                'text': text,
                'lines': len(text.splitlines()),
                'role': _role(text),
                'header': _header(text),
            })
    return sorted(out, key=lambda f: (f['rel'].count('/'), f['rel']))


def _digest(files):
    h = hashlib.sha256()
    for f in files:
        h.update(f['rel'].encode('utf-8'))
        h.update(f['text'].encode('utf-8'))
    return h.hexdigest()[:12]


def _commit(repo):
    try:
        r = subprocess.run(['git', '-C', repo, 'rev-parse', '--short', 'HEAD'],
                           capture_output=True, text=True, timeout=5)
        return r.stdout.strip()
    except Exception:
        return ''


def _anchor(rel):
    return 'f-' + re.sub(r'[^a-z0-9]+', '-', rel.lower()).strip('-')


def _code(text):
    rows = []
    for number, line in enumerate(text.splitlines(), 1):
        cell = html.escape(line) if line.strip() else '&nbsp;'
        rows.append(f'<tr><td class=n>{number}</td><td class=c>{cell}</td></tr>')
    return ''.join(rows)


def _block(f):
    header = ''
    if f['header']:
        header = '<pre class=hdr>' + html.escape(f['header']) + '</pre>'
    summary = (f'<code>{html.escape(f["rel"])}</code> · {f["lines"]} строк'
               f' · <span class=d>{html.escape(f["role"])}</span>')
    return (f'<details class=file id="{_anchor(f["rel"])}"><summary>{summary}</summary>'
            f'{header}<div class=codebox><table class=code>{_code(f["text"])}</table></div>'
            f'</details>')


def page(repo, shell):
    files = _files(repo)
    if not files:
        return shell('Код бота', 'исходники не найдены',
                     '<p class=lead>Каталог projects/tgbridge/src не найден.</p>', 'code.html')
    total = sum(f['lines'] for f in files)
    commit = _commit(repo)
    stamp = datetime.now(MSK).strftime('%Y-%m-%d %H:%M')
    meta = f'{len(files)} файлов · {total} строк · sha256 {_digest(files)}'
    if commit:
        meta += f' · коммит {commit}'
    meta += f' · собрано {stamp} МСК'

    rows = ''.join(
        f'<tr><td><a href="#{_anchor(f["rel"])}"><code>{html.escape(f["rel"])}</code></a></td>'
        f'<td class=d>{f["lines"]}</td><td class=d>{html.escape(f["role"])}</td></tr>'
        for f in files)
    body = f"""<p class=lead>Исходники бота по файлам: что делает модуль, кто его зовёт,
где границы. Страница собирается из git при публикации портала — править её руками
нельзя, правки только в коде.</p>
<div class=meta>{html.escape(meta)}</div>
<table><tr><th>файл</th><th>строк</th><th>роль</th></tr>{rows}</table>
<h2>исходники</h2>
{''.join(_block(f) for f in files)}"""
    return shell('Код бота', f'projects/tgbridge · {len(files)} файлов · {total} строк', body, 'code.html')
