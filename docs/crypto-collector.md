> **Архив.** Проект `crypto-collector` снят: каталоги «infra/crypto» и «projects/crypto-collector» удалены. Документ остаётся историей замысла — пути ниже описывают то, чего уже нет.

# Коллектор рыночных данных (крипто): план

- Статус: **частично реализовано**. Этап 1 (TimescaleDB + collector) развёрнут
  2026-11-30 стеком `btc`; актуальные документы — `projects/crypto/docs/`.
  Ниже — исходный план, он оставлен как история решения.
- Дата: 2026-11-30, обновлено 2026-12-03
- Связано: [handover.md](handover.md) (пункт «Крипто-проект»), [backlog.md](backlog.md),
  [architecture-map.md](architecture-map.md), [backup-checks.md](backup-checks.md)

## 1. Коротко

Собираем минутные свечи (1m) с Binance Spot по топ-30 парам к USDT в собственный
Postgres с расширением TimescaleDB, с догоном истории за 2 года и дашбордами в Grafana.
Данные публичные, ключи биржи не нужны. Стек `crypto` — в Portainer, маршрут —
в NPM, монитор — в Kuma, дампы БД — в существующий restic.

Первый этап — **только свечи**. Сделки (aggTrades), секундные бары, перпы и вторая
биржа — отдельными этапами, после замера реальных объёмов.

## 2. Задача и границы

**Задача.** Непрерывно и без пропусков складывать рыночные данные в свою БД, чтобы
строить графики, считать метрики и проверять гипотезы без зависимости от чужих API
и их лимитов.

**Входит в v1:**

- список инструментов и торговых пар (метаданные, обновление раз в сутки);
- закрытые свечи 1m (OHLCV + число сделок + объём покупок тейкеров);
- история за 2 года (догон из архивов Binance);
- health-эндпоинты, монитор в Kuma, дашборды в Grafana;
- ежедневный дамп БД и проверка восстановления.

**Не входит (сознательно):**

- торговля, ордера, API-ключи с правами на счёт — только публичные эндпоинты;
- тиковые данные по всем парам — дорого по диску, решается после замера;
- бэктест-движок, ML, сигналы и алерты по цене — это следующий проект;
- несколько бирж «на всякий случай» — вторая биржа появится, когда будет понятно зачем.

## 3. Что уже проверено (факты, 2026-11-30)

Проверки сделаны из контейнера `dsh` на `stratum` — сеть та же, что будет у коллектора.

| Проверка | Результат |
|---|---|
| Binance Spot REST (`api.binance.com`) | 200, ~0,5 с |
| Binance Spot WS (`stream.binance.com:9443`) | подключение и первое событие `kline` за 2,2 с |
| Binance USDⓈ-M Futures REST (`fapi.binance.com`) | 200 (`exchangeInfo`, `klines`, `premiumIndex`) |
| Binance USDⓈ-M Futures WS (`fstream.binance.com`) | соединение открывается, **данных нет** (таймаут 8–9 с) — похоже на региональное ограничение из Германии |
| Bybit Spot и Linear WS | подключение и данные за 1 с |
| Bybit REST (`/v5/market/kline`) | 200 |
| OKX WS (`ws.okx.com:8443`) | работает; порт 8443 объявлен устаревшим, нужен 443 |
| Kraken, Coinbase REST | 200 |
| `data.binance.vision` (архивы) | 200 |
| Ресурсы сервера | 6 vCPU, 11,4 ГБ RAM (занято 2,4), 124 ГБ свободно на `/` |
| Часы | синхронизированы (`System clock synchronized: yes`) |
| USDT-пар на Binance Spot | 737 (24 ч, 2026-11-30) |
| Сделок за 24 ч в топ-20 пар | 8,16 млн (по полю `trades` в 1m-свечах) |

Вывод: **Binance Spot — основной источник v1**. Перпы с Binance с этого сервера
недоступны по WS, поэтому если понадобятся фьючерсы — берём Bybit Linear (проверен).

## 4. Данные v1

| Что | Источник | Частота | Хранение |
|---|---|---|---|
| `instruments` — пары, тик-сайз, шаг лота, статус | REST `exchangeInfo` | раз в сутки | постоянно |
| `universe` — снимок топ-30 на дату | REST `ticker/24hr` | раз в сутки | постоянно |
| `klines_1m` — закрытые свечи | WS `kline_1m` + REST-догон | 1 минута | без удаления, сжатие через 30 дней |
| `collector_state` — докуда дошли по каждой паре | пишет коллектор | каждое событие | постоянно |

**Вселенная пар.** Топ-30 по обороту за 24 ч среди пар `*USDT`, за вычетом
стейблкоинов и обёрток (`USDC`, `USD1`, `RLUSD`, `FDUSD`, `TUSD`, `USDP`, `DAI`,
`EUR*`), плечевых токенов (`*UP`, `*DOWN`, `*BULL`, `*BEAR`) и пар с базой-фиатом.
Список пересчитывается раз в сутки, снимок пишется в `universe` — это защита от
survivorship bias при будущем анализе. Ручной список в конфиге имеет приоритет.

**Почему 1m, а не тики.** 30 пар × 1m — это 43 200 строк в сутки и единицы мегабайт;
тики топ-20 — около 1 ГБ в сутки. Начинаем с дешёвого слоя, который закрывает 90 %
задач (графики, волатильность, обороты), и расширяемся по замеру.

## 5. Архитектура

```mermaid
flowchart LR
    BIN[Binance Spot<br/>REST + WS] -->|kline_1m| COL[collector<br/>Node.js / TypeScript]
    COL -->|batch upsert| DB[(TimescaleDB<br/>klines_1m)]
    DB --> GRA[Grafana<br/>crypto.offlinenet.io]
    NPM[Nginx Proxy Manager] -->|Access List| GRA
    KUMA[Uptime Kuma] -->|GET /readyz, 60 c| COL
    KUMA -->|HTTP| GRA
    DUMP[crypto-dump.timer<br/>03:00] -->|pg_dump -Fc| BKP[/opt/stacks/crypto/backup]
    BKP --> RESTIC[restic 03:30<br/>локально + Яндекс Диск]
    BESZEL[Beszel] -.->|CPU / RAM / диск| DB
```

Один процесс-коллектор, одна БД, один дашборд-сервер. Никакой очереди и брокера:
объём v1 не требует. Если появится вторая биржа и тики — коллектор останется тем же,
добавится адаптер и, при необходимости, отдельный writer.

## 6. Хранилище: TimescaleDB

**Почему TimescaleDB, а не «просто Postgres».** Нужны сжатие старых чанков и
политики хранения «из коробки», при этом остаётся обычный Postgres: SQL, `pg_dump`,
драйвер Grafana, знакомые бэкапы.

| Вариант | Плюсы | Минусы | Решение |
|---|---|---|---|
| Postgres + TimescaleDB | hypertables, сжатие 8–15×, retention, обычный SQL | расширение TSL (бесплатно для self-hosted) | **выбран** |
| ClickHouse | лучший на миллиардах строк | свой диалект, тяжелее в эксплуатации, бэкапы сложнее | нет |
| Postgres с ручными партициями | без расширений | руками создавать/удалять партиции, нет сжатия | нет |
| Parquet на диске | дешевле всего | нет конкурентной записи и SQL-дашбордов | как архив позже |

**Версия.** `timescale/timescaledb:2.31.2-pg17` (не `-oss`: в OSS-сборке нет сжатия
и continuous aggregates). Образ фиксированный, без `latest`.

**Схема (набросок, финал — в миграциях репозитория):**

```sql
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE instruments (
    venue      text NOT NULL,
    symbol     text NOT NULL,
    kind       text NOT NULL CHECK (kind IN ('spot', 'perp')),
    base       text NOT NULL,
    quote      text NOT NULL,
    status     text NOT NULL,
    tick_size  double precision,
    lot_size   double precision,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue, symbol, kind)
);

CREATE TABLE universe (
    as_of             date NOT NULL,
    venue             text NOT NULL,
    symbol            text NOT NULL,
    rank              int  NOT NULL,
    quote_volume_24h  double precision,
    PRIMARY KEY (as_of, venue, symbol)
);

CREATE TABLE klines_1m (
    venue           text NOT NULL,
    symbol          text NOT NULL,
    kind            text NOT NULL,
    ts              timestamptz NOT NULL,   -- open time, UTC
    open            double precision NOT NULL,
    high            double precision NOT NULL,
    low             double precision NOT NULL,
    close           double precision NOT NULL,
    volume          double precision NOT NULL,
    quote_volume    double precision,
    trades          int,
    taker_buy_base  double precision,
    ingested_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue, symbol, kind, ts)
);

SELECT create_hypertable('klines_1m', by_range('ts', INTERVAL '7 days'));

ALTER TABLE klines_1m SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'venue, symbol, kind',
    timescaledb.compress_orderby   = 'ts DESC'
);
SELECT add_compression_policy('klines_1m', INTERVAL '30 days');

CREATE TABLE collector_state (
    venue          text NOT NULL,
    symbol         text NOT NULL,
    stream         text NOT NULL,
    last_event_ts  timestamptz,
    last_closed_ts timestamptz,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue, symbol, stream)
);

CREATE VIEW v_freshness AS
SELECT venue, symbol, kind, max(ts) AS last_closed_ts
FROM klines_1m
GROUP BY venue, symbol, kind;
```

**Права.** Три роли: `crypto` (владелец схемы, миграции), `collector` (INSERT/UPDATE
только в свои таблицы), `grafana` (только SELECT). Пароли — в `/opt/stacks/crypto/.env`,
не в compose и не в git.

**Оценка объёмов** (оценка, уточняется замером на этапе 1):

| Слой | Строк в сутки | Сырой объём в сутки | После сжатия | Горизонт | Итог |
|---|---|---|---|---|---|
| `klines_1m`, 30 пар | 43 200 | ≈ 6 МБ | ≈ 0,6 МБ | бессрочно | ≈ 0,2 ГБ/год |
| догон 2 года 1m | 31,5 млн (разово) | ≈ 3,8 ГБ | ≈ 0,4 ГБ | — | 0,4 ГБ |
| `aggTrades`, топ-20 (v2) | ≈ 8,2 млн | ≈ 1 ГБ | 130–180 МБ | 90 дней | 12–16 ГБ |
| 1s-бары из сделок (v2) | ≈ 1,2 млн | ≈ 150 МБ | 15–20 МБ | год | 6–8 ГБ |

Бюджет первого года с запасом — **25 ГБ из 124 свободных**. Если сделки начнут
съедать больше — включаем 1s-бары вместо сырых тиков, это решение обратимо только
в сторону уменьшения детализации, поэтому сначала замер.

## 7. Сборщик

**Стек:** Node.js 24 + TypeScript, ESM, драйвер `pg`, WS — встроенный `WebSocket`
(Node 24) или `ws`. Без ccxt: нужны два-три эндпоинта, адаптер на биржу пишется
в 150 строк и не тянет за собой универсальную библиотеку с её сюрпризами.

**Почему Node.** В репозитории уже Node-код (мост, smoke-тесты), образ `node:24-alpine`
маленький, а сборка через `tsc` не требует Python-окружения на сервере.

**Структура репозитория:**

```text
projects/crypto-collector/
  package.json  tsconfig.json  Dockerfile
  src/
    main.ts        — запуск, реконнект, graceful shutdown
    config.ts      — чтение config.yml, валидация
    db.ts          — пул, батчевая запись (multi-row upsert)
    migrate.ts     — миграции под advisory lock
    backfill.ts    — догон истории (REST/архивы)
    health.ts      — /healthz, /readyz, /metrics
    venues/
      binance-spot.ts   — REST exchangeInfo/ticker/klines, WS kline_1m
      bybit-linear.ts   — v2, если понадобятся перпы
  sql/001_schema.sql, 002_roles.sql
```

**Устойчивость:**

- при старте читает `collector_state`, догоняет пропуски REST-ом по 1000 свечей
  (вес запроса 2, лимит 6000/мин — запас огромный);
- WS: одно соединение combined-стримов, реконнект с экспоненциальной задержкой,
  Binance сам закрывает соединение раз в 24 ч — это штатный реконнект, не ошибка;
- пишет только закрытые свечи (`k.x = true`), вставка `ON CONFLICT (…, ts) DO UPDATE`
  — повторный догон не создаёт дублей и чинит «переписанные» свечи;
- батч: до 500 строк или 1 с, одна транзакция на батч;
- при потере БД — ретраи с backoff, события копятся в памяти с ограничением
  (при переполнении — догон через REST после восстановления, а не потеря);
- время — всегда UTC `timestamptz`, метки берутся из сообщения биржи, а не с сервера.

**Health:**

| Эндпоинт | Смысл | Для кого |
|---|---|---|
| `GET /healthz` | процесс жив, БД отвечает | Docker healthcheck + autoheal |
| `GET /readyz` | по всем парам последняя закрытая свеча не старше 180 с; иначе 503 с деталями | Kuma |
| `GET /metrics` | Prometheus-текст (опционально, на будущее) | Grafana/Prometheus позже |

Разделение важно: если биржа недоступна, `readyz` = 503 (алерт в Kuma), но контейнер
**не** перезапускается — иначе autoheal будет дёргать коллектор по кругу.

## 8. Размещение на сервере

**Стек `crypto`** (Portainer, файлы в «infra/crypto», деплой — «deploy-crypto.sh»):

| Сервис | Образ | Память | Сеть | Том |
|---|---|---|---|---|
| `db` | `timescale/timescaledb:2.31.2-pg17` | 2 ГБ | `crypto_internal` | `/srv/crypto/pgdata` |
| `collector` | `stratum/crypto-collector:0.1.0` | 512 МБ | `crypto_internal`, `proxy_net` | — |
| `grafana` | `grafana/grafana:13.2.7` | 512 МБ | `crypto_internal`, `proxy_net` | `/srv/crypto/grafana` |

- Наружу не публикуется ни один порт: Grafana доступна только через NPM, БД — только
  внутри сети.
- `restart: unless-stopped`, ротация логов 10 МБ × 3, `no-new-privileges`,
  `read_only` где возможно, контейнеры не от root.
- `autoheal=true` на коллекторе и Grafana (autoheal уже работает в стеке `infra`).
- Параметры Postgres: `shared_buffers=512MB`, `effective_cache_size=3GB`,
  `work_mem=16MB`, `max_connections=50` — на 12 ГБ RAM с запасом.
- Код коллектора: «projects/crypto-collector»; на сервер попадает сборкой образа,
  не монтированием исходников.
- Обновление: «deploy-crypto.sh» собирает образ с новым тегом, обновляет стек
  через API Portainer; откат — предыдущий тег в `.env` + обновление стека.

**Конфиг** «infra/crypto/config.yml» — вселенная, каналы, пороги свежести. Меняется
без пересборки образа, монтируется в контейнер read-only.

## 9. Наблюдаемость

- **Kuma**: `Crypto collector` — HTTP `http://collector:8080/readyz`, интервал 60 с,
  2 ретрая, keyword `"status":"ok"`; `Crypto Grafana` — HTTP-чек. Оба — в группу
  «Сервисы», уведомления наследуются (Telegram, тема «Алерты», email).
- **Grafana**: дашборд «Crypto: обзор» — свежесть данных по парам, число строк в час,
  объём БД и сжатых чанков, топ-пары по обороту; дашборд «Crypto: рынок» — цены и
  объёмы. Дашборды — в git (`infra/crypto/grafana/provisioning`), правки владельца
  сохраняются в томе.
- **Dozzle**: логи коллектора (JSON в stdout) — уже собираются.
- **Beszel**: CPU/RAM/диск — уже есть.
- **Проверка пропусков**: «crypto-check.mjs» сверяет `klines_1m` с REST за
  последние сутки и печатает пропуски; запускается вручную и после инцидентов.

## 10. Бэкапы и восстановление

- `pg_dump -Fc` каждый день в 03:00 в `/opt/stacks/crypto/backup/` (хранится 7 дампов),
  systemd-таймер `crypto-dump.timer`, скрипт версионируется в «infra/host».
- restic в 03:30 уже забирает `/opt/stacks` — дампы попадают и в локальный репозиторий,
  и на Яндекс Диск. Файлы БД (`/srv/crypto/pgdata`) в restic **не** входят: бэкапить
  живой Postgres нельзя, только дамп.
- Проверка восстановления — в приёмке: развернуть дамп в `crypto_restore`, сравнить
  число строк за последние сутки и `max(ts)`, удалить тестовую БД.
- Восстановление описано в `docs/runbook.md` после реализации.

## 11. Безопасность

- Ключи биржи не используются вообще: все эндпоинты публичные, торговых прав нет.
- В `.env` только пароли БД и админки Grafana; файл 600, вне git, пример — `.env.example`.
- Grafana за Access List NPM (как `core` и `logs`), регистрация закрыта.
- БД не публикует порт, доступ только из сетей стека.
- Коллектор и Grafana — непривилегированные пользователи, `no-new-privileges`.
- Секретов в логах нет: коллектор не логирует строку подключения.

## 12. Этапы и приёмка

| Этап | Что делается | Результат | Проверка |
|---|---|---|---|
| **0. Каркас** | файлы в «infra/crypto», код коллектора, схема, Dockerfile, `.env.example`, деплой-скрипт | собирается локально, `docker compose config` валиден | сборка образа, миграции на пустой БД |
| **1. Живой сбор** | стек в Portainer (2 пары → 30), Kuma-монитор | данные идут, дашборд свежести | 24 ч без пропусков, рестарт без дублей, замер роста диска |
| **2. История** | догон 2 лет из `data.binance.vision`, проверка пропусков | полные ряды с 2024-12 | `crypto-check.mjs` — 0 пропусков, объём в бюджете |
| **3. Графики и доступ** | Grafana-дашборды, NPM-хост `crypto.offlinenet.io`, Access List, сертификат | владелец открывает графики | HTTPS, логин, дашборды видны в UI |
| **4. Расширение** | сделки/1s-бары, Bybit Linear, funding/OI | по потребности | отдельное решение по замеру |

**Приёмка этапа 1** (главный критерий готовности):

1. 24 часа подряд: у всех 30 пар последняя свеча не старше 3 минут.
2. Рестарт контейнера: пропуск догоняется, дублей нет (счётчик строк совпадает).
3. Kuma: остановка коллектора → алерт в Telegram за ≤ 3 минуты; запуск → UP.
4. Дамп БД снят, восстановлен в тестовую БД, число строк совпало.
5. Рост БД за сутки — в пределах оценки (≤ 10 МБ на этапе 1).
6. Запись в `docs/` и `backlog.md`, откат описан.

**Оценка времени:** этап 0 — полсессии, этап 1 — сессия + сутки наблюдения,
этап 2 — полсессии (догон идёт фоном), этап 3 — полсессии, этап 4 — по запросу.

## 13. Риски

| Риск | Вероятность | Влияние | Мера |
|---|---|---|---|
| Binance Futures WS недоступен из Германии | подтверждён | нет перпов с Binance | Bybit Linear (WS проверен) |
| Рост диска на сделках | высокая | диск | 1s-бары вместо сырых тиков, retention 90 дней, сжатие |
| Смена формата API/полей | низкая | простой | пин адаптера, алерт по свежести, тест на фикстурах |
| Rate limit при догоне | средняя | задержка догона | архивы `data.binance.vision` вместо REST |
| Падение сервера/диска | низкая | потеря свежих данных | догон из архивов, дампы + restic + офсайт |
| «Тихая» потеря потока (WS жив, данных нет) | средняя | дыры в данных | `readyz` по времени последней свечи, а не по статусу сокета |
| Стейблкоины и плечевые токены в вселенной | высокая | мусор в данных | фильтры баз и суффиксов, ручной список в конфиге |

## 14. Решения, которые нужны от владельца

| Вопрос | Варианты | Рекомендация |
|---|---|---|
| Рынок v1 | spot / spot+perp | **spot**; перпы — этап 4 через Bybit |
| Размер вселенной | 10 / 30 / 100 / все 737 | **30** (оборот + качество данных) |
| Глубина истории | 1 год / 2 года / с 2017 | **2 года** (хватает для проверки гипотез, 0,4 ГБ) |
| Сделки (aggTrades) | сразу / позже / не нужны | **позже**, после замера и решения по 1s-барам |
| Домен дашбордов | `crypto.offlinenet.io` / `data.offlinenet.io` | **crypto.offlinenet.io** |
| Доступ к Grafana | только владелец (Access List) / публично | **только владелец** |

По умолчанию беру рекомендованные варианты — если не возразите, этап 0 начнётся с них.

## 15. Что будет дальше (после «поехали»)

1. ADR «ADR 0004» (не создан) — фиксирую выбор TimescaleDB,
   Node и размещение (сейчас это ещё план, не решение).
2. Каркас в «infra/crypto» + «projects/crypto-collector», миграции, `.env.example`.
3. Сборка образа, стек в Portainer, 2 пары, проверка часа.
4. Расширение до 30 пар, Kuma, сутки наблюдения, приёмка.
5. Догон истории, Grafana, NPM, запись в `docs/` и `backlog.md`.
