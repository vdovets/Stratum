#!/usr/bin/env python3
"""Снимок состояния проекта для шапки журнала.

Собирает то, что можно проверить, а не вспомнить: день проекта, версии бота и
агента, аптайм сервера, число записей, тесты, бэкап и дни без инцидентов.
Пишет `status.json` рядом с собой; `build.py` показывает его в шапке.

Запускать на сервере, где есть docker, systemd и /proc (на stratum — через sudo):

    sudo python3 status.py

Если чего-то нет, поле просто не попадает в снимок — шапка покажет то, что есть.
"""
import json, os, re, subprocess
from datetime import date, datetime, timedelta, timezone

JOURNAL = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(JOURNAL)
OUT = os.path.join(JOURNAL, 'status.json')
START = date(2026, 11, 29)
MSK = timezone(timedelta(hours=3))


def run(cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=15).stdout.strip()
    except Exception:
        return ''


def as_root(cmd):
    return cmd if os.geteuid() == 0 else ['sudo'] + cmd


def docker(*args):
    return run(as_root(['docker']) + list(args))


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


def tests():
    try:
        text = open(os.path.join(REPO, 'projects/tgbridge/CONTEXT.md'), encoding='utf-8').read()
    except OSError:
        return ''
    m = re.search(r'Тесты\s*[—-]\s*(\d+)\s*/\s*(\d+)', text)
    return f'{m.group(1)}/{m.group(2)}' if m else ''


def releases():
    try:
        text = open(os.path.join(REPO, 'projects/tgbridge/CHANGELOG.md'), encoding='utf-8').read()
    except OSError:
        return None
    return len(re.findall(r'^## \[\d+\.\d+\.\d+\]', text, re.M))


def backup_age_sec(now):
    raw = run(as_root(['systemctl', 'show', 'stratum-backup.service',
                       '-p', 'ExecMainStartTimestamp', '--value']))
    if not raw:
        return None
    try:
        stamp = int(run(['date', '-d', raw, '+%s']))
        return max(0, int(now.timestamp()) - stamp)
    except (TypeError, ValueError):
        return None


def incidents(now):
    try:
        data = json.load(open(os.path.join(JOURNAL, 'incidents.json'), encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    out = {'total': data.get('total')}
    try:
        last = date.fromisoformat(data['last_incident'])
        out['last'] = last.isoformat()
        out['days'] = (now.date() - last).days
    except (KeyError, ValueError):
        pass
    return out


def main():
    now = datetime.now(MSK)
    entries = [n for n in os.listdir(os.path.join(JOURNAL, 'entries')) if n.endswith('.md')]
    inc = incidents(now)
    data = {
        'generated_at': now.isoformat(timespec='minutes'),
        'day': (now.date() - START).days + 1,
        'entries': len(entries),
        'bot': bot_version(),
        'agent': agent_version(),
        'uptime_sec': uptime_sec(),
        'tests': tests(),
        'releases': releases(),
        'backup_age_sec': backup_age_sec(now),
        'incident_free_days': inc.get('days'),
        'incidents_total': inc.get('total'),
    }
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print('status:', json.dumps(data, ensure_ascii=False))


if __name__ == '__main__':
    main()
