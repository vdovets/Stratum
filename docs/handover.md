# Передача проекта: состояние на 2026-12-03

> Документ для новой сессии агента. Здесь всё, что нужно, чтобы продолжить без чтения
> чата. Актуальные детали — `docs/architecture-map.md` (карта), `docs/inventory.md`
> (инвентарь), `docs/recon/matrix.md` (сверка).

## Что построено

Сервер **stratum** (Hostkey, Германия): 6 vCPU / 12 ГБ / 160 ГБ, Ubuntu 26.04.
Доступ владельца: `ssh -p 2222 -i ~/.ssh/id_ed25519_hostkey_de agent@82.23.177.216` (только ключ).
Доступ агента (изнутри контейнера `dsh`): API Portainer (`/run/secrets/portainer-token`) +
`scripts/ct-exec.mjs` для разовых команд в контейнерах; SSH-ключ `ops/ssh/id_ed25519_stratum`
авторизован в `agent@stratum` (вход и `sudo` проверены) — см. `docs/decisions/0002-agent-access.md`.

### Стеки (Portainer, `infra.offlinenet.io`)

14 стеков плюс Portainer вне стеков. Полный состав и данные — `docs/architecture-map.md`.

| Стек | Что | Образы |
|---|---|---|
| `infra` | NPM, autoheal | nginx-proxy-manager:2.17.1, autoheal:1.2.0 |
| `monitor` | Uptime Kuma, Dozzle | uptime-kuma:2.5.12, dozzle:v8.14.12 |
| `code` | VS Code Server | code-server:4.146.0 |
| `dsh` | агент DSH (web) | stratum/dsh:0.2.2-rc.5-pwm |
| `tgbridge` | Telegram-мост | stratum/dsh:0.2.2-rc.5-pwm |
| `tgbridge-test` | полигон бота | stratum/dsh:0.2.2-rc.5-pwm |
| `stt` | локальный whisper | openai-whisper-asr-webservice:v2.0.1 (digest) |
| `search` | SearXNG | searxng/searxng:2026.11.30-ac80ddb03 (digest) |
| `search-mcp` | MCP-поиск и история | node:22-alpine |
| `beszel` | ресурсы сервера | beszel:0.21.2 |
| `portal` | панель `core` | nginx:1.27-alpine |
| `stub` | заглушки доменов | nginx:1.27-alpine |
| `counter` | счётчик журнала | python:3.13-slim |
| `btc` | BTC dashboard + TimescaleDB + collector | stratum/btc-dashboard:0.2.1, timescaledb:2.31.2-pg17, stratum/btc-collector:0.1.2 |
| вне стеков | Portainer | portainer/portainer-ce:2.45.4 |

### Домены

| Домен | Что | SSL |
|---|---|---|
| `agents.offlinenet.io` | агент DSH | Let's Encrypt |
| `code.offlinenet.io` | редактор | Let's Encrypt |
| `core.offlinenet.io` | портал (Access List) | Let's Encrypt |
| `logs.offlinenet.io` | Dozzle (Access List) | Let's Encrypt |
| `infra.offlinenet.io` | Portainer | Let's Encrypt |
| `nginx.offlinenet.io` | NPM | Let's Encrypt |
| `status.offlinenet.io` | Kuma | Let's Encrypt |
| `beszel.offlinenet.io` | ресурсы сервера | Let's Encrypt |
| `searxng.offlinenet.io` | SearXNG (Access List) | Let's Encrypt |
| `btc.offlinenet.io` | BTC-дашборд (Access List) | Let's Encrypt |
| `counter.offlinenet.io` | счётчик журнала | Let's Encrypt |
| `offlinenet.tech` | журнал (хостинг reg.ru) | Let's Encrypt |
| `stratum.is` | заглушка | Let's Encrypt |
| `stratumuniverse.com` | заглушка | ждёт DNS |
| `stratumworld.com` | заглушка | ждёт DNS |

## Агент

- DSH 0.2.2-rc.5-pwm, профиль web, mini app, Telegram-мост с темами.
- Модели: DeepSeek, Gemini 2.5 Flash/Pro, OpenRouter.
- MCP: Яндекс 360 — Диск, Календарь, Почта, Телемост, Админ.
- Бот: 54 команды, дуплекс с вебом, вопросы с кнопками, прогресс, роли, напоминания,
  голосовые с подтверждением распознавания, `/area` для областей.
- Код моста — `projects/tgbridge/src/` (см. `projects/tgbridge/CONTEXT.md`),
  деплой — `scripts/deploy-tgbridge.sh`.
- Бот — тонкий клиент API процесса web (дуплекс с веб-интерфейсом): транспорт `api`,
  откат `BRIDGE_TRANSPORT=headless`. Логи сессий в API не отправляются.
- Поиск: свой SearXNG (`searxng.offlinenet.io`, Access List) + MCP-инструмент `search`;
  история — `searxng.offlinenet.io/history`.
- Полигон: `tgbridge-test`, отдельный бот и группа; правила — `docs/polygon.md`.

## Мониторинг

- Kuma: 17 мониторов в базе, 16 на публичной странице (тестовый мост исключён).
  Уведомления — Telegram (личка, тема «Алерты»), email.
- «Certificate Expiry Notification = 21 день» включено у всех HTTP-мониторов.
- Beszel: графики CPU/RAM/диска; Dozzle — логи; `/health` бота — через ops-runner.

## Бэкапы и таймеры

- restic `/opt/backups/restic`, ежедневно 03:30, хранение 7/4/6; офсайт — tar.gz
  на Яндекс Диске, 7 архивов. Подробности — `docs/offsite-backup.md`.
- `btc-db-dump.timer` — ежедневно 03:10, `pg_dump -Fc` в `/opt/stacks/btc/backup`,
  до 7 дампов.
- `geoip-update.timer` — 1-го числа месяца, GeoIP для `counter`; ручной запуск
  и проверка — `docs/runbook.md`.
- `counter.db` восстановлением не проверялся; restore дампа `btc-db` — тоже долг.

## Почта

- `stratum@stratum.is` — Яндекс 360, отправка через `smtp.yandex.ru:465`.
- `alert@offlinenet.io` — reg.ru; Яндекс-сборщик забирает письма по IMAP
  (`imap.hosting.reg.ru:993`) и позволяет отправлять от этого адреса через
  SMTP `mail.hosting.reg.ru:587`.
- Все сайты шлют письма на `alert@offlinenet.io`.

## Публичное

- Журнал `offlinenet.tech`: статика, генератор `journal/build.py`, деплой `deploy.py`.
- Telegram-канал `@stratum_ai`, бот админ.
- GitHub `vdovets/Stratum` (deploy key на сервере).
- Портал `core.offlinenet.io`: `docs/portal/`, сборка — `docs/portal/build.py`.
  Версия 1.1.0, 20 страниц; источники и свежесть — `/sitemap.html`,
  история — `docs/portal/CHANGELOG.md`, выкладки — `docs/portal/README.md`.

## Что осталось

- **Ротировать Gemini API key**: значение попало в лог 2026-12-03, ключ считается
  скомпрометированным. Порядок — `docs/security.md`.
- DNS `stratumuniverse.com`, `stratumworld.com` → 82.23.177.216 (сейчас смотрят на
  чужие IP `143.198.68.197` и `82.221.136.26`), затем сертификаты.
- Ротировать API-токен Portainer: значение попало в лог сессии 2026-11-30 (владелец отложил).
- SPF `stratum.is` — убрать старый IP хостинга (косметика).
- BitLocker — по решению владельца, отложен.
- gate (Authelia) — единый вход вместо отдельных 2FA, по желанию.
- Крипто-проект: этап 1 развёрнут (стек `btc`); актуальные документы —
  `projects/crypto/docs/`, план `docs/crypto-collector.md` — история решения.
