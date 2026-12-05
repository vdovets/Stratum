#!/usr/bin/env python3
"""Выгрузка локального restic-репозитория на Яндекс Диск.

Простой и прозрачный путь: tar.gz + REST API, без сторонних демонов.
Хранит KEEP последних архивов и только их: каталоги в /stratum-backups
(keys, chat, archive) ротация не трогает никогда — 2026-12-02 она удалила
каталог `keys` с recovery-архивом, пришлось восстанавливать из корзины.

    python3 stratum-offsite.py            # выгрузить и почистить старое
    python3 stratum-offsite.py --dry-run  # показать, что было бы удалено

Переменные окружения: YANDEX_TOKEN_FILE (по умолчанию /root/yandex-token),
OFFSITE_FOLDER (stratum-backups), OFFSITE_KEEP (7).
"""
import datetime
import json
import os
import re
import sys
import tarfile
import urllib.parse
import urllib.request

TOKEN_FILE = os.environ.get('YANDEX_TOKEN_FILE', '/root/yandex-token')
API = 'https://cloud-api.yandex.net/v1/disk'
FOLDER = os.environ.get('OFFSITE_FOLDER', 'stratum-backups')
KEEP = int(os.environ.get('OFFSITE_KEEP', '7'))
REPO = os.environ.get('RESTIC_REPO', '/opt/backups/restic')
UPLOAD_TIMEOUT = int(os.environ.get('OFFSITE_TIMEOUT', '1800'))
ARCHIVE_RE = re.compile(r'^restic-\d{8}-\d{4}\.tar\.gz$')


def token():
    with open(TOKEN_FILE, encoding='utf-8') as f:
        return f.read().strip()


def call(method, url, headers=None, timeout=120):
    req = urllib.request.Request(url, method=method,
                                 headers=headers or {'Authorization': f'OAuth {token()}'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def archives(items):
    """Только наши архивы. Каталоги и чужие файлы в ротацию не попадают."""
    return [i for i in items
            if i.get('type') == 'file' and ARCHIVE_RE.match(str(i.get('name', '')))]


def to_remove(items, keep=None):
    """Что удалить: архивы сверх KEEP, начиная с самого старого."""
    keep = KEEP if keep is None else keep
    files = sorted(archives(items), key=lambda i: str(i.get('created', '')), reverse=True)
    return files[keep:]


def main():
    dry = '--dry-run' in sys.argv
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M')
    name = f'restic-{stamp}.tar.gz'
    local = f'/tmp/{name}'
    try:
        with tarfile.open(local, 'w:gz') as tar:
            tar.add(REPO, arcname='restic')
        size = os.path.getsize(local)

        try:
            call('PUT', f'{API}/resources?path=' + urllib.parse.quote(f'disk:/{FOLDER}'))
        except Exception:
            pass  # папка уже есть

        target = f'disk:/{FOLDER}/{name}'
        info = json.loads(call('GET', f'{API}/resources/upload?overwrite=true&path='
                               + urllib.parse.quote(target)))
        with open(local, 'rb') as f:
            req = urllib.request.Request(info['href'], data=f.read(), method='PUT')
            urllib.request.urlopen(req, timeout=UPLOAD_TIMEOUT).read()
        print(f'uploaded {name} ({size / 1e6:.1f} MB)')

        listing = json.loads(call('GET', f'{API}/resources?limit=200&path='
                                  + urllib.parse.quote(f'disk:/{FOLDER}')))
        items = listing.get('_embedded', {}).get('items', [])
        old = to_remove(items)
        for item in old:
            if dry:
                print('would remove', item['name'])
                continue
            call('DELETE', f'{API}/resources?path=' + urllib.parse.quote(item['path']))
            print('removed old archive', item['name'])
    finally:
        # Не оставляем 167 МБ в /tmp, даже если выгрузка не удалась.
        if os.path.exists(local):
            os.remove(local)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:  # noqa: BLE001 — сообщение короткое, без трейса в журнал
        print('offsite failed:', type(exc).__name__, exc, file=sys.stderr)
        sys.exit(1)
