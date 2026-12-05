#!/usr/bin/env python3
"""Тесты счётчика: города, k-anonymity, приватность, IPv6, миграция, CORS.

Герметично: свой временный каталог, выдуманные GeoIP-фикстуры, случайный порт.
Ничего не трогает прод и не требует сети.

    python3 infra/counter/test_cities.py          # все проверки
    python3 infra/counter/test_cities.py -v       # с выводом каждого шага
"""
import json
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
COUNTER = os.path.join(HERE, 'counter.py')
UA = ('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')
VERBOSE = '-v' in sys.argv

COUNTRY_CSV = """1.0.0.0,1.0.0.255,AU
2.0.0.0,2.0.0.255,DE
2001:db8::,2001:db8::ffff,FR
"""

# DB-IP city lite, 8 колонок: start,end,cc,country,region,city,lat,lon
CITY_CSV = """1.0.0.0,1.0.0.100,AU,Australia,Queensland,Brisbane,-27.4766,153.0166
1.0.0.101,1.0.0.200,AU,Australia,Queensland,Cairns,-16.9203,145.7710
2.0.0.0,2.0.0.255,DE,Germany,Berlin,Berlin,52.5200,13.4050
2001:db8::,2001:db8::ffff,FR,France,Ile-de-France,Paris,48.8566,2.3522
"""

OLD_SCHEMA = """
CREATE TABLE visitors (
    visitor TEXT PRIMARY KEY,
    country TEXT NOT NULL,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL
);
CREATE TABLE visits (
    day TEXT NOT NULL,
    country TEXT NOT NULL,
    visitor TEXT NOT NULL,
    page TEXT NOT NULL,
    ts INTEGER NOT NULL
);
"""

results = []


def check(name, ok, note=''):
    results.append((name, bool(ok), note))
    print(('  ok   ' if ok else '  FAIL ') + name + (' — ' + note if note else ''))


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_up(port, timeout=25):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=1) as r:
                return json.loads(r.read())
        except Exception:
            time.sleep(0.15)
    raise RuntimeError('counter не поднялся')


class Counter:
    def __init__(self, workdir, db='counter.db', city_stats='1', k='3'):
        self.port = free_port()
        env = dict(os.environ)
        env.update({
            'PORT': str(self.port),
            'DB_PATH': os.path.join(workdir, db),
            'GEOIP_CSV': os.path.join(workdir, 'geoip.csv'),
            'GEOIP_CITY_CSV': os.path.join(workdir, 'geoip-city.csv'),
            'SALT_FILE': os.path.join(workdir, 'salt'),
            'CITY_STATS': city_stats,
            'CITY_K': k,
            'PYTHONUNBUFFERED': '1',
        })
        self.proc = subprocess.Popen([sys.executable, COUNTER], env=env,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.health = wait_up(self.port)

    def get(self, path):
        req = urllib.request.Request(f'http://127.0.0.1:{self.port}{path}', headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read()), dict(r.headers)

    def hit(self, ip, ua=UA, test=False):
        body = json.dumps({'page': '/posts/x.html', 'lang': 'ru'}).encode()
        headers = {'Content-Type': 'application/json', 'User-Agent': ua, 'X-Forwarded-For': ip}
        if test:
            headers['X-Journal-Test'] = '1'
        req = urllib.request.Request(f'http://127.0.0.1:{self.port}/hit', data=body,
                                     headers=headers, method='POST')
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read())

    def stop(self):
        self.proc.terminate()
        try:
            self.proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.proc.kill()


def main():
    work = tempfile.mkdtemp(prefix='counter-test-')
    try:
        with open(os.path.join(work, 'geoip.csv'), 'w', encoding='utf-8') as f:
            f.write(COUNTRY_CSV)
        with open(os.path.join(work, 'geoip-city.csv'), 'w', encoding='utf-8') as f:
            f.write(CITY_CSV)
        with open(os.path.join(work, 'salt'), 'w', encoding='utf-8') as f:
            f.write('test-salt-not-a-secret')

        # 1. Здоровье и загрузка города
        c = Counter(work)
        try:
            check('health: geo и city загружены', c.health.get('geo') and c.health.get('city')
                  and c.health.get('city_ranges', 0) > 0,
                  f"ranges={c.health.get('ranges')} city={c.health.get('city_ranges')}")

            # 2. Хиты: Брисбен 3 разных посетителя, Кэрнс 2, Берлин 1, Париж 3 (IPv6)
            for i in range(3):
                c.hit(f'1.0.0.{10 + i}', ua=UA + f' v{i}')
            for i in range(2):
                c.hit(f'1.0.0.{150 + i}', ua=UA + f' c{i}')
            c.hit('2.0.0.7', ua=UA + ' b0')
            for i in range(3):
                c.hit(f'2001:db8::{100 + i}', ua=UA + f' p{i}')

            cities, headers = c.get('/cities?days=30')
            by_name = {i['city']: i for i in cities.get('items', [])}
            check('k-anonymity: город с 3 виден', by_name.get('Brisbane', {}).get('n') == 3,
                  str(by_name.get('Brisbane')))
            check('k-anonymity: город с 2 скрыт', 'Cairns' not in by_name,
                  f"hidden={cities.get('hidden')}")
            check('k-anonymity: город с 1 скрыт', 'Berlin' not in by_name)
            check('k-anonymity: k=3 в ответе', cities.get('k') == 3)
            check('IPv6: Париж найден по IPv6', by_name.get('Paris', {}).get('n') == 3,
                  str(by_name.get('Paris')))
            check('IPv6: страна FR в агрегате', by_name.get('Paris', {}).get('country') == 'FR')
            coords = by_name.get('Brisbane', {})
            check('координаты округлены до 3 знаков',
                  round(coords.get('lat', 0), 3) == coords.get('lat')
                  and round(coords.get('lon', 0), 3) == coords.get('lon'),
                  f"{coords.get('lat')},{coords.get('lon')}")
            check('CORS на /cities', headers.get('Access-Control-Allow-Origin') == '*')

            # Разбивка по странам: страна — верхний уровень, города внутри
            by_country = {c['country']: c for c in cities.get('countries', [])}
            au = by_country.get('AU', {})
            check('страны: AU наверху с городами',
                  [x['city'] for x in au.get('cities', [])] == ['Brisbane']
                  and au.get('hidden') == 1 and au.get('n', 0) >= 3, str(au.get('n')))
            de = by_country.get('DE', {})
            check('страны: страна без видимых городов остаётся',
                  de.get('cities') == [] and de.get('hidden') == 1, str(de))
            fr = by_country.get('FR', {})
            check('страны: IPv6-город внутри своей страны',
                  [x['city'] for x in fr.get('cities', [])] == ['Paris'], str(fr.get('n')))
            check('страны: все видимые города >= k',
                  all(x['n'] >= cities.get('k', 3)
                      for c in cities.get('countries', []) for x in c.get('cities', [])))
            ns = [c['n'] for c in cities.get('countries', [])]
            check('страны: отсортированы по посетителям', ns == sorted(ns, reverse=True), str(ns))

            stats, _ = c.get('/stats')
            check('страны: AU/DE/FR на месте',
                  all(code in stats.get('countries', {}) for code in ('AU', 'DE', 'FR')),
                  str(stats.get('countries')))

            # 3. Тестовый трафик и боты не считаются
            before = stats['total']
            c.hit('2.0.0.9', test=True)
            c.hit('2.0.0.10', ua='curl/8.5.0')
            after, _ = c.get('/stats')
            check('тестовый трафик и боты не считаются', after['total'] == before,
                  f"{before} -> {after['total']}")

            # 4. Приватность: в базе нет сырых IP
            dump = open(os.path.join(work, 'counter.db'), 'rb').read()
            leaked = [ip for ip in ('1.0.0.10', '2.0.0.7', '2001:db8::100') if ip.encode() in dump]
            check('в базе нет сырых IP', not leaked, ', '.join(leaked))
            check('в ответе нет поля visitor', all('visitor' not in i for i in cities.get('items', [])))
        finally:
            c.stop()

        # 5. Флаг выключен — города не отдаются
        c2 = Counter(work, db='flag.db', city_stats='0')
        try:
            off, _ = c2.get('/cities')
            check('флаг CITY_STATS=0: enabled=false', off.get('enabled') is False and not off.get('items'))
            check('флаг CITY_STATS=0: страна всё равно считается',
                  c2.hit('2.0.0.5', ua=UA + ' f0')['total'] >= 1)
        finally:
            c2.stop()

        # 6. Миграция старой базы (без колонки city)
        old = os.path.join(work, 'old.db')
        conn = sqlite3.connect(old)
        conn.executescript(OLD_SCHEMA)
        conn.commit()
        conn.close()
        c3 = Counter(work, db='old.db')
        try:
            res = c3.hit('1.0.0.50', ua=UA + ' m0')
            db = sqlite3.connect(old)
            cols = {row[1] for row in db.execute('PRAGMA table_info(visits)')}
            stored = [row[0] for row in db.execute('SELECT city FROM visits')]
            db.close()
            check('миграция: старая база работает', res.get('ok') is True)
            check('миграция: колонка city добавлена', 'city' in cols, ','.join(sorted(cols)))
            check('миграция: город пишется в новой схеме', 'Brisbane' in stored, str(stored))
        finally:
            c3.stop()
    finally:
        shutil.rmtree(work, ignore_errors=True)

    failed = [r for r in results if not r[1]]
    print(f"counter cities: pass {len(results) - len(failed)}, fail {len(failed)} из {len(results)}")
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
