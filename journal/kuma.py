#!/usr/bin/env python3
"""Снимок публичного статуса Kuma для шапки журнала.

Берём только то, что и так опубликовано на статус-странице: сколько сервисов
в норме и когда последний раз успешно отработала внешняя копия бэкапа.
Никаких токенов, адресов мониторов, хостов и внутренних деталей в снимок не
попадает — журнал показывает числа, а не топологию.

Выход: `journal/kuma.json` (в git не хранится). `build.py` рисует из него
строки в «технических данных», а `dist/status-kuma.json` — публичный снимок,
который страница перечитывает в браузере.

Публичный API Kuma не отдаёт CORS-заголовки, поэтому браузер не может звать
его напрямую: снимок делается на сборке (00:00 и 12:00 МСК). Если Kuma
недоступна, снимок честно помечается `available: false` — шапка покажет
«нет данных», а не зелёное.

    python3 kuma.py            # обновить снимок
    python3 kuma.py --quiet    # без вывода
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

JOURNAL = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(JOURNAL, 'kuma.json')
PUBLIC = os.environ.get('KUMA_PUBLIC', 'https://status.offlinenet.io').rstrip('/')
SLUG = os.environ.get('KUMA_SLUG', 'stratum')
TIMEOUT = int(os.environ.get('KUMA_TIMEOUT', '20'))
MSK = timezone(timedelta(hours=3))
UP, DOWN, PENDING, MAINTENANCE = 1, 0, 2, 3
BACKUP_HINTS = ('restic', 'backup', 'бэкап')


def iso(ts):
    return datetime.fromtimestamp(ts, MSK).isoformat(timespec='seconds')


def fetch(path):
    req = urllib.request.Request(PUBLIC + path, headers={'User-Agent': 'stratum-journal/1.0'})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.loads(r.read().decode('utf-8'))


def monitor_names(page):
    """{id: name} из публичной статус-страницы. Имена наружу не отдаём."""
    out = {}
    for group in page.get('publicGroupList') or []:
        for mon in group.get('monitorList') or []:
            if isinstance(mon.get('id'), int):
                out[mon['id']] = str(mon.get('name') or '')
    return out


def last_beat(beats):
    return beats[-1] if beats else None


def find_backup(names, beats):
    """Последняя успешная отметка push-монитора бэкапа. Без имени — unknown."""
    for mon_id, name in names.items():
        low = name.lower()
        if not any(h in low for h in BACKUP_HINTS):
            continue
        items = beats.get(str(mon_id)) or []
        last = last_beat(items)
        if not last:
            return {'state': 'unknown'}
        last_up = next((b for b in reversed(items) if b.get('status') == UP), None)
        out = {
            'state': {UP: 'up', DOWN: 'down', PENDING: 'pending',
                      MAINTENANCE: 'maintenance'}.get(last.get('status'), 'unknown'),
            'last_check': str(last.get('time') or ''),
        }
        if last_up:
            out['last_up'] = str(last_up.get('time') or '')
            try:
                stamp = datetime.strptime(out['last_up'], '%Y-%m-%d %H:%M:%S.%f')
                # Kuma пишет время в UTC и без пояса.
                out['age_sec'] = max(0, int(time.time() - stamp.replace(tzinfo=timezone.utc).timestamp()))
            except ValueError:
                out.pop('last_up')
        return out
    return {'state': 'unknown'}


def main():
    quiet = '--quiet' in sys.argv
    now = time.time()
    snap = {
        'generated_at': iso(now),
        'source': 'kuma-public',
        'available': False,
        'services': {'total': 0, 'up': 0, 'down': 0, 'pending': 0},
        'backup': {'state': 'unknown'},
    }
    try:
        page = fetch(f'/api/status-page/{SLUG}')
        beats = fetch(f'/api/status-page/heartbeat/{SLUG}').get('heartbeatList') or {}
    except (urllib.error.URLError, OSError, ValueError) as exc:
        snap['error'] = type(exc).__name__
        write(snap)
        if not quiet:
            print(f'kuma: unavailable ({type(exc).__name__})', file=sys.stderr)
        return 0

    names = monitor_names(page)
    counts = {'total': len(names), 'up': 0, 'down': 0, 'pending': 0}
    for mon_id in names:
        last = last_beat(beats.get(str(mon_id)) or [])
        state = (last or {}).get('status')
        if state == UP:
            counts['up'] += 1
        elif state == DOWN:
            counts['down'] += 1
        else:
            counts['pending'] += 1
    snap.update({'available': True, 'services': counts, 'backup': find_backup(names, beats)})
    write(snap)
    if not quiet:
        print('kuma:', json.dumps({k: snap[k] for k in ('services', 'backup')}, ensure_ascii=False))
    return 0


def write(snap):
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(snap, f, ensure_ascii=False, indent=2)
        f.write('\n')


if __name__ == '__main__':
    sys.exit(main())
