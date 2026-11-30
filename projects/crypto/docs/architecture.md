# Техническая карта BTC-проекта

- Дата: 2026-11-30
- Статус: **фаза 1 развёрнута 2026-11-30** (dashboard, TimescaleDB, collector;
  NPM host 13, Kuma 15/16, дампы БД). Дальше — 7 дней наблюдения и фаза 2.
- Основание: [roadmap.md](roadmap.md), [review-gemini.md](review-gemini.md),
  [research.md](research.md).
- Принцип: минимум компонентов, максимум проверяемости; исполнение — отдельно и позже.

## 1. Границы

**Входит:** сбор рыночных, деривативных, ончейн- и текстовых данных по BTC;
нормализация; аналитика; экран; алерты; журнал решений; AI-сводка с проверкой.

**Не входит:** торговля, MEV, DEX-арбитраж, мультиактивность, публичный доступ,
мобильное приложение (пока), HFT.

## 2. Контекст

```mermaid
flowchart TB
    U[Владелец] -->|HTTPS + Access List| NPM[Nginx Proxy Manager]
    NPM --> UI[btc-dashboard<br/>API + UI]
    UI --> DB[(Postgres + TimescaleDB)]
    COL[collector] --> DB
    SIG[signal ingest] --> DB
    LLM[LLM worker] --> DB
    RULES[rules / digest] --> DB
    BIN[Binance] --> COL
    BYB[Bybit] --> COL
    DER[Deribit] --> COL
    MEM[mempool.space] --> COL
    RSS[RSS / F&G / CoinGecko] --> COL
    BOT[Telegram bot<br/>tgbridge] --> SIG
    RULES --> TG[Telegram-дайджест]
    KUMA[Uptime Kuma] -.->|health| UI
    KUMA -.->|health| COL
    RESTIC[restic] -.->|dump| DB
```

## 3. Компоненты

| Компонент | Ответственность | Технология | Отказ → что видно |
|---|---|---|---|
| `collector` | REST/WS → БД, догон, свежесть | Node 24 | `/readyz` 503, Kuma алерт, UI показывает stale |
| `api` | чтение БД, агрегаты, SSE | Node 24 | 502 в NPM, Kuma |
| `ui` | экран, графики | статика + canvas | 502 |
| `signal ingest` | приём пересланных постов, разбор | Node + бот | очередь, лента пустая |
| `bitcoin node` | блоки, мемпул, комиссии, RPC | Bitcoin Core + Electrs | fallback на mempool.space |
| `llm worker` | сводка, извлечение | Node + внешний API | fallback на правила |
| `rules` | противоречия, алерты | Node | нет алертов, дашборд жив |
| `db` | хранение | TimescaleDB | всё встаёт, Kuma/health |
| `bot` | приём постов/дайджест | существующий tgbridge | нет приёма/алертов |

**Важно:** `api` и `collector` — разные процессы, но один образ/репозиторий.
Collector не должен блокировать UI.

## 4. Домены данных

### 4.1 Рынок

```sql
-- инструменты
CREATE TABLE instruments (
  venue text NOT NULL,
  symbol text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('spot','perp','option')),
  base text NOT NULL,
  quote text NOT NULL,
  tick_size double precision,
  lot_size double precision,
  contract_size double precision,
  status text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue, symbol, kind)
);

-- свечи
CREATE TABLE klines_1m (
  venue text NOT NULL,
  symbol text NOT NULL,
  kind text NOT NULL,
  ts timestamptz NOT NULL,
  open double precision NOT NULL,
  high double precision NOT NULL,
  low double precision NOT NULL,
  close double precision NOT NULL,
  volume_base double precision NOT NULL,
  volume_quote double precision,
  trades int,
  taker_buy_base double precision,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue, symbol, kind, ts)
);
SELECT create_hypertable('klines_1m', by_range('ts', INTERVAL '7 days'));
ALTER TABLE klines_1m SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'venue, symbol, kind',
  timescaledb.compress_orderby = 'ts DESC'
);
SELECT add_compression_policy('klines_1m', INTERVAL '30 days');
```

### 4.2 Деривативы

```sql
CREATE TABLE funding (
  venue text NOT NULL,
  symbol text NOT NULL,
  ts timestamptz NOT NULL,
  rate double precision NOT NULL,
  interval_hours int NOT NULL DEFAULT 8,
  mark_price double precision,
  index_price double precision,
  next_funding_time timestamptz,
  PRIMARY KEY (venue, symbol, ts)
);

CREATE TABLE open_interest (
  venue text NOT NULL,
  symbol text NOT NULL,
  ts timestamptz NOT NULL,
  contracts double precision,
  base double precision,
  usd double precision,
  mark_price double precision,
  PRIMARY KEY (venue, symbol, ts)
);

CREATE TABLE long_short (
  venue text NOT NULL,
  symbol text NOT NULL,
  ts timestamptz NOT NULL,
  account_ratio double precision,
  position_ratio double precision,
  taker_buy_sell double precision,
  PRIMARY KEY (venue, symbol, ts)
);
```

Правила: хранить `interval_hours`; OI — в контрактах, базе и USD; не считать
изменение OI только по USD.

### 4.3 Ончейн и сентимент

```sql
CREATE TABLE onchain_snapshots (
  ts timestamptz PRIMARY KEY,
  block_height bigint,
  fee_fast int, fee_half_hour int, fee_hour int, fee_economy int,
  mempool_count int, mempool_vsize bigint,
  hashrate double precision,
  difficulty_change_pct double precision,
  difficulty_progress_pct double precision,
  next_retarget_at timestamptz
);

CREATE TABLE sentiment_daily (
  day date PRIMARY KEY,
  fear_greed int,
  fear_greed_label text,
  btc_dominance double precision,
  total_mcap_usd double precision
);
```

### 4.4 Тексты и сигналы

```sql
CREATE TABLE sources (
  id text PRIMARY KEY,
  kind text NOT NULL,          -- telegram, public_channel, manual, rss
  name text NOT NULL,
  url text,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE raw_messages (
  id bigserial PRIMARY KEY,
  source_id text REFERENCES sources(id),
  external_id text,            -- message id / guid
  posted_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  text text NOT NULL,
  raw jsonb,
  content_hash text NOT NULL,
  UNIQUE (source_id, external_id)
);

CREATE TABLE signals (
  id bigserial PRIMARY KEY,
  raw_message_id bigint REFERENCES raw_messages(id),
  source_id text REFERENCES sources(id),
  created_at timestamptz NOT NULL,
  direction text CHECK (direction IN ('long','short','none')),
  entry_from double precision,
  entry_to double precision,
  stop double precision,
  targets double precision[],
  timeframe text,
  leverage numeric,
  confidence text CHECK (confidence IN ('low','medium','high')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','closed','cancelled','invalid')),
  parser text NOT NULL,        -- regex, llm, manual
  parse_confidence numeric,
  text text NOT NULL
);

CREATE TABLE signal_revisions (
  id bigserial PRIMARY KEY,
  signal_id bigint REFERENCES signals(id),
  seen_at timestamptz NOT NULL DEFAULT now(),
  text text NOT NULL,
  content_hash text NOT NULL
);

CREATE TABLE signal_outcomes (
  signal_id bigint REFERENCES signals(id),
  horizon text NOT NULL,       -- 4h, 12h, 24h, tp_sl
  status text NOT NULL,        -- win, loss, breakeven, open, invalid
  entry_price double precision,
  exit_price double precision,
  r_multiple double precision,
  max_favorable double precision,
  max_adverse double precision,
  fees double precision,
  funding double precision,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (signal_id, horizon)
);
```

Правила исхода: заливка по 1m; если TP и SL в одной свече — считаем SL (консервативно);
если вход не достигнут за горизонт — `invalid`; комиссии и фандинг вычитаются;
все расчёты воспроизводимы из свечей.

### 4.5 Решения и AI

```sql
CREATE TABLE decisions (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,          -- observation, plan, action, review
  summary text NOT NULL,
  inputs jsonb,
  rules_fired text[],
  result text,
  review_at timestamptz
);

CREATE TABLE summaries (
  id bigserial PRIMARY KEY,
  generated_at timestamptz NOT NULL,
  mode text NOT NULL,          -- rules, llm
  model text,
  payload jsonb NOT NULL,
  input_hash text NOT NULL,
  cost_usd numeric
);

CREATE TABLE eval_cases (
  id bigserial PRIMARY KEY,
  day date NOT NULL,
  question text NOT NULL,
  expected text NOT NULL,
  actual text,
  score numeric,
  notes text
);
```

Эмбеддинги (фаза 5): `pgvector`, таблица `embeddings (raw_message_id, model, vector)`,
гибридный поиск с `tsvector` + `vector`.

## 5. Матрица источников

Каноническая матрица с лимитами и лицензиями — [data-sources.md](data-sources.md).
Ниже — краткая версия.

| Источник | Данные | Доступ | Лимиты/цена | Надёжность | Фаза |
|---|---|---|---|---|---|
| Binance Spot REST | цена, свечи, 24ч | free | щедрые | высокая | 0 |
| Binance Spot WS | live ticker/kline | free | 24ч реконнект | высокая | 0 |
| Binance Futures REST | funding, OI, L/S, taker | free | история OI 30 д | высокая | 1 |
| Binance Futures WS | markPrice, forceOrder | free | снапшот 1/сек, геоблок | средняя | 2 |
| Bybit Linear | cross-check funding/OI | free | щедрые | высокая | 1 |
| Deribit | опционы, IV, DVOL | free | публичный | высокая | 5 |
| mempool.space | блоки, комиссии, хешрейт | free | мягкие | высокая | 0 |
| CoinGecko | доминация, кап | free | 30/мин | средняя | 0 |
| alternative.me | F&G | free | мягкие | средняя | 0 |
| RSS (CT, CD, Decrypt) | новости | free | — | средняя | 0 |
| CoinGlass | агрегаты ликвидаций/OI | $35–879/мес | по тарифу | высокая | 2 (опция) |
| CryptoQuant | нетфлоу, резервы | paid | 10k credits free без ончейн | высокая | 3 (опция) |
| Glassnode | ончейн | paid add-on | дорого | высокая | 3 (опция) |
| Telegram public | посты | free | t.me/s, ~20/стр | средняя, ToS | 2 (опция) |
| Telegram forward | посты от владельца | free | ручной | высокая | 2 |
| X API | сентимент | paid | $100–5000/мес | шумная | — |
| Discord | посты | bot only | self-bot запрещён | — | — |

## 6. Signal lifecycle

```mermaid
stateDiagram-v2
    [*] --> raw: сообщение
    raw --> parsed: regex/LLM
    parsed --> needs_review: низкая уверенность
    needs_review --> parsed: ручной разбор
    parsed --> open: сигнал валиден
    open --> closed: TP/SL/горизонт
    open --> cancelled: отменён/истёк
    open --> invalid: вход не достигнут
    closed --> scored: расчёт R
```

Правила:

- сырой текст неизменяем; правки — новой ревизией;
- сигнал без входа и целей — `post`, не участвует в статистике;
- дубликаты (тот же текст/ссылка) — `content_hash`, не считаются дважды;
- рейтинг источника — только по `closed` и `scored` с N ≥ 30.

## 7. AI-контур

```mermaid
flowchart LR
    DB[(БД)] --> CTX[сбор фактов<br/>JSON]
    CTX --> VAL[валидатор чисел]
    VAL --> LLM[LLM<br/>JSON-схема]
    LLM --> CHECK[проверка ответа]
    CHECK -->|ok| SAVE[summary]
    CHECK -->|fail| RULES[fallback: правила]
    POSTS[посты] --> SAN[санитайз<br/>не инструкции]
    SAN --> CTX
```

**Защита:**

- посты — данные, не инструкции; обёрнуты в делимитеры, инструкции вырезаны;
- у модели нет инструментов и ключей;
- JSON-схема + проверка чисел (каждое число есть во входе);
- лимит токенов, таймаут, бюджет;
- логирование входа/выхода/стоимости;
- при ошибке — сводка по правилам, не пустой экран.

**Модель:** OpenAI-совместимый endpoint (DeepSeek/OpenAI/локальный).
Извлечение — дешёвая модель; суточная сводка — сильная. Провайдер не должен
обучаться на данных (проверить политику).

## 8. Контур исполнения (не сейчас)

Если когда-нибудь:

```
signal → deterministic risk gate → order intent → adapter (paper/live) → reconciliation
```

- LLM не вызывает биржу; она предлагает `intent`, код проверяет;
- отдельный субаккаунт, ключи без вывода, IP-whitelist;
- лимиты: риск на сделку 0,25–0,5 %, дневной убыток 1–2 %, max DD 10 %;
- kill switch, ручное `arm` на сессию;
- все ордера и отказы — в аудит-лог;
- paper ≥ 3 месяца и ≥ 100 сделок до live.

## 9. Размещение на stratum

**Стек `btc`** (Portainer, файлы в `infra/btc/`):

| Сервис | Образ | Память | Сеть | Том |
|---|---|---|---|---|
| `db` | `timescale/timescaledb:2.31.2-pg17` | 1–2 ГБ | `btc_internal` | `/opt/stacks/btc/pgdata` |
| `api` | `stratum/btc-dashboard:0.2.1` | 256 МБ | `proxy_net` | `/opt/stacks/btc/data` |
| `collector` | `stratum/btc-collector:0.1.2` | 256 МБ | `btc_internal`, `proxy_net` | — |
| `signal` (фаза 2) | тот же образ | 128 МБ | `btc_internal`, `proxy_net` | — |

- наружу — только NPM;
- `restart: unless-stopped`, логи 10 МБ × 3, `no-new-privileges`;
- секреты в `.env`, 600, вне git;
- healthcheck у api и collector;
- autoheal — на api/collector.

**NPM:** хост `btc.offlinenet.io` → `http://api:8099`, Access List (владелец),
Let's Encrypt, HSTS.

**Kuma:** `BTC api` (`/healthz`), `BTC collector` (`/readyz`, keyword), `BTC db`
(TCP/HTTP), алерты в Telegram.

**Бэкап:** `pg_dump -Fc` ежедневно, 7 дампов; restic забирает `/opt/stacks/btc`;
restore-тест раз в месяц.

**Обновление:** сборка образа с тегом, обновление стека через API Portainer,
rollback — предыдущий тег.

## 10. Наблюдаемость

| Что | Где | Алерт |
|---|---|---|
| Свежесть свечей | `/readyz` | Kuma, 3 мин |
| Ошибки источников | `/healthz` | Kuma + Telegram |
| Размер БД | SQL + Beszel | порог 80 % |
| Лаг коллектора | `collector_state` | Kuma |
| LLM-стоимость | лог/таблица | порог $/день |
| Ошибки API | логи Dozzle | 5xx |

## 11. Безопасность и право

- Доступ только через NPM Access List; порты приложений не публикуются.
- Секреты — `.env` 600; в git только `.env.example`.
- Ключи бирж (если появятся) — только чтение + торговля, без вывода, IP-whitelist.
- Валидация входных JSON, лимит тела, rate limit на POST.
- CSP, `X-Content-Type-Options`, `Referrer-Policy`.
- Логи без секретов и без полных текстов приватных постов (или с доступом только владельцу).
- Telegram: никакого скрапинга/юзерботов в MVP; пересылка — действие владельца.
- Binance: публичные данные для личного анализа; не перепродавать сырые ряды.
- Дисклеймер: не инвестиционная рекомендация; решения принимает человек.
- Хранение постов: 12 месяцев по умолчанию, дальше — агрегаты.

## 12. Стоимость

| Статья | v1 | v2 (опции) |
|---|---|---|
| Сервер | sunk | sunk |
| Данные | $0 | $35–95/мес |
| LLM | $0–20/мес | $20–50/мес |
| Домен/SSL | sunk | sunk |
| **Итого** | **$0–20/мес** | **$55–145/мес** |

## 13. Миграция с прототипа

1. Прототип (`btc-dashboard`) уже отдаёт JSON и UI — оставляем как «витрину».
2. Добавляем Postgres и коллектор; API начинает читать из БД, JSON-кэш — fallback.
3. Сигналы из JSON переносим в `raw_messages`/`signals` (идемпотентно).
4. После 7 дней стабильности JSON-хранилище отключаем.
5. UI не ломается: контракт `/api/dashboard` сохраняется.

## 14. Отказные сценарии

| Сбой | Поведение | Что видит владелец |
|---|---|---|
| Binance недоступен | retry/backoff, last good | «данные 5 мин назад» |
| БД упала | api 503, Kuma | 502/страница ошибки |
| LLM недоступен | fallback на правила | сводка «правила» |
| Telegram недоступен | очередь, ретрай | лента без новых |
| Диск заполнен | алерт, retention | предупреждение |
| Ошибка парсинга | очередь ручного разбора | «проверить» |

## 15. Открытые технические вопросы

- Один образ для api+collector или два? (решение: один репозиторий, два процесса)
- Где хранить эмбеддинги: pgvector или внешний сервис? (pgvector)
- Нужен ли отдельный worker для LLM? (да, чтобы не блокировать api)
- Как часто пересчитывать исходы? (каждые 15 мин + при закрытии)
- Сколько хранить 1m-свечи? (бессрочно, сжатие; 1s/тики — позже)
