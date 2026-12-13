#!/usr/bin/env python3
"""Выгрузка локального restic-репозитория на Яндекс Диск — частями и с манифестом.

Почему не одним файлом: 2026-12-13 репозиторий вырос до 1,1 ГБ, а прошлая схема
клала в `/tmp` и в один PUT весь `tar.gz`. Большой PUT на Диск рвётся по таймауту
и не даёт сказать «дошло или нет». Теперь архив режется на части по 250 МБ,
каждая проверяется по размеру и sha256, а последним уезжает манифест: он и есть
отметка «комплект целый». Ротация считает комплекты, а не файлы.

    python3 stratum-offsite.py                 # выгрузить новый комплект и почистить старые
    python3 stratum-offsite.py --dry-run       # показать, что было бы удалено
    python3 stratum-offsite.py --verify        # проверить последний комплект на Диске
    python3 stratum-offsite.py --verify 20261213-0110
    python3 stratum-offsite.py --list          # что лежит в папке

Имена в `disk:/stratum-backups`:
    restic-ГГГГММДД-ЧЧММ.tar.gz.part-000   часть архива (по 250 МБ)
    restic-ГГГГММДД-ЧЧММ.manifest.json     манифест комплекта (пишется последним)
    restic-ГГГГММДД-ЧЧММ.tar.gz            старый однофайловый архив (12.05 → 13.12)

Каталоги `keys`, `chat`, `archive` и любые чужие файлы ротация не трогает никогда:
2026-12-02 старый код удалил `keys` с recovery-архивом, пришлось доставать из корзины.

Переменные окружения: YANDEX_TOKEN_FILE (/root/yandex-token), OFFSITE_FOLDER
(stratum-backups), OFFSITE_KEEP (7 комплектов), RESTIC_REPO (/opt/backups/restic),
OFFSITE_PART_MB (250), OFFSITE_TIMEOUT (3600 с на часть), OFFSITE_TMP (/var/tmp).
"""
import datetime
import hashlib
import json
import os
import re
import shutil
import sys
import tarfile
import urllib.parse
import urllib.request

TOKEN_FILE = os.environ.get('YANDEX_TOKEN_FILE', '/root/yandex-token')
API = 'https://cloud-api.yandex.net/v1/disk'
FOLDER = os.environ.get('OFFSITE_FOLDER', 'stratum-backups')
KEEP = int(os.environ.get('OFFSITE_KEEP', '7'))
REPO = os.environ.get('RESTIC_REPO', '/opt/backups/restic')
UPLOAD_TIMEOUT = int(os.environ.get('OFFSITE_TIMEOUT', '3600'))
PART_MB = int(os.environ.get('OFFSITE_PART_MB', '250'))
TMP_DIR = os.environ.get('OFFSITE_TMP', '/var/tmp')
RESTIC_PASS = os.environ.get('RESTIC_PASSWORD_FILE', '/root/.restic-pass')

STAMP_RE = r'(\d{8}-\d{4})'
ARCHIVE_RE = re.compile(r'^restic-' + STAMP_RE + r'\.tar\.gz$')
PART_RE = re.compile(r'^restic-' + STAMP_RE + r'\.tar\.gz\.part-(\d{3})$')
MANIFEST_RE = re.compile(r'^restic-' + STAMP_RE + r'\.manifest\.json$')
MANIFEST_FORMAT = 'stratum-offsite/2'
CHUNK = 8 * 1024 * 1024


def token():
    with open(TOKEN_FILE, encoding='utf-8') as f:
        return f.read().strip()


def call(method, url, headers=None, timeout=120):
    req = urllib.request.Request(url, method=method,
                                 headers=headers or {'Authorization': f'OAuth {token()}'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def json_call(url, timeout=120):
    return json.loads(call('GET', url, timeout=timeout))


def disk_space():
    """Сколько места на Диске: total_space/used_space из /v1/disk (байты)."""
    data = json_call(f'{API}/')
    total = int(data.get('total_space') or 0)
    used = int(data.get('used_space') or 0)
    return {'total': total, 'used': used, 'free': max(0, total - used)}


def check_space(free, need, margin=100 * 1024 * 1024):
    """Не начинать выгрузку, если на Диске не хватает места: 2026-12-13 архив
    вырос до 1,1 ГБ, а предел хранилища — 112,7 ГБ на семь комплектов."""
    if free and free < need + margin:
        raise RuntimeError(
            f'на Диске мало места: свободно {free / 1e9:.1f} ГБ, '
            f'нужно {need / 1e9:.1f} ГБ + {margin / 1e9:.1f} ГБ запаса')


def remote_path(name):
    return f'disk:/{FOLDER}/{name}'


def ensure_folder():
    """Папка должна существовать: upload в несуществующий путь даёт 409 CONFLICT."""
    try:
        call('PUT', f'{API}/resources?path=' + urllib.parse.quote(f'disk:/{FOLDER}'))
    except Exception:
        pass  # уже есть — это норма


def list_items():
    """Все элементы папки: один запрос на 200 записей (комплектов меньше)."""
    url = f'{API}/resources?limit=200&path=' + urllib.parse.quote(f'disk:/{FOLDER}')
    return json_call(url).get('_embedded', {}).get('items', [])


def stamp_of(name):
    """Время комплекта из имени файла или None для чужих файлов и каталогов."""
    for rx in (MANIFEST_RE, PART_RE, ARCHIVE_RE):
        m = rx.match(str(name))
        if m:
            return m.group(1)
    return None


def our_files(items):
    """Только файлы наших комплектов: каталоги и чужие файлы ротация не видит."""
    return [i for i in items if i.get('type') == 'file' and stamp_of(i.get('name'))]


def sets(items):
    """Комплекты: stamp → список файлов (части, манифест, старый одиночный архив)."""
    out = {}
    for item in our_files(items):
        out.setdefault(stamp_of(item.get('name')), []).append(item)
    return out


def to_remove(items, keep=None):
    """Что удалить: файлы комплектов сверх KEEP, начиная с самого старого комплекта."""
    keep = KEEP if keep is None else keep
    grouped = sets(items)
    order = sorted(grouped, reverse=True)  # «20261213-0110» сортируется как время
    drop = order[keep:]
    return [item for stamp in drop for item in grouped[stamp]]


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        while True:
            block = f.read(CHUNK)
            if not block:
                break
            digest.update(block)
    return digest.hexdigest()


class HashingWriter:
    """Файл, который считает sha256 по ходу записи: два прохода по 1 ГБ не нужны."""

    def __init__(self, raw, digest):
        self.raw = raw
        self.digest = digest

    def write(self, data):
        self.digest.update(data)
        return self.raw.write(data)

    def flush(self):
        return self.raw.flush()

    def close(self):
        return self.raw.close()


class PartReader:
    """Читает ровно `size` байт с позиции `offset`: отдаём части без копий в память."""

    def __init__(self, path, offset, size):
        self.f = open(path, 'rb')
        self.f.seek(offset)
        self.left = size

    def read(self, n=-1):
        if self.left <= 0:
            return b''
        take = self.left if n is None or n < 0 else min(n, self.left)
        data = self.f.read(take)
        self.left -= len(data)
        return data

    def close(self):
        self.f.close()


def archive_paths():
    """Где собирать архив и части: на диске, а не в tmpfs — `/tmp` бывает 4 ГБ."""
    base = os.path.join(TMP_DIR, 'offsite-build')
    os.makedirs(base, mode=0o700, exist_ok=True)
    return base


def make_archive(dest):
    """tar.gz репозитория + sha256 одним проходом. Сжатие 1: restic уже сжат."""
    digest = hashlib.sha256()
    with open(dest, 'wb') as raw:
        writer = HashingWriter(raw, digest)
        with tarfile.open(fileobj=writer, mode='w:gz', compresslevel=1) as tar:
            tar.add(REPO, arcname='restic')
        raw.flush()
        os.fsync(raw.fileno())
    return os.path.getsize(dest), digest.hexdigest()


def snapshot_summary():
    """Сколько снимков и когда последний — по файлам репозитория, без вызова restic."""
    snaps = os.path.join(REPO, 'snapshots')
    try:
        names = [n for n in os.listdir(snaps) if not n.startswith('.')]
        latest = max(os.path.getmtime(os.path.join(snaps, n)) for n in names)
        return {'snapshots': len(names),
                'latest': datetime.datetime.fromtimestamp(latest, datetime.timezone.utc)
                .isoformat().replace('+00:00', 'Z')}
    except (OSError, ValueError):
        return {'snapshots': 0, 'latest': None}


def upload_part(path, offset, size, name):
    """Одна часть: PUT по ссылке выгрузки, затем сверка размера в метаданных Диска."""
    target = f'disk:/{FOLDER}/{name}'
    info = json_call(f'{API}/resources/upload?overwrite=true&path=' + urllib.parse.quote(target))
    reader = PartReader(path, offset, size)
    try:
        req = urllib.request.Request(
            info['href'], data=reader, method='PUT',
            headers={'Content-Length': str(size), 'Content-Type': 'application/octet-stream'})
        urllib.request.urlopen(req, timeout=UPLOAD_TIMEOUT).read()
    finally:
        reader.close()
    meta = json_call(f'{API}/resources?path=' + urllib.parse.quote(target))
    if meta.get('size') != size:
        raise RuntimeError(f'{name}: Диск хранит {meta.get("size")} вместо {size}')
    return {'name': name, 'size': size}


STATE_FILE = os.environ.get("OFFSITE_STATE", "/var/lib/stratum/offsite-last")
VERIFY_FILE = os.environ.get("OFFSITE_VERIFY_STATE", "/var/lib/stratum/offsite-verify-at")


def write_state(path, payload):
    """Атомарно записать маленький JSON состояния: его читает stratum-backup.sh.

    Без файла состояния ночной push бэкапа говорит только «backup-ok», и в мониторе
    не видно, какой комплект уехал и сколько он весит.
    """
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False)
        os.replace(tmp, path)
    except OSError as exc:
        print(f"состояние не записано ({path}): {exc}", file=sys.stderr)


def upload_manifest(manifest):
    """Манифест пишется последним: пока его нет, комплект не считается целым."""
    name = manifest['manifest']
    target = f'disk:/{FOLDER}/{name}'
    body = json.dumps(manifest, ensure_ascii=False, indent=2).encode('utf-8')
    info = json_call(f'{API}/resources/upload?overwrite=true&path=' + urllib.parse.quote(target))
    req = urllib.request.Request(info['href'], data=body, method='PUT',
                                 headers={'Content-Type': 'application/json'})
    urllib.request.urlopen(req, timeout=UPLOAD_TIMEOUT).read()
    meta = json_call(f'{API}/resources?path=' + urllib.parse.quote(target))
    if meta.get('size') != len(body):
        raise RuntimeError(f'{name}: Диск хранит {meta.get("size")} вместо {len(body)}')


def delete_remote(name):
    call('DELETE', f'{API}/resources?path=' + urllib.parse.quote(remote_path(name)))


def upload_set():
    """Собрать архив, загрузить части, манифест — и только потом чистить старое."""
    ensure_folder()
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M')
    archive = f'restic-{stamp}.tar.gz'
    manifest_name = f'restic-{stamp}.manifest.json'
    build = archive_paths()
    local = os.path.join(build, archive)
    part_bytes = PART_MB * 1024 * 1024
    uploaded = []
    manifest_done = False
    try:
        size, digest = make_archive(local)
        check_space(disk_space()['free'], size)
        total_parts = max(1, -(-size // part_bytes))
        parts = []
        for index in range(total_parts):
            offset = index * part_bytes
            part_size = min(part_bytes, size - offset)
            name = f'{archive}.part-{index:03d}'
            meta = upload_part(local, offset, part_size, name)
            meta['sha256'] = _part_sha256(local, offset, part_size)
            parts.append(meta)
            uploaded.append(name)
            print(f'part {index + 1}/{total_parts}: {name} ({part_size / 1e6:.0f} MB)')

        manifest = {
            'format': MANIFEST_FORMAT,
            'created': datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z'),
            'folder': FOLDER,
            'manifest': manifest_name,
            'archive': {'name': archive, 'size': size, 'sha256': digest},
            'part_size': part_bytes,
            'parts': parts,
            'restic': snapshot_summary(),
        }
        upload_manifest(manifest)
        manifest_done = True
        write_state(STATE_FILE, {
            "set": f"restic-{stamp}",
            "parts": len(parts),
            "bytes": size,
            "at": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
        })
        space = disk_space()
        print(f'uploaded {manifest_name} ({len(parts)} частей, {size / 1e6:.0f} MB)')
        print(f"Диск: занято {space['used'] / 1e9:.2f} из {space['total'] / 1e9:.1f} ГБ, "
              f"свободно {space['free'] / 1e9:.1f} ГБ")
    except Exception:
        if not manifest_done:
            for name in uploaded:
                try:
                    delete_remote(name)
                except Exception:
                    pass
        raise
    finally:
        if os.path.exists(local):
            os.remove(local)


def _part_sha256(path, offset, size):
    digest = hashlib.sha256()
    reader = PartReader(path, offset, size)
    try:
        while True:
            block = reader.read(CHUNK)
            if not block:
                break
            digest.update(block)
    finally:
        reader.close()
    return digest.hexdigest()


def rotate(dry):
    listing = list_items()
    old = to_remove(listing)
    for item in old:
        if dry:
            print('would remove', item['name'])
            continue
        call('DELETE', f'{API}/resources?path=' + urllib.parse.quote(item['path']))
        print('removed old', item['name'])


def find_manifest(stamp=None):
    items = list_items()
    manifests = [i for i in items
                 if i.get('type') == 'file' and MANIFEST_RE.match(str(i.get('name')))]
    if stamp:
        manifests = [i for i in manifests if MANIFEST_RE.match(i['name']).group(1) == stamp]
    if not manifests:
        raise RuntimeError('манифестов не найдено' + (f' для {stamp}' if stamp else ''))
    return max(manifests, key=lambda i: i['name'])


def download(name, dest):
    target = remote_path(name)
    info = json_call(f'{API}/resources/download?path=' + urllib.parse.quote(target))
    with urllib.request.urlopen(info['href'], timeout=UPLOAD_TIMEOUT) as r, open(dest, 'wb') as f:
        shutil.copyfileobj(r, f, CHUNK)
    return os.path.getsize(dest)


def download_bytes(name):
    """Содержимое файла с Диска: /resources/download отдаёт ссылку, не сам файл."""
    info = json_call(f'{API}/resources/download?path=' + urllib.parse.quote(remote_path(name)))
    with urllib.request.urlopen(info['href'], timeout=120) as r:
        return r.read()


def verify(stamp=None):
    """Проверка комплекта с Диска: суммы, tar, restic по выборочно распакованному репо."""
    meta = find_manifest(stamp)
    manifest = json.loads(download_bytes(meta['name']))
    if manifest.get('format') != MANIFEST_FORMAT:
        raise RuntimeError(f"неизвестный формат манифеста: {manifest.get('format')}")
    work = os.path.join(TMP_DIR, 'offsite-verify')
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work, mode=0o700)
    archive = os.path.join(work, manifest['archive']['name'])
    try:
        digest = hashlib.sha256()
        with open(archive, 'wb') as out:
            for part in manifest['parts']:
                got = download(part['name'], os.path.join(work, part['name']))
                if got != part['size']:
                    raise RuntimeError(f"{part['name']}: {got} вместо {part['size']}")
                if sha256_file(os.path.join(work, part['name'])) != part['sha256']:
                    raise RuntimeError(f"{part['name']}: sha256 не сходится")
                with open(os.path.join(work, part['name']), 'rb') as src:
                    while True:
                        block = src.read(CHUNK)
                        if not block:
                            break
                        digest.update(block)
                        out.write(block)
                os.remove(os.path.join(work, part['name']))
        size = os.path.getsize(archive)
        if size != manifest['archive']['size'] or digest.hexdigest() != manifest['archive']['sha256']:
            raise RuntimeError('собранный архив не совпал с манифестом')
        print(f"архив собран: {size / 1e6:.0f} MB, sha256 сходится")

        # tar хранит путь restic/…, поэтому распаковываем в work, а репозиторий — work/restic.
        repo = os.path.join(work, 'restic')
        need = ('restic/config', 'restic/keys', 'restic/snapshots', 'restic/index')
        with tarfile.open(archive, 'r:gz') as tar:
            names = tar.getnames()
            missing = [n for n in need if n not in names]
            if missing:
                raise RuntimeError('в архиве нет: ' + ', '.join(missing))
            for member in tar.getmembers():
                if any(member.name == n or member.name.startswith(n + '/') for n in need):
                    tar.extract(member, work, filter='data')
        print('tar.gz открывается, конфиг и индекс на месте')

        env = dict(os.environ, RESTIC_PASSWORD_FILE=RESTIC_PASS)
        import subprocess
        out = subprocess.run(['restic', '-r', repo, 'snapshots', '--json'],
                             capture_output=True, text=True, env=env, timeout=600)
        if out.returncode != 0:
            raise RuntimeError('restic не открыл репозиторий: ' + out.stderr.strip()[:200])
        snaps = json.loads(out.stdout or '[]')
        print(f'restic видит снимков: {len(snaps)}')
    finally:
        shutil.rmtree(work, ignore_errors=True)


def main():
    args = sys.argv[1:]
    if '--list' in args:
        for item in sorted(list_items(), key=lambda i: str(i.get('name'))):
            print(item.get('type'), item.get('name'), item.get('size'))
        space = disk_space()
        print(f"Диск: занято {space['used'] / 1e9:.2f} из {space['total'] / 1e9:.1f} ГБ, "
              f"свободно {space['free'] / 1e9:.1f} ГБ")
        return
    if '--verify' in args:
        idx = args.index('--verify')
        stamp = args[idx + 1] if len(args) > idx + 1 and not args[idx + 1].startswith('-') else None
        verify(stamp)
        write_state(VERIFY_FILE, {
            "at": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
            "stamp": stamp,
        })
        return
    if '--dry-run' in args:
        rotate(dry=True)
        return
    upload_set()
    rotate(dry=False)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:  # noqa: BLE001 — сообщение короткое, без трейса в журнал
        print('offsite failed:', type(exc).__name__, exc, file=sys.stderr)
        sys.exit(1)
