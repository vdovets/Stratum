# Инвентарь

Обновлено: 2026-11-29.

## Сервер

| Параметр | Значение |
|---|---|
| Провайдер | Hostkey, Германия |
| IP | 82.23.177.216 |
| Конфигурация | 6 vCore / 12 ГБ RAM / 160 ГБ SSD |
| ОС | Ubuntu 26.04.1 LTS, hostname `stratum` |
| SSH | порт 2222, только ключ, пользователь `agent` |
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
| `core.offlinenet.io` | reg.ru | Dozzle (логи) |
| `code.offlinenet.io` | reg.ru | VS Code Server |
| `stratum.is` | Orangewebsite | парадный домен; почта и сервисы — Яндекс 360 (`Stratum@stratum.is`) |

Не трогаем: MX, SPF, DKIM, DMARC, `mail`, `smtp`, `pop`, корень и `www`.

## Стеки

| Стек | Контейнеры | Образы | Тома |
|---|---|---|---|
| `infra` | npm, autoheal | nginx-proxy-manager:2.17.1, autoheal:1.2.0 | `/opt/stacks/infra/npm` |
| `monitor` | kuma, dozzle | uptime-kuma:2.5.12, dozzle:v8.14.12 | `/opt/stacks/monitor/kuma` |
| `code` | code | code-server:4.146.0 | `/opt/stacks/code` |
| `dsh` | dsh | stratum/dsh:0.2.2-rc.5 (локальная сборка) | `/opt/stacks/dsh/home`, `/srv/stratum/volume` |
| вне стека | portainer | portainer-ce:2.45.4 | том `portainer_data` |

## Почта

| Адрес | Где | Как работает |
|---|---|---|
| `stratum@stratum.is` | Яндекс 360 | основной ящик, отправка через smtp.yandex.ru:465 |
| `alert@offlinenet.io` | reg.ru | приём писем с сайтов; забирается сборщиком Яндекса |
| `alerts` (алиас) | Яндекс 360 | копия/пересылка внутрь основного ящика |

## Внешние сервисы

| Сервис | Назначение |
|---|---|
| Яндекс 360 (`stratum.is`) | почта, Диск, Календарь, MCP-серверы (см. `docs/yandex360.md`) |
| Hostkey | VPS, снапшоты, консоль |
| reg.ru | DNS `offlinenet.io`, почта `alert@` / `security@` |
| DeepSeek Platform | API-ключи агентов |

## Мониторинг

| Сервис | Адрес | Назначение |
|---|---|---|
| Uptime Kuma | `status.offlinenet.io` | доступность сервисов, алерты в Telegram |
| Beszel | `beszel.offlinenet.io` | ресурсы сервера: CPU, память, диск, сеть |
| Portal | `core.offlinenet.io` | панель со ссылками (Access List) |
| Dozzle | `logs.offlinenet.io` | логи контейнеров (Access List) |
| Stub | `stratum.is` | заглушка основного домена |


Uptime Kuma, 6 мониторов: NPM, Portainer, Kuma, Dozzle (ждёт 401), SSH (порт), DSH (ждёт 401).
Алерты: Telegram-бот, тег `infra`.

## Бэкапы

restic, репозиторий `/opt/backups/restic`, таймер `stratum-backup.timer` в 03:30,
хранение 7 дней / 4 недели / 6 месяцев. Пароль — вне репозитория.

Офсайт: `stratum-offsite.py` упаковывает репозиторий в tar.gz и выгружает
на Яндекс Диск в `disk:/stratum-backups/`, хранится 7 архивов.
Подробности — `docs/offsite-backup.md`.
