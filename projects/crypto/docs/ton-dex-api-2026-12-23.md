# Проверка: TON, DEX-контракты и автоматизация скриптом

Дата: 2026-12-23. Проверено живыми запросами (curl) + документацией.

## Короткий вердикт

**Ты прав в главном:** TON — это блокчейн (L1 с TVM), на нём есть DEX-протоколы со своими смарт-контрактами, у них есть открытые HTTP API и SDK, и торговлю/данные можно автоматизировать скриптом без оболочки: API даёт котировки/пулы, SDK строит сообщение, кошелёк подписывает ключом, транзакция уходит в сеть.

**Уточнения, которые важны:**
1. TON сам по себе — не биржа. «Тон-декс» — это отдельные протоколы: **STON.fi** (AMM, контракты Router/Pool/LpAccount/LpWallet/Vault, v1 и v2), **DeDust** (AMM Protocol 2.0), **Bidask** (CLMM DEX). У каждого свои контракты и свой API.
2. Это не CEX-API «поставь ордер и жди»: на AMM-деках (STON.fi, DeDust) **нет ордербука и лимитных ордеров** — только свопы по пулу с комиссией пула (у STON.fi конфигурируемая, у DeDust в пулах видно tradeFee 0.25%) + газ TON + слиппедж. «Грид на стакане» на AMM так не сделать: лимитки надо эмулировать свопами по уровням, экономика хуже.
3. **Плеча на STON.fi/DeDust нет** — спот и LP. Для «ставки в рост/падение с плечом» на TON нужен отдельный перп-протокол: **Storm Trade** (ордербук + кросс-маржа, до 50×, по данным Messari/сообществ), лендинг — **EVAA Protocol**. То есть твоя схема «лонг + шорт с плечом» на TON — это не DEX-контракт, а перп-площадка (или CEX).
4. Автоматизация: TON Connect (кошелёк пользователя), TON Core `WalletContractV4` (подпись ключом на сервере), TonWeb V4R2, Python `tonutils` — всё позволяет боту подписывать и отправлять транзакции без UI. Ключи на сервере = кастодиальный риск.

## Что проверено live (2026-12-23)

| Что | URL | Ответ |
|---|---|---|
| STON.fi API assets | `https://api.ston.fi/v1/assets` | HTTP 200, ~20.1 МБ JSON |
| STON.fi API markets | `https://api.ston.fi/v1/markets` | HTTP 200, ~5.3 МБ JSON |
| DeDust API pools | `https://api.dedust.io/v2/pools` | HTTP 200, ~25.0 МБ JSON (пример пула: tradeFee 0.25) |
| TON Center (RPC) | `https://toncenter.com/api/v2/getMasterchainInfo` | HTTP 200, ok:true, seqno ~113.6M |
| TON API (индексер) | `https://tonapi.io/v2/status` | HTTP 200, rest_online:true |
| Binance стакан ETHUSDT (для сравнения) | `/api/v3/depth?limit=5` | bid 1519.91 / ask 1519.92 → спред ~0.066 б.п. |

## STON.fi: что есть в API и контрактах

- Base URL: `https://api.ston.fi`; документация: [docs.ston.fi](https://docs.ston.fi/developer-section/dex/api/reference.md), Swagger `https://api.ston.fi/swagger-ui/`, Redoc `https://api.ston.fi/redoc`.
- REST v1 (из офиц. reference): `POST /v1/swap/simulate`, `POST /v1/reverse_swap/simulate`, `GET /v1/swap/status`, `GET /v1/routers`, `GET /v1/markets`, `GET /v1/assets`, `GET /v1/pools`, `GET /v1/pools/by_market/{asset0}/{asset1}`, `GET /v1/farms`, `GET /v1/wallets/{address}/assets|pools|operations|...`, `GET /v1/stats/dex|pool|operations`. Официально заявлено: rate limits сейчас нет.
- Контракты v2: Router, Pool, LpAccount, LpWallet, Vault; опкоды и примеры сообщений в docs (swap через перевод jetton на Router/Vault с payload); v1 — Router/Pool/LpAccount/LpWallet.
- SDK: TypeScript `@ston-fi/sdk` (прямой DEX), `@ston-fi/api`, агрегатор Omniston (WebSocket JSON-RPC v1beta8 и gRPC). Отправка: TON Connect, TON Core, TonWeb.
- Комиссия: per-pool configurable (в docs «Fees»); на свопе платится комиссия пула + газ.

## DeDust

- AMM DEX «built natively on TON Blockchain» (docs.dedust.io), ликвидность в пулах, SDK для свопов/ликвидности.
- REST: `https://api.dedust.io/v2/pools` (200 OK, 25 МБ). Поля пула: address, lt, type, totalSupply, tradeFee (0.25), assets (native/jetton).
- Контракты/язык: TON, TVM; в cookbook Tact показан пример свопа через пул (NativeSwap, poolAddress, value = сумма+газ).

## Bidask, Storm Trade, EVAA

- **Bidask** — CLMM DEX на TON (концентрированная ликвидность, диапазоны LP), анонс TON Foundation: [ton.org/en/future-giants-bidask](https://ton.org/en/future-giants-bidask).
- **Storm Trade** — перп-площадка на TON: лидер по перпам, ордербук + кросс-маржа, до 50× (Messari State of TON Q1 2026; обзоры). Их собственный API/контракты я live не проверял — это следующий шаг, если нужно.
- **EVAA Protocol** — основной лендинг/займы на TON (Messari); используется как источник плеча/LP-залога (EVAA LP Pool со Storm Trade/DeDust LP).

## Итог по твоей идее «бот на TON DEX»

- Данные и котировки скриптом — да, всё открыто (STON.fi/DeDust/tonapi/toncenter).
- Сделки скриптом — да, через подпись ключом и отправку сообщения в контракт; но это блокчейн-транзакция со газом и задержкой, не HFT-API.
- «Грид на стакане» — на STON.fi/DeDust не ордербук; на Storm Trade ордербук есть, но API надо проверять отдельно.
- Плечо длинная/короткая с хеджем — только через перп-протокол (Storm Trade) или CEX; на AMM — нет.
- Юридически: самокастодиальный DEX, налоги на крипто-прибыль; ключи/мнемоники на сервере — риск потери; контрактный риск и риск ликвидности/слиппеджа остаются.

Простыми словами: TON — это блокчейн, а DEX на нём — не одна биржа, а несколько протоколов (STON.fi, DeDust, Bidask) со своими контрактами; у STON.fi и DeDust есть открытые HTTP API и SDK, и скрипт реально может сам получать котировки, подписывать ключом и отправлять свопы — проверил 5 живых API (все 200). Но на AMM-деках нет стакана и лимитных ордеров, а плеча нет вообще; для «лонг+шорт с плечом» нужен перп-протокол Storm Trade (или CEX), и ключи на сервере — это риск.
