#!/usr/bin/env python3
"""Тест «Свежести бэкапа»: max() по снимкам, порог 36 ч и push в Kuma.

    python3 infra/backup/test_freshness.py

Сеть не нужна: restic и curl подменены фальшивыми бинарями, которые пишут
аргументы в файл. Проверяется ровно то, что видно в Kuma: status=up|down и msg.
"""
import datetime
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, 'backup-freshness.sh')

results = []


def check(name, ok, note=''):
    results.append(ok)
    print(('  ok   ' if ok else '  FAIL ') + name + (' — ' + note if note else ''))


def iso(hours_ago):
    moment = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=hours_ago)
    return moment.isoformat()


def snapshot(hours_ago):
    return {'time': iso(hours_ago), 'id': 'x'}


def run_case(snapshots, limit=36, with_url=True):
    """Один прогон скрипта на подставленных restic/curl. Возвращает (код, вывод, лог curl)."""
    work = tempfile.mkdtemp(prefix='freshness-')
    url_file = os.path.join(work, 'push-url')
    if with_url:
        with open(url_file, 'w', encoding='utf-8') as f:
            f.write('https://kuma.example/api/push/token\n')
    pass_file = os.path.join(work, 'restic-pass')
    with open(pass_file, 'w', encoding='utf-8') as f:
        f.write('pass\n')
    fixture = os.path.join(work, 'snapshots.json')
    with open(fixture, 'w', encoding='utf-8') as f:
        json.dump(snapshots, f)
    curl_log = os.path.join(work, 'curl.log')

    restic_bin = os.path.join(work, 'restic')
    with open(restic_bin, 'w', encoding='utf-8') as f:
        f.write('#!/bin/sh\ncat "$FIXTURE"\n')
    curl_bin = os.path.join(work, 'curl')
    with open(curl_bin, 'w', encoding='utf-8') as f:
        f.write('#!/bin/sh\nprintf "%s\\n" "$*" >> "$CURL_LOG"\nexit 0\n')
    os.chmod(restic_bin, 0o755)
    os.chmod(curl_bin, 0o755)

    env = dict(os.environ)
    env.update({
        'KUMA_FRESHNESS_FILE': url_file,
        'RESTIC_PASSWORD_FILE': pass_file,
        'RESTIC_REPO': os.path.join(work, 'repo'),
        'RESTIC_BIN': restic_bin,
        'CURL_BIN': curl_bin,
        'FIXTURE': fixture,
        'CURL_LOG': curl_log,
        'FRESH_LIMIT_HOURS': str(limit),
    })
    proc = subprocess.run(['sh', SCRIPT], capture_output=True, text=True, env=env, timeout=60)
    log = ''
    if os.path.exists(curl_log):
        with open(curl_log, encoding='utf-8') as f:
            log = f.read()
    return proc.returncode, (proc.stdout + proc.stderr).strip(), log


code, out, log = run_case([snapshot(1), snapshot(2)])
check('свежий снимок → up', code == 0 and out.startswith('up:'), out)
check('в Kuma ушёл status=up и age', 'status=up' in log and 'age-1h' in log, log.strip())

code, out, log = run_case([snapshot(100)])
check('старый снимок → down', code == 0 and out.startswith('down:'), out)
check('в Kuma ушёл status=down', 'status=down' in log, log.strip())

# max(): первый в списке старый, последний свежий. Реализация «взять d[0]» упала бы сюда.
old_first = [snapshot(100), snapshot(2)]
check('в фикстуре первый снимок действительно старый',
      old_first[0]['time'] < old_first[1]['time'])
code, out, log = run_case(old_first)
check('max() берёт самый новый снимок, а не первый в списке',
      out.startswith('up:') and '2 ч назад' in out and 'age-2h' in log, out + ' | ' + log.strip())

code, out, log = run_case([])
check('снимков нет → down no-snapshots', 'status=down' in log and 'no-snapshots' in log, log.strip())

code, out, _ = run_case([snapshot(1)], with_url=False)
check('нет push-URL → код 1 и понятное сообщение', code == 1 and 'нечего пушить' in out, out)

code, out, _ = run_case([snapshot(35)], limit=36)
check('35 ч при лимите 36 → up', out.startswith('up:'), out)

code, out, _ = run_case([snapshot(37)], limit=36)
check('37 ч при лимите 36 → down', out.startswith('down:'), out)

failed = results.count(False)
print(f"freshness: pass {len(results) - failed}, fail {failed} из {len(results)}")
sys.exit(1 if failed else 0)
