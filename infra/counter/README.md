# counter — счётчик посещений журнала

Один контейнер на `counter.offlinenet.io`: считает уникальные визиты, отдаёт
агрегаты по странам для карты в шапке журнала.

## Что хранит

- `visitors` — одна строка на посетителя: `sha256(соль + IP + User-Agent)`,
  страна на первом визите, первый и последний визит. Сырого IP нет.
- `visits` — день (МСК), страна, тот же хеш, страница, timestamp. Нужен для
  «сегодня» и для будущих срезов. Записи старше 400 дней удаляются при старте.
- `visits.city` и `visitors.city` — город из DB-IP City Lite (nullable).
  Миграция — `ALTER TABLE ... ADD COLUMN`, старая база продолжает работать;
  страна остаётся fallback. Сырого IP нет и здесь.

Cookie не ставим, между сайтами не следим. Страна определяется по IP через
DB-IP Lite (CC BY 4.0); на странице карты — подпись «IP Geolocation by DB-IP».

## API

| Метод | Что |
|---|---|
| `POST /hit` | `{"page": "...", "lang": "ru"}`; ботоподобные User-Agent не считаются |
| `GET /stats` | `total`, `today`, `countries`, `today_countries`, `updated` |
| `GET /health` | `ok`, загружен ли GeoIP, число диапазонов, есть ли городской файл, включён ли `CITY_STATS` |
| `GET /cities?days=30` | города как агрегат: только при ≥ 3 уникальных посетителях, координаты центра города; при выключенном флаге `{"enabled": false}` |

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

## Города (фича-флаг)

`CITY_STATS=1` включает города, `CITY_K` (не меньше 3) — порог уникальных
посетителей. Городской CSV: `dbip-city-lite-ГГГГ-ММ.csv.gz` →
`/data/geoip-city.csv`, качается тем же таймером `geoip-update.timer`, что и
страны. Пока флаг выключен, `/cities` отвечает `{"enabled": false}`, счётчик
работает по странам, память не растёт.

**Кеш городов.** Разбор `geoip-city.csv` (7,5 млн строк) занимает ~167 с и 636 МБ
памяти, поэтому один раз собирается компактный кеш:

```bash
sudo GEOIP_CITY_CSV=/opt/stacks/counter/data/geoip-city.csv \
  python3 /opt/stacks/counter/app/counter.py --build-city-cache
```

`geoip-city.csv.bin` — 182 МБ на диске; рабочий процесс читает его за ~1 с и
держит ~312 МБ. `update-geoip.sh` собирает кеш сам до рестарта контейнера.
Healthcheck: `start_period: 300s` — на случай холодного разбора без кеша.

Включение (после «да» владельца):

1. `sudo install -m 644 infra/counter/counter.py /opt/stacks/counter/app/counter.py`
2. `curl -s https://download.db-ip.com/free/dbip-city-lite-2026-12.csv.gz | gunzip | sudo tee /opt/stacks/counter/data/geoip-city.csv`
3. Portainer → Stacks → counter → Env → `CITY_STATS=1` → Update the stack
4. Проверить `/health` (`city: true`, `city_ranges > 0`) и `/cities`.
5. На `/map.html` у стран должна появиться кнопка «города» (если у страны есть
   город с ≥ 3 посетителями).

Перед включением прогнать герметичные тесты:

```bash
scripts/counter-test.sh          # 18 проверок на фикстурах
python3 infra/backup/test_offsite.py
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
