# Инвентарь

> Внутренние страницы проекта — на `core.offlinenet.io` (`docs/portal-map.md`).

Обновлено: 2026-12-06.

## Сервер

| Параметр | Значение |
|---|---|
| Провайдер | Hostkey, Германия |
| IP | 82.23.177.216 |
| Конфигурация | 6 vCore / 12 ГБ RAM / 160 ГБ SSD |
| ОС | Ubuntu 26.04.1 LTS, hostname `stratum` |
| SSH | порт 2222, только ключ, пользователь `agent`; ключи агента — `/opt/stacks/dsh/secrets/ssh` (в репозитории только симлинки) |
| Docker | 29.10.1, `proxy_net`, `live-restore` |

## Домены

| Домен | DNS | Назначение |
|---|---|---|
| `offlinenet.io` | reg.ru (ns1/ns2.hosting.reg.ru) | основной; корень и почта — на шаред-хостинге 31.31.196.78 |
| `*.offlinenet.io` | reg.ru | A-записи на 82.23.177.216 |
| `agents.offlinenet.io` | reg.ru | агент DSH |
| `status.offlinenet.io` | reg.ru | Uptime Kuma |
| `infra.offlinenet.io` | reg.ru | Portainer |
| `nginx.offlinenet.io` | reg.ru | Nginx Proxy Manager |
| `core.offlinenet.io` | reg.ru | портал/дашборд владельца (Access List) |
| `logs.offlinenet.io` | reg.ru | Dozzle (логи, Access List) |
| `code.offlinenet.io` | reg.ru | VS Code Server |
| `searxng.offlinenet.io` | reg.ru | свой метапоиск (SearXNG), Access List |
| `beszel.offlinenet.io` | reg.ru | ресурсы сервера (Beszel) |
| `counter.offlinenet.io` | reg.ru | счётчик посещений журнала (публичный, без Access List) |
| `btc.offlinenet.io` | reg.ru | BTC-дашборд, Access List |
| `stratum.is` | Orangewebsite (A → 82.23.177.216 с 2026-11-30) | парадный домен: заглушка на сервере, HTTPS; почта и сервисы — Яндекс 360 (`Stratum@stratum.is`) |
| `stratumuniverse.com` | Orangewebsite, NS icedns | заглушка, HTTPS (сертификат 15) |
| `stratumworld.com` | Orangewebsite, NS icedns | заглушка, HTTPS (сертификат 16) |
| `plane.offlinenet.io` | reg.ru (A → 82.23.177.216) | Plane CE — система задач, HTTPS; вход только участникам workspace |

Полная зона с резервными именами и странностями — `docs/dns-map.md`.

### Домены проекта Stratum One (куплены 09.12)

| Домен | DNS | Роль |
|---|---|---|
| `onestratum.com` | A → 95.163.244.138 (хостинг reg.ru) | главный: витрина и документация |
| `onestratum.ru` | пока без A-записи | RU-витрина |
| `onestratum.tech` | A → 95.163.244.138 | журнал/бортжурнал |
| `onestratum.pro`, `.net`, `.org`, `.io`, `.space` | A → 95.163.244.138 | защита марки и запасные |
| `stratumtasks.com` / `.ru` | A/AAAA на хостинге reg.ru / без записи | второе написание, защита |

Рабочие адреса — поддомены `stratum.is` (все живы с 09.12):

| Поддомен | Что | Чем |
|---|---|---|
| `one.stratum.is` | вход Stratum One | NPM host 18 → `stub:80`, серт 19, 200 |
| `docs.stratum.is` | документация | NPM host 19 → `portal:80`, серт 19, 200 |
| `api.stratum.is` | MCP-мост | NPM host 21 → `stratum-mcp:8090`, `/healthz` 200 (0.2.0) |
| `ai.stratum.is` | ИИ-сервисы | NPM host 20 → `stub:80`, серт 19, 200 |
| `spiral.stratum.is` | витрина Spiral Stratum | NPM host 22 → `spiral-site:80`, серт 20, 200 |

Сертификаты: `CR-17` (`npm-19`) — четыре имени, до 2027-03-09; `CR-18` (`npm-20`) —
`spiral.stratum.is`, до 2027-03-09. Записи DNS добавлял владелец в Orangewebsite
(A → 82.23.177.216); `bot.spiral` есть, маршрута пока нет.

### Telegram · Stratum One (создано 09.12)

| Объект | Имя | Состояние |
|---|---|---|
| канал | `@mystratum` («Onestratum») | публичный |
| группа | `@onestratum` | публичная; боты пока не добавлены |
| бот | `@onestratum_bot` | создан, токен не заведён в мост |
| бот-алерты | `@onestratum_alert_bot` | создан, к Kuma не подключён |
| бот-агент | `@onestratum_agent_bot` | создан, второй инстанс моста не поднят |

### Telegram · Spiral (создано 09–10.12)

| Объект | Имя | Состояние |
|---|---|---|
| username | `@spiral_stratum` | занят |
| канал | `@spiral_stratum_one` | публичный |
| группа | `@spiral_stratum_my` | публичная; боты пока не добавлены |
| бот-центр | `@Spiral_stratum_bot` | создан, к мосту не подключён |
| бот-агент | `@Spiral_agent_bot` | создан, к мосту не подключён |
| бот-алерты | `@Spiral_alert_bot` | создан, к Kuma не подключён |
| запас | `@Spiral_mini_bot` | занят 11.12; пауза (промо/план-режим позже) |

Premium для этих имён не понадобился; подключение ботов — отдельная фаза.
Подключение ботов — отдельная фаза: второй инстанс моста и отдельные темы
(иначе два бота пишут в одну тему и путают сессии).

Не трогаем: MX, SPF, DKIM, DMARC, `mail`, `smtp`, `pop`, корень и `www`.

## Стеки

| Стек | Контейнеры | Образы | Тома |
|---|---|---|---|
| `infra` | npm, autoheal | nginx-proxy-manager:2.17.1, autoheal:1.2.0 | `/opt/stacks/infra/npm` |
| `monitor` | kuma, dozzle | uptime-kuma:2.5.12, dozzle:v8.14.12 | `/opt/stacks/monitor/kuma` |
| `code` | code | code-server:4.146.0 | `/opt/stacks/code` |
| `dsh` | dsh | stratum/dsh:0.2.2-rc.5-pwm (локальная сборка) | `/opt/stacks/dsh/home`, `/srv/stratum/volume` |
| `tgbridge` | tgbridge | stratum/dsh:0.2.2-rc.5-pwm | `/opt/stacks/tgbridge/data`, `/opt/stacks/dsh/home` |
| `tgbridge-test` | tgbridge-test | stratum/dsh:0.2.2-rc.5-pwm | `/opt/stacks/tgbridge-test/data`, `/opt/stacks/dsh/home` |
| `stt` | stt | onerahmet/openai-whisper-asr-webservice:v2.0.1 (digest, faster-whisper small) | `/opt/stacks/stt/cache` |
| `search` | search | searxng/searxng:2026.11.30-ac80ddb03 (digest) | `/opt/stacks/search/config` |
| `search-mcp` | search-mcp | node:22-alpine | `/opt/stacks/search-mcp/data` |
| `beszel` | beszel, beszel-agent | beszel:0.21.2 | — |
| `portal` | portal | nginx:1.27-alpine | `/opt/stacks/portal/html` |
| `spiral-site` | spiral-site | nginx:1.27-alpine | `/opt/stacks/spiral-site/html` |
| `stub` | stub | nginx:1.27-alpine | — |
| `counter` | counter | python:3.13-slim | `/opt/stacks/counter/{app,data}` |
| `btc` | btc-dashboard, btc-db, btc-collector | stratum/btc-dashboard:0.2.1, timescale/timescaledb:2.31.2-pg17, stratum/btc-collector:0.1.2 | `/opt/stacks/btc/{data,pgdata}` |
| — | GeoIP счётчика | DB-IP Lite country + city | `/opt/stacks/counter/data/geoip.csv` (30 МБ), `geoip-city.csv` (636 МБ) + кеш `geoip-city.csv.bin` (182 МБ) |
| вне стека | portainer | portainer-ce:2.45.4 | том `portainer_data` |

## Почта

| Адрес | Тип | Где | Как работает |
|---|---|---|---|
| `stratum@stratum.is` | ящик | Яндекс 360 | основной, отправка через smtp.yandex.ru:465 |
| `core@stratum.is` | адрес-алиас | Яндекс 360 | портал-цикл, тег `[CORE]` (создан 09.12) |
| `info@stratum.is` | алиас | Яндекс 360 | сайт и журнал |
| `alert@stratum.is` | алиас | Яндекс 360 | алерты, тег `[CORE-ALERT]` |
| `github@stratum.is` | алиас | Яндекс 360 | GitHub-цикл, тег `[GH]` |
| `offlinenet_io@stratum.is` | алиас | Яндекс 360 | обратный адрес домена |
| `alert@offlinenet.io` | ящик | reg.ru | приём писем с сайтов, сборщик Яндекса |
| `security@offlinenet.io` | ❓ ящик или алиас | reg.ru | служебный адрес с сайта; уточнить в панели |

Все адреса и алиасы `@stratum.is` смотрят в основной ящик `stratum@stratum.is`.
Ящики `@offlinenet.io` живут на reg.ru и забираются сборщиком. Теги в темах —
большими буквами: `[CORE]`, `[CORE-IDEA]`, `[CORE-ALERT]`, `[GH]`, `[GH-IDEA]`.

## Внешние кабинеты

Входы наружу: где мы зарегистрированы и что там держим. Паролей здесь нет —
только место, где лежит ключ (`docs/access.md`).

| Сервис | Вход | Что держим | Где ключ |
|---|---|---|---|
| GitHub | https://github.com/vdovets/Stratum | код, PR, CI, история | deploy key `/root/.ssh/github_deploy` |
| Hostkey | https://hostkey.ru | VPS, снапшоты, консоль, 2FA | менеджер паролей |
| reg.ru | https://www.reg.ru | DNS `offlinenet.io`, почта `alert@` / `security@`, шаред-хостинг журнала, FTP | менеджер паролей |
| Orangewebsite | https://www.orangewebsite.com | домены `stratum.is`, `stratumuniverse.com`, `stratumworld.com` | менеджер паролей |
| Яндекс 360 | https://admin.yandex.ru | почта, Диск, Календарь, Телемост, сотрудники, MCP | `docs/yandex360.md`, менеджер паролей |
| DeepSeek Platform | https://platform.deepseek.com | API-ключи моделей | `/opt/stacks/dsh/secrets/deepseek.env` |
| Google AI Studio | https://aistudio.google.com | ключ Gemini | env стеков `dsh` и `tgbridge` в Portainer |
| Telegram | https://web.telegram.org | бот `@stratumagent_bot`, группа, канал `@stratum_ai` | `/opt/stacks/tgbridge/secrets/bridge.env` |

## Мониторинг

| Сервис | Адрес | Назначение |
|---|---|---|
| Uptime Kuma | `status.offlinenet.io` | доступность сервисов, алерты в Telegram |
| Beszel | `beszel.offlinenet.io` | ресурсы сервера: CPU, память, диск, сеть |
| Portal | `core.offlinenet.io` | панель со ссылками (Access List) |
| Dozzle | `logs.offlinenet.io` | логи контейнеров (Access List) |
| Stub | `stratum.is` | заглушка основного домена |

Uptime Kuma, 19 мониторов (2026-12-09), у всех есть владелец: NPM, Portainer,
Kuma, Dozzle, SSH (порт 2222), DSH (ждёт 401), Beszel, Portal (ждёт 401), Logs,
Stub `stratum.is`, SearXNG (`https://searxng.offlinenet.io`, ждёт 401),
Бэкап restic (push), BTC dashboard, BTC collector, Counter, Telegram-бот
(`http://tgbridge:8098/health`) и тестовый мост `Telegram bot (test)`
(`http://tgbridge-test:8098/health`, в публичную статус-страницу не входит) и
push-монитор «Антивирус сайтов (неделя)» (id 20).
Дубль «Telegram bot» (id 12) удалён 2026-12-03; на публичной странице 20 строк (09.12 добавлен монитор «Ротация токенов stratum», id 22).

У всех HTTP-мониторов включено «Certificate Expiry Notification = 21 день» (2026-11-30):
алерт уходит за три недели до окончания сертификата в Telegram (личка и тема «Алерты») и на email.
Статус-страница `status.offlinenet.io/status/stratum` — группа «Сервисы» (опубликована).

## Сертификаты

Nginx Proxy Manager, Let's Encrypt, автопродление включено. Сроки на 2026-12-03:

| Сертификат | Хост(ы) | Действует до |
|---|---|---|
| 1 | nginx.offlinenet.io | 2027-02-25 |
| 2 | infra.offlinenet.io | 2027-02-25 |
| 3 | status.offlinenet.io | 2027-02-25 |
| 4 | core.offlinenet.io | 2027-02-25 |
| 5 | code.offlinenet.io | 2027-02-25 |
| 6 | agents.offlinenet.io | 2027-02-26 |
| 8 | beszel.offlinenet.io | 2027-02-27 |
| 9 | logs.offlinenet.io | 2027-02-27 |
| 10 | stratum.is, www.stratum.is | 2027-02-27 |
| 12 | searxng.offlinenet.io | 2027-02-28 |
| 13 | btc.offlinenet.io | 2027-02-28 |
| 14 | counter.offlinenet.io | 2027-03-02 |
| 15 | stratumuniverse.com, www | 2027-03-03 |
| 16 | stratumworld.com, www | 2027-03-03 |
| 17 | mcp.offlinenet.io | 2027-03-06 |
| 18 | plane.offlinenet.io (выпущен 2026-12-08, хост 17) | 2027-03-08 |

## Таймеры

| Таймер | Когда | Что делает |
|---|---|---|
| `stratum-backup.timer` | ежедневно 03:30 | restic + офсайт на Яндекс Диск |
| `btc-db-dump.timer` | ежедневно 03:10 | `pg_dump -Fc` базы BTC |
| `geoip-update.timer` | 1-го числа месяца | GeoIP DB-IP для `counter`, затем его перезапуск |
| `stratum-antivirus-reminder.timer` | ежедневно 09:00 CET (10:00 МСК) | пинг монитора Kuma id 20: отметка старше 7 дней → `DOWN` + алерт «пора проверить антивирус»; `docs/kuma-antivirus.md` |
| `stratum-token-rotation.timer` | ежедневно 04:20 CET (05:20 МСК) | ротация токенов моста с окном; на любом исходе пинг push-монитора Kuma «Ротация токенов stratum» → Telegram «Алерты» (монитор и секрет — после «да», порядок в `docs/kuma-rotation.md`); `docs/stratum-mcp-tokens.md` |

Ручной запуск GeoIP и проверка — `docs/runbook.md`.

## Бэкапы

BTC: `btc-db-dump.timer` в 03:10, дампы `pg_dump -Fc` в `/opt/stacks/btc/backup`;
хранится до 7 последних (на 2026-12-03 — 4).

restic, репозиторий `/opt/backups/restic`, таймер `stratum-backup.timer` в 03:30,
хранение 7 дней / 4 недели / 6 месяцев. Пароль — вне репозитория.

`counter.db` восстановлением проверен 2026-12-03: `restic dump`, integrity ok.

Офсайт: `stratum-offsite.py` упаковывает репозиторий в tar.gz и выгружает
на Яндекс Диск в `disk:/stratum-backups/`, хранится 7 архивов. Скрипт живёт в
репозитории (`infra/backup/stratum-offsite.py`), на сервере —
`/usr/local/bin/stratum-offsite.py`. Ротация трогает только файлы
`restic-*.tar.gz`; каталоги `keys`, `chat`, `archive` не удаляются никогда
(инцидент 2026-12-02, тест `infra/backup/test_offsite.py`).
Подробности — `docs/offsite-backup.md`.

Portainer: снимок тома `/data` — `scripts/portainer-backup.mjs`,
хранится в `/workspace/backups/portainer/` (7 последних, 600, в `.gitignore`,
уходит в офсайт с ночным restic). Внутри — `portainer.db` и compose-файлы всех
стеков. Восстановление — `docs/portainer-2fa.md`.

## Вход

| Что | Адрес | Механизм |
|---|---|---|
| Веб-агент | `agents.offlinenet.io` | токен-ссылка из `dsh web` / бота `/link`, дальше cookie |
| Portainer | `infra.offlinenet.io` | пароль; 2FA — Authelia (готово в репо: `docs/authelia.md`) |
| Nginx Proxy Manager | `nginx.offlinenet.io` | пароль + **TOTP-2FA включена 2026-12-13** владельцем; резервные коды — в менеджере паролей. Потеря второго фактора = потеря доступа к маршрутам, восстановление — руками на сервере |
| С телефона (iOS) | там же | PWA: «Стратум» со своей иконкой (плагин `@stratum/pwa-brand`, 06.12) — «Поделиться → На экран Домой» после входа в Safari, `docs/pwa-ios.md` |

## Проверки хостинга

| Проверка | Где | Периодичность | Последний раз |
|---|---|---|---|
| Антивирусная проверка сайтов | Рег.ру → Хостинг → Антивирус (`u3518569`) | автоматически ежедневно + ручной запуск; **напоминание: таймер `stratum-antivirus-reminder.timer` + push-монитор Kuma id 20 «Антивирус сайтов (неделя)» → Telegram «Алерты»** (`docs/kuma-antivirus.md`; выкачено 06.12) | 2026-12-16 20:24 — «Вирусов нет» со слов владельца (после рестарта, ручной запуск 20:21; бекап делается); отметка `/var/lib/stratum/antivirus-check` 18:24 CET (`scripts/antivirus-check-mark.sh --status`) |
| Резервные копии хостинга | Рег.ру → Бэкапы (`backup213.hosting.reg.ru`) | ежедневно 00:00–02:00 МСК | 2026-12-05 — есть снимки аккаунта, файлов и БД |

## Хост: только с сервера (снято 2026-12-12)

Эти факты не видны через Portainer, Kuma и `ops-runner` — их снимали по SSH
(`agent@stratum`, порт 2222) в рамках [ревизии хоста](host-review-2026-12-12.md).
Перепроверять при каждой ревизии: то, что не проверено, считается неизвестным.

| Что | Значение 2026-12-12 | Как смотреть с хоста |
|---|---|---|
| ОС и ядро | Ubuntu 26.04.1 LTS, `7.0.0-44-generic` | `lsb_release -ds` |
| UFW (файрвол) | `active` | `sudo ufw status` |
| fail2ban | `active` | `systemctl is-active fail2ban` |
| Автообновления безопасности | `unattended-upgrades` `active` | `systemctl is-active unattended-upgrades` |
| Перезагрузка требуется | нет (файла `/var/run/reboot-required` нет) | `cat /var/run/reboot-required` |
| Ожидают обновления | 7 пакетов | `apt-get -s upgrade \| grep -c ^Inst` |
| Нагрузка и память | load 1.14 / 1.62 / 1.65 на 6 ядрах; память 6.5 из 11.1 ГБ (59%) | `ops-runner` → `resources` |
| Аптайм | 14 дней 16 часов | `uptime` |

Ночная проверка этих же цифр (диск, контейнеры, Kuma, код бэкапа) — регламент
«Хост», [docs/host/README.md](host/README.md).
