#!/usr/bin/env python3
"""Статусы systemd-таймеров для страницы «Задачи» портала.

Читает docs/tasks/registry.json (задачи вида `host` с полем `unit`), спрашивает
systemd о последнем запуске и результате сервиса и пишет
docs/tasks/host-status.json. Запускается таймером tasks-status.timer на хосте.

Запуск вручную (на хосте):
    python3 /srv/stratum/volume/infra/tasks/tasks-status.py
"""
import json
import os
import subprocess
import sys
from datetime import datetime, timezone

REGISTRY = os.environ.get('TASKS_REGISTRY', '/srv/stratum/volume/docs/tasks/registry.json')
# С 13.12 путь — .cache: файл пишет хост-таймер, а git его не видит, и /workspace
# больше не грязный из-за снимка (долг P2 12.12).
OUT = os.environ.get('TASKS_HOST_STATUS', '/srv/stratum/volume/.cache/host-status.json')


def run(args):
    return subprocess.run(args, capture_output=True, text=True, timeout=20)


def last_trigger(unit):
    """Последний запуск таймера в ISO 8601 UTC или None."""
    res = run(['systemctl', 'show', unit, '-p', 'LastTriggerUSec', '--timestamp=unix', '--value'])
    value = (res.stdout or '').strip()
    if not value or value in ('n/a', '0'):
        return None
    try:
        ts = int(value.lstrip('@'))
    except ValueError:
        return None
    if ts <= 0:
        return None
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def unit_status(unit):
    """ok, если сервис таймера не в failed; иначе fail."""
    service = unit[:-len('.timer')] + '.service' if unit.endswith('.timer') else unit
    res = run(['systemctl', 'is-failed', service])
    return 'fail' if (res.stdout or '').strip() == 'failed' else 'ok'


def main():
    try:
        with open(REGISTRY, encoding='utf-8') as fh:
            registry = json.load(fh)
    except OSError as exc:
        print(f'tasks-status: нет реестра {REGISTRY}: {exc}', file=sys.stderr)
        return 2

    units = [t.get('unit') for t in registry.get('tasks', []) if t.get('kind') == 'host' and t.get('unit')]
    if not units:
        print('tasks-status: в реестре нет задач вида host', file=sys.stderr)
        return 2

    if run(['systemctl', '--version']).returncode != 0:
        print('tasks-status: systemctl недоступен', file=sys.stderr)
        return 2

    status = {}
    for unit in units:
        status[unit] = {'lastRun': last_trigger(unit), 'status': unit_status(unit)}

    tmp = OUT + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        json.dump(status, fh, ensure_ascii=False, indent=2, sort_keys=True)
        fh.write('\n')
    os.replace(tmp, OUT)
    print(f'tasks-status: записано {OUT} ({len(status)} таймеров)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
