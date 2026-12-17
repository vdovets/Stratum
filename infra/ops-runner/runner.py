#!/usr/bin/env python3
"""ops-runner: локальный сервис только для чтения состояния хоста.
Никаких команд из запроса: клиент выбирает имя действия из белого списка."""
import hmac, json, os, re, subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN_FILES = tuple(p for p in os.environ.get(
    'OPS_RUNNER_TOKEN_FILES', '/opt/ops-runner/token:/opt/ops-runner/test-token').split(':') if p)


def load_tokens():
    """Читает токены из файлов; отсутствующий тестовый токен не ломает сервис."""
    tokens = []
    for path in TOKEN_FILES:
        try:
            with open(path, encoding='utf-8') as f:
                value = f.read().strip()
        except FileNotFoundError:
            continue
        if value:
            tokens.append(value)
    return tokens


TOKENS = load_tokens()
RESTIC_ENV = {**os.environ, 'RESTIC_PASSWORD_FILE': '/root/.restic-pass',
              'RESTIC_REPOSITORY': '/opt/backups/restic'}


def run(argv, env=None, timeout=25):
    """Возвращает (код, stdout, stderr) раздельно: JSON парсим только из stdout."""
    try:
        p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout,
                           env=env or os.environ)
        return p.returncode, (p.stdout or ''), (p.stderr or '')
    except Exception as e:
        return 1, '', f'{type(e).__name__}: {e}'


def backup_status():
    code, out, err = run(['restic', 'snapshots', '--json'], env=RESTIC_ENV)
    lines = []
    if code != 0:
        lines.append('❌ restic: ' + (err or out).strip()[:300])
    else:
        try:
            snaps = json.loads(out or '[]')
        except Exception:
            snaps = []
        if not snaps:
            lines.append('❌ снапшотов нет')
        else:
            last = snaps[-1]
            lines.append(f'📦 снапшотов: {len(snaps)}')
            lines.append(f'🕒 последний: {last.get("time", "?")} ({last.get("hostname", "?")})')
            lines.append(f'🏷 теги: {", ".join(last.get("tags") or []) or "—"}')
    code, out, err = run(['systemctl', 'list-timers', 'stratum-backup.timer',
                     '--no-pager', '--output=json'])
    if code == 0:
        try:
            timers = json.loads(out or '[]')
            if timers:
                t = timers[0]
                raw = t.get('next') or 0
                try:
                    import datetime
                    ts = datetime.datetime.fromtimestamp(int(raw) / 1e6)
                    when = ts.strftime('%Y-%m-%d %H:%M')
                except Exception:
                    when = str(raw)
                lines.append(f'⏰ следующий запуск: {when}')
        except Exception:
            pass
    code, out, err = run(['systemctl', 'show', 'stratum-backup.service',
                     '-p', 'ExecMainStatus', '-p', 'ExecMainExitTimestamp'])
    if code == 0:
        vals = dict(l.split('=', 1) for l in out.strip().split('\n') if '=' in l)
        lines.append(f'✅ последний запуск: код {vals.get("ExecMainStatus", "?")}, '
                     f'{vals.get("ExecMainExitTimestamp", "—")}')
    code, out, err = run(['du', '-sh', '/opt/backups/restic'])
    if code == 0:
        lines.append('💾 репозиторий: ' + out.strip().split('\t')[0])
    code, out, err = run(['df', '-h', '/'], timeout=10)
    if code == 0:
        lines.append('🖥 диск: ' + out.strip().split('\n')[-1])
    return '\n'.join(lines)


def docker_ps():
    code, out, err = run(['docker', 'ps', '--format', '{{.Names}}\t{{.Status}}'])
    if code != 0:
        return '❌ docker: ' + (err or out).strip()[:300]
    rows = [l for l in out.strip().split('\n') if l]
    bad = [r for r in rows if 'unhealthy' in r or 'Restarting' in r or 'Exited' in r]
    head = f'Контейнеров: {len(rows)}'
    return head + ('\n⚠️ проблемы:\n' + '\n'.join(bad) if bad else '\n✅ все запущены')


def resources():
    """Здоровье сервера: нагрузка, память, диск, аптайм."""
    import os, shutil, time
    load1, load5, load15 = os.getloadavg()
    mem = {}
    for line in open('/proc/meminfo'):
        k, v = line.split(':', 1)
        mem[k] = int(v.strip().split()[0])
    total = mem['MemTotal'] / 1024 / 1024
    avail = mem.get('MemAvailable', 0) / 1024 / 1024
    used_pct = (1 - avail / total) * 100 if total else 0
    du = shutil.disk_usage('/')
    up = float(open('/proc/uptime').read().split()[0])
    days, rem = divmod(int(up), 86400)
    hours = rem // 3600
    cpu = os.cpu_count() or 1
    return (f"CPU: {load1:.2f} / {load5:.2f} / {load15:.2f} (ядер {cpu})\n"
            f"Память: {total - avail:.1f} из {total:.1f} ГБ ({used_pct:.0f}%)\n"
            f"Диск: {du.used/2**30:.0f} из {du.total/2**30:.0f} ГБ ({(du.used/du.total)*100:.0f}%)\n"
            f"Аптайм: {days}д {hours}ч")


SECRET_SHAPES = [
    (re.compile(r'api/push/[A-Za-z0-9_-]+'), 'api/push/<redacted>'),
    (re.compile(r'Bearer\s+[A-Za-z0-9._~+/=-]{8,}'), 'Bearer <redacted>'),
    (re.compile(r'([?&]token=)[^\s&"\']+'), r'\1<redacted>'),
]


def redact(text):
    """Грубая маска на случай, если в журнал попал токен."""
    for pattern, repl in SECRET_SHAPES:
        text = pattern.sub(repl, text)
    return text


def backup_log():
    """Хвост журнала ночного бэкапа: нужен, когда прогон вышел с ошибкой.

    Читает только два юнита и только последние строки: ни аргументов, ни путей.
    """
    code, out, err = run(['journalctl', '-u', 'stratum-backup.service',
                          '-u', 'stratum-backup.timer',
                          '-n', '60', '--no-pager', '--output=short-iso'], timeout=20)
    if code != 0:
        return '❌ journalctl: ' + (err or out).strip()[:300]
    text = (out or '').strip()
    if not text:
        return 'журнал пуст'
    return redact(text[-6000:])

ACTIONS = {
    'backup_status': backup_status,
    'docker_ps': docker_ps,
    'resources': resources,
    'backup_log': backup_log,
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health':
            return self._json(200, {'ok': True})
        self._json(404, {'ok': False})

    def do_POST(self):
        auth = self.headers.get('Authorization', '')
        if not any(hmac.compare_digest(auth, f'Bearer {token}') for token in TOKENS):
            return self._json(403, {'ok': False, 'error': 'forbidden'})
        if not self.path.startswith('/run/'):
            return self._json(404, {'ok': False})
        name = self.path[len('/run/'):]
        fn = ACTIONS.get(name)
        if fn is None:
            return self._json(404, {'ok': False, 'error': 'unknown action'})
        try:
            text = fn()
        except Exception as e:
            return self._json(500, {'ok': False, 'error': f'{type(e).__name__}: {e}'})
        self._json(200, {'ok': True, 'text': text})


if __name__ == '__main__':
    srv = ThreadingHTTPServer(('172.20.0.1', 8099), Handler)
    print('ops-runner: listening on 172.20.0.1:8099', flush=True)
    srv.serve_forever()
