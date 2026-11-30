#!/usr/bin/env python3
"""Выкладка журнала на хостинг по FTP. Пароль берётся из окружения."""
import os, sys
from ftplib import FTP

HOST = os.environ.get('FTP_HOST', 'server215.hosting.reg.ru')
USER = os.environ.get('FTP_USER', 'u3518569_Stratum')
PASS = os.environ['FTP_PASS']
# Файлы, переехавшие на портал: с сайта их надо убрать.
STALE = ('bot.html', 'resources.html', 'infra.html')
DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dist')


def ensure(ftp, path):
    try:
        ftp.mkd(path)
    except Exception:
        pass


def main():
    ftp = FTP(HOST, timeout=30)
    ftp.login(USER, PASS)
    ftp.cwd('/')
    ensure(ftp, 'posts')
    # Всё, что лежит в dist/ верхним уровнем: index, стили и страницы разделов.
    for name in sorted(os.listdir(DIST)):
        path = os.path.join(DIST, name)
        if not os.path.isfile(path) or not name.endswith(('.html', '.css')):
            continue
        with open(path, 'rb') as f:
            ftp.storbinary(f'STOR {name}', f)
        print('uploaded', name)
    for name in sorted(os.listdir(os.path.join(DIST, 'posts'))):
        with open(os.path.join(DIST, 'posts', name), 'rb') as f:
            ftp.storbinary(f'STOR posts/{name}', f)
        print('uploaded posts/' + name)
    for name in STALE:
        try:
            ftp.delete(name)
            print('removed stale', name)
        except Exception:
            pass
    ftp.quit()


if __name__ == '__main__':
    main()
