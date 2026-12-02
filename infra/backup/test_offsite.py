#!/usr/bin/env python3
"""Тест ротации офсайт-архивов: каталоги и чужие файлы не удаляются.

    python3 infra/backup/test_offsite.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util

spec = importlib.util.spec_from_file_location(
    'stratum_offsite', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'stratum-offsite.py'))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

DIRS = [
    {'name': 'keys', 'type': 'dir', 'created': '2026-11-29T18:41:52+00:00',
     'path': 'disk:/stratum-backups/keys'},
    {'name': 'chat', 'type': 'dir', 'created': '2026-11-29T19:39:47+00:00',
     'path': 'disk:/stratum-backups/chat'},
    {'name': 'archive', 'type': 'dir', 'created': '2026-11-29T19:58:09+00:00',
     'path': 'disk:/stratum-backups/archive'},
]
ARCHIVES = [
    {'name': 'restic-20261130-1742.tar.gz', 'type': 'file', 'created': '2026-11-30T16:46:36+00:00',
     'path': 'disk:/stratum-backups/restic-20261130-1742.tar.gz'},
    {'name': 'restic-20261201-0330.tar.gz', 'type': 'file', 'created': '2026-12-01T02:44:06+00:00',
     'path': 'disk:/stratum-backups/restic-20261201-0330.tar.gz'},
    {'name': 'restic-20261202-0330.tar.gz', 'type': 'file', 'created': '2026-12-02T02:44:06+00:00',
     'path': 'disk:/stratum-backups/restic-20261202-0330.tar.gz'},
    {'name': 'notes.txt', 'type': 'file', 'created': '2026-11-01T00:00:00+00:00',
     'path': 'disk:/stratum-backups/notes.txt'},
]

results = []


def check(name, ok, note=''):
    results.append(ok)
    print(('  ok   ' if ok else '  FAIL ') + name + (' — ' + note if note else ''))


items = DIRS + ARCHIVES

check('каталоги не попадают в ротацию', mod.archives(items) and
      all(i['type'] == 'file' for i in mod.archives(items)))
check('чужие файлы не попадают в ротацию',
      all(i['name'].startswith('restic-') for i in mod.archives(items)))

removed = mod.to_remove(items, keep=2)
check('удаляются только старые архивы сверх keep',
      [i['name'] for i in removed] == ['restic-20261130-1742.tar.gz'],
      str([i['name'] for i in removed]))
check('каталоги не удаляются никогда', not any(i['type'] == 'dir' for i in removed))

removed0 = mod.to_remove(items, keep=10)
check('при keep больше числа архивов ничего не удаляется', removed0 == [])

# Регрессия инцидента 2026-12-02: при 8 элементах и keep=7 старый код брал
# items[7:] без фильтра и удалял самый старый — каталог keys.
eight = DIRS + [i for i in ARCHIVES if i['name'].startswith('restic-')] + [
    {'name': 'restic-20261202-0330.tar.gz', 'type': 'file', 'created': '2026-12-02T02:44:06+00:00',
     'path': 'disk:/stratum-backups/restic-20261202-0330.tar.gz'},
    {'name': 'restic-20261202-2156.tar.gz', 'type': 'file', 'created': '2026-12-02T21:18:14+00:00',
     'path': 'disk:/stratum-backups/restic-20261202-2156.tar.gz'}]
legacy = sorted(eight, key=lambda i: str(i['created']), reverse=True)[7:]
check('регрессия: старый способ удалял каталог', any(i['type'] == 'dir' for i in legacy),
      str([i['name'] for i in legacy]))
check('регрессия: новый способ каталоги не трогает',
      not any(i['type'] == 'dir' for i in mod.to_remove(eight)))

failed = results.count(False)
print(f"offsite rotation: pass {len(results) - failed}, fail {failed} из {len(results)}")
sys.exit(1 if failed else 0)
