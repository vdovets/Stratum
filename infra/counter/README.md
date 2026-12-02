# counter — счётчик посещений журнала

Один контейнер на `counter.offlinenet.io`: считает уникальные визиты, отдаёт
агрегаты по странам для карты в шапке журнала.

## Что хранит

- `visitors` — одна строка на посетителя: `sha256(соль + IP + User-Agent)`,
  страна на первом визите, первый и последний визит. Сырого IP нет.
- `visits` — день (МСК), страна, тот же хеш, страница, timestamp. Нужен для
  «сегодня» и для будущих срезов. Записи старше 400 дней удаляются при старте.

Cookie не ставим, между сайтами не следим. Страна определяется по IP через
DB-IP Lite (CC BY 4.0); на странице карты — подпись «IP Geolocation by DB-IP».

## API

| Метод | Что |
|---|---|
| `POST /hit` | `{"page": "...", "lang": "ru"}`; ботоподобные User-Agent не считаются |
| `GET /stats` | `total`, `today`, `countries`, `today_countries`, `updated` |
| `GET /health` | `ok`, загружен ли GeoIP, число диапазонов |

## Деплой

```bash
# на stratum
sudo mkdir -p /opt/stacks/counter/{app,data,secrets}
sudo install -m 644 infra/counter/counter.py /opt/stacks/counter/app/counter.py
sudo install -m 600 /dev/null /opt/stacks/counter/secrets/counter-salt
openssl rand -hex 32 | sudo tee /opt/stacks/counter/secrets/counter-salt >/dev/null

# GeoIP: DB-IP Lite country, обновлять раз в месяц
curl -s https://download.db-ip.com/free/dbip-country-lite-2026-12.csv.gz \
  | gunzip | sudo tee /opt/stacks/counter/data/geoip.csv >/dev/null
```

Стек создаётся в Portainer из `docker-compose.yml` (имя `counter`, endpoint 3).
Снаружи — только через NPM: `counter.offlinenet.io` → `counter:8080`, Let's Encrypt,
без Access List (страница публичная, агрегаты не секретны).

Проверка:

```bash
curl -s https://counter.offlinenet.io/health
curl -s -X POST https://counter.offlinenet.io/hit \
  -H 'Content-Type: application/json' -d '{"page":"/test"}'
curl -s https://counter.offlinenet.io/stats
```

## Откат

Portainer → Stacks → counter → Stop; DNS-запись и маршрут NPM можно оставить.
Данные — в `/opt/stacks/counter/data/counter.db`, бэкапятся общим бэкапом стеков.
