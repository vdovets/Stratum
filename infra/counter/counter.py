#!/usr/bin/env python3
"""Счётчик посещений журнала: уникальные визиты, страны, карта.

Один процесс без внешних зависимостей: SQLite + GeoIP по CSV от DB-IP Lite.
Никаких cookie и сырых IP: посетитель — это sha256(соль + IP + User-Agent),
страна считается по IP и хранится только двухбуквенным кодом.

API:
  POST /hit    {"page": "...", "tz": "...", "lang": "ru"} -> {"ok": true, "total": N, "today": M}
  GET  /stats  -> {"total": N, "today": M, "countries": {"RU": 3, ...}, "today_countries": {...}}
  GET  /cities -> {"enabled": true, "k": 3, "items": [{"city","country","n","lat","lon"}], "hidden": M}
  GET  /health -> {"ok": true, "geo": true, "ranges": N, "city": bool, "city_ranges": N}

Порт 8080. Соль — в /run/secrets/counter-salt (или COUNTER_SALT). База — /data/counter.db,
GeoIP — /data/geoip.csv (страны) и /data/geoip-city.csv (города, необязательно).
Город показывается только при CITY_K уникальных посетителях и только если включён
CITY_STATS=1; координаты — центр города из DB-IP, не место посетителя.
День считается по Москве.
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
from urllib.parse import urlparse, parse_qs

PORT = int(os.environ.get('PORT', '8080'))
DB_PATH = os.environ.get('DB_PATH', '/data/counter.db')
GEO_PATH = os.environ.get('GEOIP_CSV', '/data/geoip.csv')
CITY_PATH = os.environ.get('GEOIP_CITY_CSV', '/data/geoip-city.csv')
CITY_STATS = os.environ.get('CITY_STATS', '0') == '1'
CITY_K = max(3, int(os.environ.get('CITY_K', '3')))
COORD_DIGITS = int(os.environ.get('COORD_DIGITS', '3'))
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
_geo_city = None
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
    """DB-IP Lite country CSV: start,end,CC. IPv4 — array('I'), IPv6 — списки int."""
    if not os.path.exists(path):
        return None
    s4, e4, c4 = array('I'), array('I'), bytearray()
    v6 = []
    with open(path, encoding='utf-8', errors='ignore') as f:
        for line in f:
            parts = line.rstrip('\n').split(',')
            if len(parts) != 3:
                continue
            a, b, cc = parts
            code = cc.strip().encode()[:2].ljust(2, b'Z')
            try:
                if ':' in a or ':' in b:
                    start = int(ipaddress.IPv6Address(a))
                    end = int(ipaddress.IPv6Address(b))
                    v6.append((start, end, code))
                else:
                    start = int(ipaddress.IPv4Address(a))
                    end = int(ipaddress.IPv4Address(b))
                    s4.append(start); e4.append(end); c4.extend(code)
            except ValueError:
                continue
    v6.sort(key=lambda x: x[0])
    s6 = [x[0] for x in v6]
    e6 = [x[1] for x in v6]
    c6 = bytearray()
    for x in v6:
        c6.extend(x[2])
    if not s4 and not s6:
        return None
    return {'v4': (s4, e4, c4), 'v6': (s6, e6, c6)}


def country_of(ip):
    if _geo is None:
        return 'ZZ'
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return 'ZZ'
    family = 'v4' if addr.version == 4 else 'v6'
    data = _geo.get(family)
    if not data:
        return 'ZZ'
    starts, ends, codes = data
    if not starts:
        return 'ZZ'
    value = int(addr)
    i = bisect.bisect_right(starts, value) - 1
    if i >= 0 and value <= ends[i]:
        return codes[2 * i:2 * i + 2].decode('ascii', 'replace')
    return 'ZZ'



CONTINENTS = {'AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA'}


def _coords(parts):
    """Широта и долгота — последние два числовых поля строки DB-IP."""
    for cut in (0, 1):
        try:
            lat = float(parts[-2 - cut])
            lon = float(parts[-1 - cut])
        except (ValueError, IndexError):
            continue
        if -90 <= lat <= 90 and -180 <= lon <= 180:
            return lat, lon, len(parts) - 2 - cut
    return None


def _city_field(parts, lat_idx):
    """Название города перед координатами.

    DB-IP city lite: ..., район, город, широта, долгота. В расширенном формате
    перед координатами стоит postcode, тогда город на два поля выше.
    """
    prev = parts[lat_idx - 1].strip() if lat_idx >= 1 else ''
    if lat_idx >= 2 and re.fullmatch(r'[0-9][0-9A-Za-z -]{1,9}', prev or ''):
        return parts[lat_idx - 2].strip()
    return prev


def load_geo_city(path):
    """DB-IP City Lite: диапазон IP -> город и центр города (не место посетителя).

    Храним только индекс города в массиве: миллионы диапазонов не должны
    раздувать память. Названия и координаты — в общем списке городов.
    """
    if not path or not os.path.exists(path):
        return None
    index = {}
    cities = []
    s4, e4, i4 = array('I'), array('I'), array('I')
    v6 = []
    with open(path, encoding='utf-8', errors='ignore') as f:
        for line in f:
            parts = [p.strip() for p in line.rstrip('\n').split(',')]
            if len(parts) < 6:
                continue
            geo = _coords(parts)
            if not geo:
                continue
            lat, lon, lat_idx = geo
            if lat_idx < 3:
                continue
            country = next((p for p in parts[2:min(6, lat_idx)] if re.fullmatch(r'[A-Z]{2}', p)), 'ZZ')
            name = _city_field(parts, lat_idx)
            if not name or name in CONTINENTS or re.fullmatch(r'[A-Z]{2}', name):
                continue
            key = (country, name)
            cid = index.get(key)
            if cid is None:
                cid = len(cities)
                index[key] = cid
                cities.append({'city': name, 'country': country, 'lat': lat, 'lon': lon})
            a, b = parts[0], parts[1]
            try:
                if ':' in a or ':' in b:
                    v6.append((int(ipaddress.IPv6Address(a)), int(ipaddress.IPv6Address(b)), cid))
                else:
                    start = int(ipaddress.IPv4Address(a))
                    end = int(ipaddress.IPv4Address(b))
                    s4.append(start)
                    e4.append(end)
                    i4.append(cid)
            except ValueError:
                continue
    v6.sort(key=lambda x: x[0])
    s6 = [x[0] for x in v6]
    e6 = [x[1] for x in v6]
    i6 = array('I', [x[2] for x in v6])
    if not s4 and not s6:
        return None
    return {'v4': (s4, e4, i4), 'v6': (s6, e6, i6), 'cities': cities,
            'coords': {(c['country'], c['city']): (c['lat'], c['lon']) for c in cities}}


def city_of(ip):
    """Город ближайшего диапазона или None — тогда карта остаётся по странам."""
    if _geo_city is None:
        return None
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return None
    data = _geo_city.get('v4' if addr.version == 4 else 'v6')
    if not data or not data[0]:
        return None
    starts, ends, ids = data
    value = int(addr)
    i = bisect.bisect_right(starts, value) - 1
    if i >= 0 and value <= ends[i]:
        return _geo_city['cities'][ids[i]]
    return None


def cities_payload(conn, days):
    """Города — только агрегат и только при CITY_K уникальных посетителях."""
    cutoff = int((datetime.now(MSK) - timedelta(days=days)).timestamp())
    rows = conn.execute(
        'SELECT city, country, COUNT(DISTINCT visitor) FROM visits '
        'WHERE ts>=? AND city IS NOT NULL AND city<>"" GROUP BY city, country '
        'ORDER BY COUNT(DISTINCT visitor) DESC', (cutoff,)).fetchall()
    items, hidden = [], 0
    for city, country, n in rows:
        coords = (_geo_city or {}).get('coords', {}).get((country, city))
        if n < CITY_K or not coords:
            hidden += 1
            continue
        items.append({'city': city, 'country': country, 'n': n,
                      'lat': round(coords[0], COORD_DIGITS),
                      'lon': round(coords[1], COORD_DIGITS)})
    return {'days': days, 'k': CITY_K, 'items': items[:60], 'hidden': hidden}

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
        CREATE INDEX IF NOT EXISTS visits_ts ON visits(ts);
    ''')
    # Миграция назад совместима: старые базы живут без города, доливаем колонку.
    for table in ('visitors', 'visits'):
        cols = {row[1] for row in conn.execute('PRAGMA table_info(%s)' % table)}
        if 'city' not in cols:
            conn.execute('ALTER TABLE %s ADD COLUMN city TEXT' % table)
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
    cutoff = int((datetime.now(MSK) - timedelta(minutes=5)).timestamp())
    live = conn.execute('SELECT COUNT(DISTINCT visitor) FROM visits WHERE ts>=?', (cutoff,)).fetchone()[0]
    return {'total': total, 'today': today, 'live': live, 'day': day,
            'countries': countries, 'today_countries': today_countries,
            'updated': datetime.now(MSK).isoformat(timespec='seconds')}


def hit(ip, ua, page, lang):
    if BOT_RE.search(ua):
        return None
    now = datetime.now(MSK)
    day = now.strftime('%Y-%m-%d')
    stamp = now.isoformat(timespec='seconds')
    visitor = hashlib.sha256(f'{SALT}|{ip}|{ua}'.encode('utf-8', 'replace')).hexdigest()[:24]
    place = city_of(ip)
    city = place['city'] if place else None
    country = country_of(ip)
    if place and country == 'ZZ':
        country = place['country']
    with _lock:
        conn = db()
        conn.execute(
            'INSERT INTO visitors(visitor, country, city, first_seen, last_seen) VALUES(?,?,?,?,?) '
            'ON CONFLICT(visitor) DO UPDATE SET last_seen=excluded.last_seen',
            (visitor, country, city, stamp, stamp))
        conn.execute(
            'INSERT INTO visits(day, country, visitor, page, ts, city) VALUES(?,?,?,?,?,?)',
            (day, country, visitor, (page or '/')[:200], int(now.timestamp()), city))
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
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Journal-Test')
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
            self.send_json(200, {
                'ok': True,
                'geo': _geo is not None,
                'ranges': (len(_geo['v4'][0]) + len(_geo['v6'][0])) if _geo else 0,
                'city': _geo_city is not None,
                'city_ranges': (len(_geo_city['v4'][0]) + len(_geo_city['v6'][0])) if _geo_city else 0,
                'city_stats': CITY_STATS,
                'city_k': CITY_K,
            })
        elif path == '/stats':
            with _lock:
                self.send_json(200, stats(db()))
        elif path == '/cities':
            qs = parse_qs(urlparse(self.path).query)
            try:
                days = max(1, min(90, int(qs.get('days', ['30'])[0])))
            except ValueError:
                days = 30
            if not CITY_STATS:
                # Фича-флаг выключен: страница карты просто не рисует города.
                self.send_json(200, {'enabled': False, 'items': [], 'hidden': 0,
                                     'k': CITY_K, 'days': days})
            else:
                with _lock:
                    payload = cities_payload(db(), days)
                payload['enabled'] = True
                self.send_json(200, payload)
        elif path == '/top':
            qs = parse_qs(urlparse(self.path).query)
            try:
                days = max(1, min(90, int(qs.get('days', ['30'])[0])))
                limit = max(1, min(20, int(qs.get('limit', ['5'])[0])))
            except ValueError:
                days, limit = 30, 5
            cutoff = int((datetime.now(MSK) - timedelta(days=days)).timestamp())
            with _lock:
                rows = db().execute(
                    'SELECT page, COUNT(*) FROM visits WHERE ts>=? AND page LIKE "/%" '
                    'GROUP BY page ORDER BY COUNT(*) DESC LIMIT ?', (cutoff, limit)).fetchall()
            self.send_json(200, {'days': days, 'items': [{'page': r[0], 'count': r[1]} for r in rows]})
        elif path == '/':
            self.send_json(200, {'ok': True, 'service': 'stratum-counter',
                                 'endpoints': ['/hit', '/stats', '/top', '/health']})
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
        if self.headers.get('X-Journal-Test') == '1':
            with _lock:
                current = stats(db())
            self.send_json(200, {'ok': True, 'test': True,
                                 'total': current['total'], 'today': current['today']})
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
    global _geo, _geo_city, SALT
    SALT = read_salt()
    init_db()
    with _lock:
        cutoff = int((datetime.now(MSK) - timedelta(days=400)).timestamp())
        db().execute('DELETE FROM visits WHERE ts < ?', (cutoff,))
        db().commit()
    _geo = load_geo(GEO_PATH)
    if _geo:
        print('counter: geo ranges v4', len(_geo['v4'][0]), 'v6', len(_geo['v6'][0]), flush=True)
    else:
        print('counter: geo ranges 0', flush=True)
    if CITY_STATS:
        _geo_city = load_geo_city(CITY_PATH)
        if _geo_city:
            print('counter: city ranges v4', len(_geo_city['v4'][0]),
                  'v6', len(_geo_city['v6'][0]), 'cities', len(_geo_city['cities']), flush=True)
        else:
            print('counter: city geodb missing, country only', flush=True)
    server = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    print('counter: listening on', PORT, flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
