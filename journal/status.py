#!/usr/bin/env python3
"""Снимок состояния проекта для шапки журнала.

Собирает то, что можно проверить, а не вспомнить: день проекта, версии бота и
агента, аптайм сервера, число записей. Пишет `status.json` рядом с собой;
`build.py` показывает его в шапке всех страниц.

Запускать на сервере, где есть docker и /proc (на stratum — через sudo):

    sudo python3 status.py

Если docker недоступен, версии просто не попадут в снимок — шапка покажет то,
что осталось. Число посещений появится здесь, когда у журнала будет счётчик.
"""
import json, os, re, subprocess
from datetime import date, datetime, timedelta, timezone

JOURNAL = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(JOURNAL, 'status.json')
START = date(2026, 11, 29)
MSK = timezone(timedelta(hours=3))


def run(cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=15).stdout.strip()
    except Exception:
        return ''


def docker(*args):
    cmd = ['docker'] if os.geteuid() == 0 else ['sudo', 'docker']
    return run(cmd + list(args))


def bot_version():
    """Версия моста из его собственного /health — то, что реально работает."""
    out = docker('exec', 'tgbridge', 'node', '-e',
                 'fetch("http://127.0.0.1:8098/health").then(r=>r.text()).then(t=>console.log(t))')
    m = re.search(r'"version"\s*:\s*"([^"]+)"', out)
    return m.group(1) if m else ''


def agent_version():
    """Тег образа контейнера dsh: stratum/dsh:0.2.2-rc.5-pwm -> 0.2.2-rc.5."""
    image = docker('inspect', 'dsh', '--format', '{{.Config.Image}}')
    if ':' not in image:
        return ''
    tag = image.rsplit(':', 1)[1]
    return tag[:-4] if tag.endswith('-pwm') else tag


def uptime_sec():
    try:
        return int(float(open('/proc/uptime', encoding='utf-8').read().split()[0]))
    except Exception:
        return None


def main():
    now = datetime.now(MSK)
    entries = [n for n in os.listdir(os.path.join(JOURNAL, 'entries')) if n.endswith('.md')]
    data = {
        'generated_at': now.isoformat(timespec='minutes'),
        'day': (now.date() - START).days + 1,
        'entries': len(entries),
        'bot': bot_version(),
        'agent': agent_version(),
        'uptime_sec': uptime_sec(),
        'visits': None,
    }
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print('status:', json.dumps(data, ensure_ascii=False))


if __name__ == '__main__':
    main()
