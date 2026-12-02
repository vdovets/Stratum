#!/usr/bin/env python3
"""Счётчик посещений журнала: уникальные визиты, страны, карта.

Один процесс без внешних зависимостей: SQLite + GeoIP по CSV от DB-IP Lite.
Никаких cookie и сырых IP: посетитель — это sha256(соль + IP + User-Agent),
страна считается по IP и хранится только двухбуквенным кодом.

API:
  POST /hit    {"page": "...", "tz": "...", "lang": "ru"} -> {"ok": true, "total": N, "today": M}
  GET  /stats  -> {"total": N, "today": M, "countries": {"RU": 3, ...}, "today_countries": {...}}
  GET  /health -> {"ok": true, "geo": true, "ranges": N}

Порт 8080. Соль — в /run/secrets/counter-salt (или COUNTER_SALT). База — /data/counter.db,
GeoIP — /data/geoip.csv. День считается по Москве.
"""
import bisect
import hashlib
import ipaddress
import json
import os
import re
import sqlite3
import sys
import threading
from array import array
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get('PORT', '8080'))
DB_PATH = os.environ.get('DB_PATH', '/data/counter.db')
GEO_PATH = os.environ.get('GEOIP_CSV', '/data/geoip.csv')
SALT_FILE = os.environ.get('SALT_FILE', '/run/secrets/counter-salt')
ALLOWED_ORIGIN = os.environ.get('ALLOWED_ORIGIN', '*')
MSK = timezone(timedelta(hours=3))
BOT_RE = re.compile(
    r'bot|crawl|spider|slurp|preview|facebookexternalhit|curl|wget|python-requests|httpclient',
    re.I)
MAX_BODY = 4096

_lock = threading.Lock()
_db = None
_geo = None
SALT = ''


def read_salt():
    try:
        salt = open(SALT_FILE, encoding='utf-8').read().strip()
    except OSError:
        salt = ''
    salt = salt or os.environ.get('COUNTER_SALT', '').strip()
    if not salt:
        raise SystemExit('нет соли: /run/secrets/counter-salt или COUNTER_SALT')
    return salt


def load_geo(path):
    """DB-IP Lite country CSV: start,end,CC. Держим компактные массивы, не список строк."""
    if not os.path.exists(path):
        return None
    starts, ends, codes = array('I'), array('I'), bytearray()
    with open(path, encoding='utf-8', errors='ignore') as f:
        for line in f:
            parts = line.rstrip('\n').split(',')
            if len(parts) != 3:
                continue
            a, b, cc = parts
            if ':' in a or ':' in b:
                continue
            try:
                start = int(ipaddress.IPv4Address(a))
                end = int(ipaddress.IPv4Address(b))
            except ValueError:
                continue
            starts.append(start)
            ends.append(end)
            codes += cc.strip().encode()[:2].ljust(2, b'Z')
    if not starts:
        return None
    return starts, ends, codes


def country_of(ip):
    if _geo is None:
        return 'ZZ'
    try:
        value = int(ipaddress.IPv4Address(ip))
    except ValueError:
        return 'ZZ'
    starts, ends, codes = _geo
    i = bisect.bisect_right(starts, value) - 1
    if i >= 0 and value <= ends[i]:
        return codes[2 * i:2 * i + 2].decode('ascii', 'replace')
    return 'ZZ'


def db():
    return _db


def init_db():
    global _db
    conn = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=10)
    conn.execute('PRAGMA journal_mode=WAL')
    conn.execute('PRAGMA busy_timeout=3000')
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS visitors (
            visitor TEXT PRIMARY KEY,
            country TEXT NOT NULL,
            first_seen TEXT NOT NULL,
            last_seen TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS visits (
            day TEXT NOT NULL,
            country TEXT NOT NULL,
            visitor TEXT NOT NULL,
            page TEXT NOT NULL,
            ts INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS visits_day ON visits(day);
        CREATE INDEX IF NOT EXISTS visits_visitor ON visits(visitor);
    ''')
    conn.commit()
    _db = conn


def stats(conn):
    day = datetime.now(MSK).strftime('%Y-%m-%d')
    total = conn.execute('SELECT COUNT(*) FROM visitors').fetchone()[0]
    today = conn.execute('SELECT COUNT(DISTINCT visitor) FROM visits WHERE day=?', (day,)).fetchone()[0]
    countries = {row[0]: row[1] for row in conn.execute(
        'SELECT country, COUNT(*) FROM visitors GROUP BY country ORDER BY COUNT(*) DESC')}
    today_countries = {row[0]: row[1] for row in conn.execute(
        'SELECT country, COUNT(DISTINCT visitor) FROM visits WHERE day=? GROUP BY country', (day,))}
    return {'total': total, 'today': today, 'day': day,
            'countries': countries, 'today_countries': today_countries,
            'updated': datetime.now(MSK).isoformat(timespec='seconds')}


def hit(ip, ua, page, lang):
    if BOT_RE.search(ua):
        return None
    now = datetime.now(MSK)
    day = now.strftime('%Y-%m-%d')
    stamp = now.isoformat(timespec='seconds')
    visitor = hashlib.sha256(f'{SALT}|{ip}|{ua}'.encode('utf-8', 'replace')).hexdigest()[:24]
    country = country_of(ip)
    with _lock:
        conn = db()
        conn.execute(
            'INSERT INTO visitors(visitor, country, first_seen, last_seen) VALUES(?,?,?,?) '
            'ON CONFLICT(visitor) DO UPDATE SET last_seen=excluded.last_seen',
            (visitor, country, stamp, stamp))
        conn.execute(
            'INSERT INTO visits(day, country, visitor, page, ts) VALUES(?,?,?,?,?)',
            (day, country, visitor, (page or '/')[:200], int(now.timestamp())))
        conn.commit()
        return stats(conn)


class Handler(BaseHTTPRequestHandler):
    server_version = 'stratum-counter/1.0'

    def log_message(self, fmt, *args):
        # Не пишем IP и пути: только метод и код ответа.
        pass

    def cors(self):
        self.send_header('Access-Control-Allow-Origin', ALLOWED_ORIGIN)
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')

    def send_json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.cors()
        self.end_headers()
        self.wfile.write(body)

    def client_ip(self):
        xff = self.headers.get('X-Forwarded-For', '')
        if xff:
            return xff.split(',')[0].strip()
        return self.headers.get('X-Real-IP', '') or self.client_address[0]

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        path = self.path.split('?', 1)[0]
        if path == '/health':
            self.send_json(200, {'ok': True, 'geo': _geo is not None,
                                 'ranges': len(_geo[0]) if _geo else 0})
        elif path == '/stats':
            with _lock:
                self.send_json(200, stats(db()))
        elif path == '/':
            self.send_json(200, {'ok': True, 'service': 'stratum-counter',
                                 'endpoints': ['/hit', '/stats', '/health']})
        else:
            self.send_json(404, {'error': 'not found'})

    def do_POST(self):
        if self.path.split('?', 1)[0] != '/hit':
            self.send_json(404, {'error': 'not found'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self.send_json(400, {'error': 'bad body'})
            return
        try:
            payload = json.loads(self.rfile.read(length) or b'{}')
        except ValueError:
            payload = {}
        ua = self.headers.get('User-Agent', '')
        result = hit(self.client_ip(), ua, str(payload.get('page', '/')),
                     str(payload.get('lang', '')))
        if result is None:
            with _lock:
                result = stats(db())
        self.send_json(200, {'ok': True, 'total': result['total'], 'today': result['today']})


def main():
    global _geo, SALT
    SALT = read_salt()
    init_db()
    with _lock:
        cutoff = int((datetime.now(MSK) - timedelta(days=400)).timestamp())
        db().execute('DELETE FROM visits WHERE ts < ?', (cutoff,))
        db().commit()
    _geo = load_geo(GEO_PATH)
    print('counter: geo ranges', len(_geo[0]) if _geo else 0, flush=True)
    server = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    print('counter: listening on', PORT, flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
