# Каталог бесплатных индикаторов, систем, моделей и данных по крипте — 23.12.2026

Источник-запрос: присланный файл «индикторы от торговых клюбов, блогеров откуда угодно по криптовалютам которые, можно взять бесплато , модели математические и тд - Поиск в Go».
Машиночитаемый каталог: `data/free-systems-catalog.json`; сырой разбор: `data/google-search.txt`, `data/google-search-links.json`; парсер: [parse-google-mhtml.mjs](../parse-google-mhtml.mjs).

## 0. Что это за файл

Это **не PDF, а MHTML** (Chrome «Saved by Blink»): 1 863 570 байт, 85 MIME-частей, 3 HTML-части, 69 извлечённых ссылок (из них ~20 профильных, остальные — сервисы Google). Внутри — сохранённая 23.12.2026 выдача Google по запросу + **AI-обзор** и список источников.

Что говорит AI-обзор (по сути верно, с уточнениями ниже):
- **TradingView Community Scripts** — искать скрипты с пометкой Open-Source; авторы: **LuxAlgo** (бесплатная линейка SMC/ордер-блоки/ликвидность), **LazyBear** (Squeeze Momentum и сотни осцилляторов), **LonesomeTheBlue** (уровни, дивергенции, Volume Profile).
- **GitHub**: `pine-script-indicators` / `tradingview-indicators`; клоны платных (Market Cipher B = WaveTrend+MFI+RSI, VuManChu); боты+стратегии (**Freqtrade, Jesse, Hummingbot**); количественные модели (**GARCH, Kalman, коинтеграция**); библиотеки **pandas-ta** и **TA-Lib**.
- **Ончейн бесплатно**: **LookIntoBitcoin** (Pi Cycle Top, MVRV Z-Score, Puell Multiple, Stock-to-Flow, RHODL Ratio), **Checkonchain** (SOPR, realized price, активность холдеров), **Dune Analytics** (SQL-дашборды), **DefiLlama** (TVL, объёмы, funding, разлоки).
- **Деривативы**: **Coinglass / Hyblock Capital** — тепловые карты ликвидаций, long/short, CVD; базовые графики Coinglass бесплатны.
- **«Из закрытых клубов»**: три типа — «слитые» Pine-скрипты (Telegram/Reddit/GitHub), метрики деривативов с Coinglass/Hyblock, кастомные скринеры через API бирж (ccxt) на volume spike / OI jump.
- Сводная таблица AI-обзора: TradingView (Open-Source) → Pine; GitHub (Vumanchu, Market Cipher) → код; GitHub/scipy/statsmodels → Python; LookIntoBitcoin/Checkonchain → веб-графики; Dune/DefiLlama → SQL/API; Coinglass → веб-дашборд.

Уточнения по факту (проверено нами):
- **LookIntoBitcoin API — платный** (на странице `/api/docs/`: «Upgrade to the Pro Plan to generate your API key»), бесплатны только веб-графики.
- **Оригинальный репозиторий pandas-ta (twopirllc/pandas-ta) отдаёт 404**; на PyPI есть форк **pandas-ta-remake** (и другие), либо **TA-Lib**.
- **Coinglass**: веб-страницы бесплатны (проверено 200, ~410 КБ), API — с ключом/по плану; истории для бэктеста через бесплатный веб нет.
- **«Слитые» платные индикаторы** — это пиратство/нарушение лицензий; в открытом доступе есть **легальные клоны/реплики** (VuManChu Cipher B, WaveTrend), их и стоит брать.

## 1. Открытые индикаторы и скрипты (TradingView / зеркала)

| Система / индикатор | Автор / источник | Что внутри | Доступ | Ссылка | У нас |
|---|---|---|---|---|---|
| **Squeeze Momentum [LazyBear]** (TTM Squeeze) | LazyBear | Bollinger + Keltner (squeeze on/off), momentum-гистограмма, сигналы на снятие сжатия | open-source на TradingView; есть реплика Squeeze Verdict Lab с теми же формулами | tradingview.com (поиск «Squeeze Momentum LazyBear»); [реплика](https://in.tradingview.com/script/mzqmGyKd-Squeeze-Verdict-Lab-Squeeze-Momentum-Test-forexobroker/) | не тестировали |
| **WaveTrend (LazyBear)** и **VuManChu Cipher B** | LazyBear / VuManChu; клоны на GitHub | WaveTrend осциллятор (EMA10/EMA21 от hlc3, канал, cross), MFI, RSI, дивергенции, «золотые/мёртвые» кресты, сигналы Money Flow | open-source клоны: [fmzquant/strategies](https://github.com/fmzquant/strategies/blob/c85570707cb2e98ee736ca25512215f2604a6029/VuManChu%20Cipher%20B%20%2B%20Divergences%20Strategy.md), [shahzaib-574/MarketCipherTrading](https://github.com/shahzaib-574/MarketCipherTrading) (10★), [servosdesign/...Cipher-B](https://github.com/servosdesign/Bjorgum-RSI-x-Lean-VuManChu-Cipher-B) (1★) | не тестировали |
| **Volume Analysis — Heatmap & Volume Profile** | LonesomeTheBlue | Volume Profile до 25 строк, Value Area (VAH/VAL), POC, heatmap по цене/объёму | **open-source** | [TradingView](https://in.tradingview.com/script/lPEr4QCA-Volume-Analysis-Heatmap-and-Volume-Profile/) | VPVR/POC не тестировали |
| **Structure Break & Liquidity Sweep** | andriimelnykovenftw | swing-детект, снятие ликвидности (sweep), слом структуры (BOS), подтверждения | публичный скрипт | [TradingView](https://br.tradingview.com/script/IevJbc8C-structure-break-liquidity-sweep/) | SMC/структуру не тестировали |
| **Smart Money Concepts [LuxAlgo]** и SMC-индикаторы | LuxAlgo / community | Order Blocks, FVG, Liquidity, BOS/CHoCH, premium/discount, свипы; бесплатные версии/зеркала | открытые репозитории: [SmartMoneyConcepts-LuxAlgo](https://github.com/RouZuoMong2003/SmartMoneyConcepts-LuxAlgo) (49★), [AlphaCoreICT/AlphaCore](https://github.com/AlphaCoreICT/AlphaCore) (43★), [quantumalgo/smart-money-concepts-indicator](https://github.com/quantumalgo-official/smart-money-concepts-indicator) (31★), [kxngHADES/SMC-Marking](https://github.com/kxngHADES/SMC-Marking) (56★), [Ahmed-GoCode/Quant-Edge-Indicators](https://github.com/Ahmed-GoCode/Quant-Edge-Indicators) (87★) | не тестировали |
| **DJ PIVOTS** | Omorfus / David Dzhaparidze (@DJCapital_Online) | адаптивные пивоты/уровни R1…, реалтайм | open-source | [TradingView](https://www.tradingview.com/script/c6OHrjWd-DJ-PIVOTS/) | не тестировали |
| **TurtleTrade Multi-Timeframe Channel Filter** | ilyaexxx (сообщество Turtle Trade) | канальный фильтр входа по цене и волатильности, MTF-уровни, алерты | публичный TV; не самостоятельная система | [TradingView](https://www.tradingview.com/script/BHhQACL6-turtle-trade-multi-timeframe-channel-filter/) | не тестировали |
| **TURTLE Winter Zone v1.0** | Yard_turtle_trade | лог-модель цикла: Winter/Euphoria, накопление/перегрев BTC | публичный TV; макро-фреймворк | [TradingView](https://www.tradingview.com/script/tgfKZT3X-turtle-winter-zone-v1-0/) | Pi Cycle/Mayer частью в v5 |
| **HM 2026** | Sparkgrid | RSI(9)+EMA(3)+WMA(21) от RSI, 4 типа сигналов, дивергенции, режим | публичный TV | [TradingView](https://www.tradingview.com/script/BuMeyVR7-HM-2026-copy/) | не тестировали |
| **Trend Fusion** | EuphoriaTrade ([@euphoriatrade](https://t.me/euphoriatrade)) | адаптивная трендовая система | публичный TV + TG | [TradingView](https://www.tradingview.com/script/LiFQ10Nr-trend-fusion-ind/) | не тестировали |
| **ULTIMATE SYSTEM by MaLL** | MALL666 | HTF-структура, сентимент, 8-балльная макро-оценка BTC-2026 (candle/EMA/RSI/MACD/vol/Stoch/HH-LL) | публичный TV | [TradingView](https://www.tradingview.com/script/KUPh3MDZ-ULTIMATE-SYSTEM-by-MaLL/) | не тестировали |
| **Liquidity Sweep & Alligator Filter**; **M1 Scalping Alligator & Sweep** | moneyalwayseasycometome | SMC-свипы + Bill Williams Alligator, алерты; Sweep-зоны + Gapless + Alligator | публичные TV | [1](https://www.tradingview.com/script/dKlMdkzS-Liquidity-Sweep-Alligator-Filter-with-Telegram-Alerts/) · [2](https://www.tradingview.com/script/qU0ssxXf-M1-Scalping-Alligator-Sweep-Liquidity/) | не тестировали |
| **AllMA Trend Radar [trade_lexx]** | trade_lexx (YouTube+TG) | MA-пакет + RSI-фильтр (Buy 1–30 / Sell 70–100) | публичный TV | [TradingView](https://www.tradingview.com/script/y1vWtn7v-AllMA-Trend-Radar-trade-lexx/) | не тестировали |
| Каталоги TV | — | [TradingView Scripts](https://www.tradingview.com/scripts/) · [Crypto scripts](https://ru.tradingview.com/scripts/crypto/) | публично | ссылки | — |

## 2. GitHub / PyPI: боты, фреймворки, библиотеки (звёзды — на 23.12.2026)

| Проект | ★ | Что даёт | Ссылка | Статус у нас |
|---|---|---|---|---|
| **freqtrade-strategies** | 5 738 | готовые Python-стратегии для Freqtrade (Supertrend, MultiRSI, TrendRider, TWAP, AlmgrenChriss и др.) | [github](https://github.com/freqtrade/freqtrade-strategies) | не запускали (нет python3) |
| **Jesse** | 8 937 | Python-бот + бэктестер, полный цикл стратегий | [github](https://github.com/jesse-ai/jesse) | не запускали |
| **Hummingbot** | 21 854 | market making / arbitrage HFT-инфраструктура, CEX/DEX-коннекторы | [github](https://github.com/hummingbot/hummingbot) | не запускали |
| **ccxt** | 45 335 | единый API к 100+ биржам (данные/скринеры/ордера) | [github](https://github.com/ccxt/ccxt) | данные берём напрямую через API |
| **TA-Lib** | 1 784 | 150+ индикаторов и свечных паттернов, эталон формул | [github](https://github.com/TA-Lib/ta-lib) | формулы частично в base/v5 |
| **pandas-ta** (оригинал 404) / **pandas-ta-remake** | — | 130+ индикаторов по категориям (Candles 64 паттерна, Momentum, Trend, Volatility, Volume, Overlap, Cycles) | [PyPI pandas-ta-remake](https://pypi.org/project/pandas-ta-remake/) | не запускали |
| **Qlib** | 51 324 | AI-платформа для quant-инвестирования (Alpha158/360, ML/RL, бэктест) | [github](https://github.com/microsoft/qlib) | не запускали |
| **FinRL** | 17 374 | Reinforcement Learning для трейдинга | [github](https://github.com/AI4Finance-Foundation/FinRL) | не запускали |
| **vectorbt** | 10 266 | векторизованный бэктест/ресерч | [github](https://github.com/polakowo/vectorbt) | не запускали |
| **backtesting.py** | 9 460 | простой бэктест | [github](https://github.com/kernc/backtesting.py) | не запускали |
| **arch** | 1 731 | GARCH/ARCH-модели волатильности | [github](https://github.com/bashtage/arch) | не запускали |
| **pykalman** | 1 347 | фильтр Калмана / сглаживание / EM | [github](https://github.com/pykalman/pykalman) | не запускали |
| **cyqnt-trd** (nthu-chung/crypto_trading, MIT) | — | 56 TA + SMC (FVG, OB, BOS/CHoCH, Liquidity Sweeps, EQH/EQL, Premium/Discount), `smc_3confluence`/`smc_5confluence`, риск; 2505 тестов, 25/29 индикаторов lookahead-safe | [PyPI](https://pypi.org/project/cyqnt-trd/) · [github](https://github.com/nthu-chung/crypto_trading) | не запускали |
| **Alorse/pinescript-strategies** | 246 | 50+ Pine-стратегий и индикаторов; у автора бэктесты ($BTC daily) | [github](https://github.com/Alorse/pinescript-strategies) | внешний тест 48 стратегий: Sharpe −0.248 (2025–26) |
| **intelligent-trading-bot** | — | ML+FE фреймворк (PyPI): TA + экспертные фичи, 1-минутный анализ | [PyPI](https://pypi.org/project/intelligent-trading-bot/) | не запускали |
| **EODHDSignals** | — | бесплатный Telegram-бот с теханализом и бэктестом, open source | [гайд](https://eodhd.com/financial-apis/eodhdsignals-telegram-bot-user-guide) | — |
| **MarketCipherTrading / VuManChu** | 10 / 1 | открытые клоны Market Cipher B / VuManChu Cipher (WaveTrend+MFI+RSI+дивергенции) | [MarketCipherTrading](https://github.com/shahzaib-574/MarketCipherTrading) · [fmzquant](https://github.com/fmzquant/strategies/blob/c85570707cb2e98ee736ca25512215f2604a6029/VuManChu%20Cipher%20B%20%2B%20Divergences%20Strategy.md) | не тестировали |
| **statsmodels / scipy / hmmlearn / LightGBM / XGBoost / PyTorch** | — | эконометрика (коинтеграция, ARIMA/VAR), HMM, GBDT, нейросети (LSTM/GRU/TFT) | pypi.org | только логистика+GBDT у нас |

## 3. Бесплатные данные и метрики (проверено 23.12.2026)

| Источник | Что даёт | Доступ | Проверка | Статус у нас |
|---|---|---|---|---|
| **LookIntoBitcoin** | Pi Cycle Top, MVRV Z-Score, Puell Multiple, Stock-to-Flow, RHODL Ratio, 200W MA и др. (BTC) | веб-графики бесплатно; **API — только Pro (платно)** | `/api/docs/` 200: «Upgrade to the Pro Plan to generate your API key» | частично: Mayer/Pi в v5; MVRV/RHODL/SOPR — нет |
| **Checkonchain** | SOPR, realized price, STH/LTH, активность холдеров и др. (BTC) | бесплатные графики | 200 OK | не брали |
| **Dune Analytics** | бесплатные SQL-дашборды: притоки стейблкоинов, DEX-объёмы, smart money, accumulation tracker | веб/SQL бесплатно; API по ключу | 200; пример query `dune.com/queries/6963930/10877464` | не брали |
| **DefiLlama** | TVL, объёмы, стейблкоины, yields, разлоки | **бесплатный API** | 200: `stablecoins.llama.fi/stablecoins` 612 КБ | стейблкоины используем в v3+; остальное — нет |
| **Coinglass** | ликвидационные тепловые карты, funding, long/short, OI, CVD | веб бесплатно; API платный/по ключу | страница `LiquidationData` 200 (~410 КБ) | не брали (нет истории бесплатно) |
| **Hyblock Capital** | ликвидационные уровни/heatmaps, LS, CVD | есть free-план с лимитами | не проверяли | не брали |
| **Binance Vision / API** | aggTrades, 15m-метрики OI/LS/taker, funding, klines | бесплатно | используем (aggTrades 2 дня) | v2/v3/v4; aggTrades — только 2 дня |
| **Deribit API** | DVOL (дневная история), опционные цепочки (текущие), funding | бесплатно | DVOL работает | DVOL в v4; skew/GEX — нет |
| **FRED** | DXY, US10Y, WALCL, RRPONTSYD, WTREGEN, M2SL, SP500, USD/KRW | бесплатно (CSV) | 200 OK | v4 |
| **blockchain.com charts** | hash-rate, difficulty, mempool-size, miners-revenue (ok); n-unique-addresses, n-transactions, tx-volume-usd, fees, market-cap — 503 | бесплатно | 4 из 9 работают | hash/diff/miners/mempool/Puell в v4 |
| **alternative.me F&G** | индекс страха/жадности | бесплатно | используем | v1–v4 |
| **CoinGecko** | market_chart, объёмы | free: история ~365 дней | ограничение проверено ранее | не для 3 лет |
| **Coinbase / Upbit API** | цены для Coinbase Premium и Kimchi Premium | бесплатно | используем | v4 |
| **Wikipedia / Hacker News Algolia** | упоминания в интернете | бесплатно | используем | тест: сигнала нет |
| **mempool.space API** | мемпул, комиссии, блоки | бесплатно | не проверяли | — |
| **Farside** | потоки BTC/ETH ETF (веб) | веб бесплатно; API нет | не проверяли | нет |
| **Glassnode / CryptoQuant** | MVRV, SOPR, exchange netflow, whale ratio, LTH/STH cost, HODL waves, ETF flows | платно (free tier ограничен) | — | нет |
| **CoinMarketCap** | веб-дашборды (cycle indicators, F&G, altseason, dominance) | веб бесплатно; API по ключу | — | нет |

## 4. Математические модели (что можно взять бесплатно)

- **Волатильность**: GARCH/EGARCH/GJR-GARCH (`arch`), realized vol (RV, Parkin­son, Garman-Klass), IV (DVOL).
- **Фильтрация/режимы**: Kalman (`pykalman`), HMM/Markov-switching (`hmmlearn`), change-point (`ruptures`), regime-фильтры.
- **Парная торговля/коинтеграция**: Engle-Granger/Johansen (`statsmodels`), спред ETH/BTC, альт/ETH, lead-lag.
- **Эконометрика**: ARIMA/SARIMAX, VAR/VECM (`statsmodels`).
- **ML**: логистика (у нас), GBDT (у нас v5), XGBoost/LightGBM/CatBoost, Random Forest; LSTM/GRU/Transformer/TFT (PyTorch/TensorFlow); RL (FinRL), Qlib.
- **Бэктест/фреймворки**: Freqtrade, Jesse, vectorbt, backtesting.py, Hummingbot.
- **Микроструктура**: OFI (пробовали 2 дня), VPIN, Kyle's lambda, Glosten-Milgrom, Hawkes-процессы, Avellaneda-Stoikov market making.
- **Эконофизика**: Hurst, Lyapunov, Shannon/permutation entropy (энтропия в base), LPPLS (Sornette), вейвлеты/Фурье.
- **Портфель/риск**: mean-variance, risk parity, Kelly, sizing по волатильности, drawdown-контроль, CTA-тренд.

## 5. Клубы/блогеры и что реально бесплатно

- **Turtle Way** (Андрей Ядринцев, [@turtles_way](https://t.me/turtles_way), 32K): TurtleFilter/TurtleZone — закрыто, клуб TurtleTrade «бесплатно» за реф-регистрацию Bybit/BingX; **TurtleTrade MTF Channel Filter** и **TURTLE Winter Zone** — публичные скрипты TV. Сам автор: TurtleFilter — фильтр, не самостоятельный сигнал.
- **TV-блогеры**: Trade Lexx (`AllMA Trend Radar`), EuphoriaTrade (`Trend Fusion`), Sparkgrid (`HM 2026`), MALL666 (`ULTIMATE SYSTEM`), moneyalwayseasycometome (`Liquidity Sweep & Alligator`, `M1 Scalping`), ilyaexxx, Yard_turtle_trade, Omorfus (`DJ PIVOTS`).
- **Платно/по подписке**: Vilarso PRO (обзор: «стандартный скрипт»), StockGamblers (индикаторы «Аттрактор», «Levels», «Дельта» через Telegram-бота MarketScreenBot), Crypto Falcon (сигнальный канал).
- **Kharitonov Crypto** — бесплатный канал сигналов (обзор Traders Union 2026).
- **RichHE** (smart-lab) — ансамблевая ML-модель на минутной базе BTC/ETH с 2020, live-сигналы в TG.
- **Независимые проверки**: Freekonomist/Zenodo — 63 автора, 17 820 прогнозов (2017–2026): **51,9% верных**, только **24/63** обошли BTC, медиана подписчика $1 180 vs $1 272 BTC; 88 авторов в рейтинге, 8 — с жалобами на скам. OKX: 48 «инфлюенсерских» стратегий из Alorse/pinescript-strategies — в 2025–2026 лучший Sharpe **−0.248**, в 2022–2024 лучший +0.175.
- **«Слитые» платные индикаторы** — не используем (пиратство); берём легальные open-source клоны.

## 6. Сверка с нашим стендом (v1–v5) и что тестировать дальше

**Уже проверено (и что дало):**
- База 34 (EMA/RSI/MACD/BB/ATR/vol/энтропия/F&G/funding/час) — **53.21%** (15m), 51.63% (1h), 49.91% (1d).
- Свечи 18 паттернов, позиционирование ETH (OI/LS/taker/funding), BTC-контекст — v2: 52.95/52.02/48.38.
- Стейблкоины, «теория игр», вероятности — v3: 52.75/51.28/46.50.
- Ончейн BTC (hash/diff/miners/mempool/Puell), макро (DXY/US10Y/netliq/M2/SPX), DVOL, Coinbase/Kimchi — v4: 52.32/51.26/48.55.
- Классика из статей (StochRSI, Williams %R, ADX/DMI, OBV, ADL, CMF, RVOL, Ишимоку, Mayer, Pi Cycle) — v5 classic: 53.22/51.74/51.62 (1d незначимо, n=585); GBDT 52.74/51.42/48.38; пороговая торговля сокращает убыток, но плюс только на 16–81 сделке (шум).
- Упоминания Wikipedia/HN, свечные паттерны, LS/OI/funding, ratio BTC/ETH, тиковый OFI (2 дня) — без сигнала; carry funding — маленький плюс до издержек.

**Не проверено из найденного (можно тестировать без новых данных — формулы из OHLCV):**
1. **WaveTrend / VuManChu Cipher B** (EMA10/21 от hlc3, канал, MFI/RSI, дивергенции, сигналы).
2. **Squeeze Momentum** (BB/Keltner squeeze + momentum).
3. **Volume Profile / VPVR** (POC, VAH/VAL, узлы).
4. **SMC/ICT**: Order Blocks, FVG, BOS/CHoCH, liquidity sweeps, premium/discount, EQH/EQL (код в cyqnt-trd / TV / GitHub SMC-репах).
5. **Structure Break & Liquidity Sweep** (andriimelnykovenftw).
6. **Keltner/Donchian, Hull MA, Heikin-Ashi, пивоты DJ PIVOTS**.
7. **GARCH, Kalman, HMM, коинтеграция ETH/BTC, LPPLS, Hurst** — как отдельные модели/режимы.
8. **Мульти-модель**: logistic + GBDT + правила (ансамбль), walk-forward с издержками.

**Требует новых данных (главный потенциальный источник информации):**
- Стакан L2/L3 и тиковый order flow (OBI, VPIN, spoof/iceberg, CVD) — только живой сбор на ферме (Binance/Bybit/Deribit WS 24/7); исторических бесплатных данных нет.
- Ликвидации/heatmaps с историей — Coinglass/Hyblock платно/API; бесплатно только текущий веб.
- MVRV/SOPR/RHODL/realized price/LTH-STH/HODL waves — LookIntoBitcoin (веб; API Pro), Checkonchain (веб), Glassnode/CryptoQuant (платно).
- ETF-потоки (Farside веб), опционные skew/GEX (Deribit chain history — ограничено), CME basis (нет бесплатного API).
- Dune SQL может закрыть часть ончейн/стейблкоин-потоков (бесплатные запросы).

**План по логике:**
- **Сейчас (v6)**: добавить в стенд 15–20 признаков из открытых систем (WaveTrend/Cipher B, Squeeze, Volume Profile/POC, SMC-структура, Keltner/Donchian/Hull) + GARCH/Kalman-режим; прогнать walk-forward 15m/1h/1d. Ожидание: 50–55%, без прорыва — но закрывает вопрос по «лучшим бесплатным индикаторам».
- **Дальше (реальный шанс)**: 30–60 дней aggTrades Binance Vision (бесплатно) → CVD/OFI/крупные сделки на 15m/1h; живой сбор L2/ликвидaций на ферме; Dune SQL для потоков; длинная история (5+ лет) для проверки на бычьем рынке, чтобы не путать шорт-смещение с навыком.

## 7. Ограничения

- Присланный файл — MHTML-снимок Google-поиска, а не PDF; часть ссылок — сервисы Google, реальных источников ~20; AI-обзор может ошибаться.
- «Слитые» закрытые индикаторы не берём (юридически/этически); используем открытые клоны/реплики.
- Python-экосистема (Freqtrade, Jesse, cyqnt-trd, TA-Lib, pandas-ta) в этом окружении не запускается (нет python3) — логику нужно переводить в JS или запускать на другой машине.
- Бесплатные API часто ограничены (LookIntoBitcoin API — Pro; Coinglass API — платно; blockchain.com 4/9 метрик 503; CoinGecko 365 дней).
- Все цифры hit/AUC/net — из наших walk-forward тестов (v1–v5), а не из статей/обзоров.

## 8. Файлы

- Каталог: [docs/free-crypto-systems-catalog-2026-12-23.md](free-crypto-systems-catalog-2026-12-23.md)
- JSON: `data/free-systems-catalog.json`
- Сырой разбор присланного файла: `data/google-search.txt`, `data/google-search-links.json`, `data/google-search-main.html`
- Парсер MHTML: [parse-google-mhtml.mjs](../parse-google-mhtml.mjs)
- Предыдущие обзоры: [open-indicator-systems-2026-12-23.md](open-indicator-systems-2026-12-23.md), [analysis-indicator-articles-2026-12-23.md](analysis-indicator-articles-2026-12-23.md), [eth-predict-v5-2026-12-23.md](eth-predict-v5-2026-12-23.md)
