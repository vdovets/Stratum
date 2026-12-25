# План сборки софта стойки — 21.12.2026 (для сессии после приезда железа)

Контекст: на руках 2U-шлюз (DL380 Gen10, Proxmox, Tesla T4), 1U крипто-хаб (DL360 Gen10, 2× Xeon Gold 6138, 192 ГБ, 4×NVMe), 100G-коммутатор, Mac mini M4, T490.
Едут: 2× DGX Spark, Synology DS1621+ (48 ТБ), 5 апгрейдов хаба. VLAN 10/20/30 по «паспорту сети» из файла 2.

## Слой 0 — фундамент (день 1–2)
- 2U: Proxmox VE; ВМ gateway (OPNsense, Dual-WAN, WireGuard/AmneziaWG, Tor/I2P), ВМ ai-guard (Qwen/DeepSeek 14B на пробросе T4), ВМ ops (Prometheus+Grafana+Alertmanager+Vaultwarden). Единственный узел с белыми IP.
- 1U: Ubuntu 24.04 bare metal + Docker + LUKS2/TPM; cpuset: CPU1 (0-19,40-59) = ноды, CPU2 (20-39,60-79) = аналитика.
- Память 192 ГБ симметрично по 6 каналам; 100G QSFP28 во второй райзер (CPU2).
- Бэкапы: Synology RAID6/SHR-2 — снимки ВМ, channel.backup Lightning, дампы ClickHouse (cron).

## Слой 1 — данные (день 2–7)
- Ноды на CPU1 (docker-compose из файла 2): bitcoind (ZMQ rawtx/rawblock), Fulcrum, LND+ThunderHub, Liquid, LTC, BCH, Monero, Kaspa, TON Liteserver.
- Аналитика на CPU2: Redpanda (--smp 4, 8G), ClickHouse, Memgraph (memory-limit 100000), Python-парсер мемпула → топик btc.mempool.tx.
- Верификация: numactl --hardware && docker stats.

## Слой 2 — сканеры и сигналы (день 3–10) — готово из сессии
- cron на CPU2 + алерты в Telegram:
  - btc-signal.mjs — каждые 4 ч (режим тренда, размер слота, стоп 2×ATR)
  - defi-yield-scan.mjs — каждые 6–12 ч (переливы лендинга, спреды)
  - launch-scan.mjs — каждые 6–12 ч (новые протоколы/лаунчпады)
  - verify-20pct.mjs — еженедельно (кандидаты 20–30%)
  - strategy-model.mjs — ежемесячно (пересчёт портфеля)
- Заменить мемпул-прокси в btc-signal на свою ноду (getmempoolinfo/ZMQ).

## Слой 3 — боты (день 10–30) — дописать по готовым данным
- Кэрри-бот: фандинг Bybit (API уже в скриптах), дельта-нейтраль, размер по воле из btc-signal.
- LP-бот ребалансов (V3/Meteora): правила из lp-model.mjs, диапазон r от волатильности, приватные релеи Flashbots.
- Монитор health factor лупов (×2–3), авто-компаунд ревардов.
- ВСЁ в режиме «бумага» 30 дней; боевой запуск — только ручной кнопкой владельца.

## Слой 4 — ИИ (Spark, после доставки)
- Spark №1 (VLAN30): ИИ-студия/кодогенерация, связка с облачным DeepSeek через ai-guard.
- Spark №2 (VLAN20, глухой): крипто-оператор — ML-прогноз волатильности (обучение на ClickHouse), управление алгоритмикой, SQL/Cypher в ClickHouse/Memgraph.

## Слой 5 — управление и безопасность
- Mac mini: консоль macOS, Sparrow Wallet к Fulcrum, iCloud.
- T490: аварийный терминал VLAN10 (iLO), RDP, батарея 75–80%.
- Vaultwarden — все секреты; глухие VLAN; входящие порты только WireGuard; hot-wallet лимиты; ключи не покидают 1U/2U.

## Порядок по неделям
1) фундамент + ноды + мониторинг → 2) сканеры (готовы) → 3) бэктесты в ClickHouse → 4) боты на бумаге → 5) Spark-слой → 6) боевой запуск по кнопке.

## Принцип «ты и я»
- Я (агент): код, конфиги, доки, тесты, бэктесты.
- Ты (владелец): физика (сборка, кабели, ЦОД), доступы и секреты, решения о деньгах.
- Правило: ни один боевой ордер без твоего ручного подтверждения; сначала бумага, потом деньги.
