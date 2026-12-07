#!/usr/bin/env python3
"""Выкладка журнала на хостинг по FTP. Пароль берётся из окружения."""
import os
from ftplib import FTP

HOST = os.environ.get('FTP_HOST', 'server215.hosting.reg.ru')
USER = os.environ.get('FTP_USER', 'u3518569_Stratum')
PASS = os.environ['FTP_PASS']
# Файлы, переехавшие на портал: с сайта их надо убрать.
STALE = ('bot.html', 'resources.html', 'infra.html')
DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dist')
ALLOWED = ('.html', '.css', '.js', '.json', '.svg', '.xml', '.txt', '.png',
           '.ico')  # .ico — favicon бренд-набора


def ensure(ftp, path):
    current = ''
    for part in path.split('/'):
        current = part if not current else current + '/' + part
        try:
            ftp.mkd(current)
        except Exception:
            pass


def main():
    ftp = FTP(HOST, timeout=30)
    ftp.login(USER, PASS)
    ftp.cwd('/')
    for root, _dirs, files in os.walk(DIST):
        rel = os.path.relpath(root, DIST).replace(os.sep, '/')
        if rel == '.':
            rel = ''
        if rel:
            ensure(ftp, rel)
        for name in sorted(files):
            if not name.endswith(ALLOWED):
                continue
            remote = f'{rel}/{name}' if rel else name
            with open(os.path.join(root, name), 'rb') as f:
                ftp.storbinary(f'STOR {remote}', f)
            print('uploaded', remote)
    for name in STALE:
        try:
            ftp.delete(name)
            print('removed stale', name)
        except Exception:
            pass
    # Переехали в корень: каталог /icons/ на reg.ru отдаёт только картинки.
    for name in ('icons/site.json', 'icons/favicon.ico'):
        try:
            ftp.delete(name)
            print('removed stale', name)
        except Exception:
            pass
    ftp.quit()


if __name__ == '__main__':
    main()
