#!/usr/bin/env python3
"""Тест offsite-выгрузки: части, манифест и ротация комплектов.

    python3 infra/backup/test_offsite.py

Сеть и токен не нужны: проверяются чистые функции и срезы файла по манифесту.
"""
import hashlib
import json
import importlib.util
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    'stratum_offsite', os.path.join(HERE, 'stratum-offsite.py'))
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
LEGACY = [
    {'name': 'restic-20261130-1742.tar.gz', 'type': 'file', 'created': '2026-11-30T16:46:36+00:00',
     'path': 'disk:/stratum-backups/restic-20261130-1742.tar.gz'},
    {'name': 'restic-20261201-0330.tar.gz', 'type': 'file', 'created': '2026-12-01T02:44:06+00:00',
     'path': 'disk:/stratum-backups/restic-20261201-0330.tar.gz'},
    {'name': 'restic-20261202-0330.tar.gz', 'type': 'file', 'created': '2026-12-02T02:44:06+00:00',
     'path': 'disk:/stratum-backups/restic-20261202-0330.tar.gz'},
    {'name': 'notes.txt', 'type': 'file', 'created': '2026-11-01T00:00:00+00:00',
     'path': 'disk:/stratum-backups/notes.txt'},
]
PARTS = [
    {'name': 'restic-20261213-0110.tar.gz.part-000', 'type': 'file',
     'created': '2026-12-13T01:10:00+00:00',
     'path': 'disk:/stratum-backups/restic-20261213-0110.tar.gz.part-000'},
    {'name': 'restic-20261213-0110.tar.gz.part-001', 'type': 'file',
     'created': '2026-12-13T01:11:00+00:00',
     'path': 'disk:/stratum-backups/restic-20261213-0110.tar.gz.part-001'},
    {'name': 'restic-20261213-0110.manifest.json', 'type': 'file',
     'created': '2026-12-13T01:12:00+00:00',
     'path': 'disk:/stratum-backups/restic-20261213-0110.manifest.json'},
]

results = []


def check(name, ok, note=''):
    results.append(ok)
    print(('  ok   ' if ok else '  FAIL ') + name + (' — ' + note if note else ''))


# --- имена и группировка ---------------------------------------------------
check('время комплекта читается из части, манифеста и старого архива',
      [mod.stamp_of('restic-20261213-0110.tar.gz.part-003'),
       mod.stamp_of('restic-20261213-0110.manifest.json'),
       mod.stamp_of('restic-20261213-0110.tar.gz')] ==
      ['20261213-0110', '20261213-0110', '20261213-0110'])
check('чужое имя не считается нашим',
      mod.stamp_of('notes.txt') is None and mod.stamp_of('restic-2026.tar.gz') is None)
check('формат манифеста версионирован', mod.MANIFEST_FORMAT == 'stratum-offsite/2')

items = DIRS + LEGACY + PARTS
check('каталоги не попадают в наши файлы',
      all(i['type'] == 'file' for i in mod.our_files(items)))
check('чужие файлы не попадают в наши файлы',
      all(i['name'].startswith('restic-') for i in mod.our_files(items)))
grouped = mod.sets(items)
check('комплект — один ключ на stamp, части и манифест вместе',
      set(grouped) == {'20261130-1742', '20261201-0330', '20261202-0330', '20261213-0110'}
      and len(grouped['20261213-0110']) == 3,
      str({k: len(v) for k, v in grouped.items()}))

# --- ротация ---------------------------------------------------------------
removed = mod.to_remove(items, keep=2)
check('удаляются только комплекты сверх keep',
      sorted(i['name'] for i in removed) ==
      ['restic-20261130-1742.tar.gz', 'restic-20261201-0330.tar.gz'],
      str(sorted(i['name'] for i in removed)))
check('каталоги не удаляются никогда', not any(i['type'] == 'dir' for i in removed))
check('чужие файлы не удаляются', all(i['name'].startswith('restic-') for i in removed))
check('при keep больше числа комплектов ничего не удаляется',
      mod.to_remove(items, keep=10) == [])

# Формат «частей и манифеста» — один комплект: части уходят вместе с манифестом.
one = mod.to_remove(DIRS + PARTS, keep=0)
check('комплект удаляется целиком: две части и манифест',
      sorted(i['name'] for i in one) == sorted(i['name'] for i in PARTS),
      str(len(one)))

# Регрессия инцидента 2026-12-02: при 8 элементах и keep=7 старый код брал
# items[7:] без фильтра и удалял самый старый — каталог keys.
eight = DIRS + PARTS + [
    {'name': f'restic-2026121{n}-0330.tar.gz', 'type': 'file',
     'created': f'2026-12-1{n}T02:44:06+00:00',
     'path': f'disk:/stratum-backups/restic-2026121{n}-0330.tar.gz'}
    for n in range(1, 7)]
legacy_way = sorted(eight, key=lambda i: str(i['created']), reverse=True)[7:]
check('регрессия: старый способ удалял каталог', any(i['type'] == 'dir' for i in legacy_way),
      str([i['name'] for i in legacy_way]))
check('регрессия: новый способ каталоги не трогает',
      not any(i['type'] == 'dir' for i in mod.to_remove(eight)))

# --- срезы файла -----------------------------------------------------------
with tempfile.TemporaryDirectory() as tmp:
    path = os.path.join(tmp, 'archive.bin')
    payload = bytes(range(256)) * 4  # 1024 байта
    with open(path, 'wb') as f:
        f.write(payload)
    reader = mod.PartReader(path, 100, 300)
    try:
        piece = b''.join(iter(lambda: reader.read(7), b''))
    finally:
        reader.close()
    check('PartReader отдаёт ровно свой срез', piece == payload[100:400],
          f'{len(piece)} байт')
    check('sha256 части считается по срезу, а не по всему файлу',
          mod._part_sha256(path, 100, 300) == hashlib.sha256(payload[100:400]).hexdigest())
    check('sha256 файла целиком', mod.sha256_file(path) == hashlib.sha256(payload).hexdigest())

# --- место на Диске ---------------------------------------------------------
GB = 1024 ** 3
ok_space = True
try:
    mod.check_space(10 * GB, 1.1 * GB)
except Exception:
    ok_space = False
check('места хватает — проверка проходит', ok_space)

raised = False
try:
    mod.check_space(1.0 * GB, 1.1 * GB)
except RuntimeError as exc:
    raised = 'мало места' in str(exc)
check('места не хватает — отказ с понятным текстом', raised)

check('запас 100 МБ учитывается', mod.check_space(1.2 * GB, 1.1 * GB) is None)
check('неизвестный объём (0) не блокирует выгрузку', mod.check_space(0, 5 * GB) is None)

# --- состояние последнего комплекта ---------------------------------------
state_path = os.path.join(tempfile.mkdtemp(), "offsite-last")
mod.write_state(state_path, {"set": "restic-20261213-0330", "parts": 5, "bytes": 1239})
with open(state_path, encoding="utf-8") as fh:
    state = json.load(fh)
check('состояние последнего комплекта пишется атомарно',
      state["set"] == "restic-20261213-0330" and state["parts"] == 5
      and not os.path.exists(state_path + ".tmp"))

mod.write_state(state_path, {"set": "restic-20261213-0500", "parts": 5, "bytes": 1240})
with open(state_path, encoding="utf-8") as fh:
    state = json.load(fh)
check('повторная запись состояния перезаписывает его',
      state["set"] == "restic-20261213-0500")

mod.write_state("/proc/nonexistent/state", {"set": "x"})
check('недоступный путь состояния не роняет бэкап', True)

failed = results.count(False)
print(f"offsite: pass {len(results) - failed}, fail {failed} из {len(results)}")
sys.exit(1 if failed else 0)
