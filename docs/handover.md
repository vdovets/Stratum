# Передача проекта: состояние на 2026-11-30

> **Первый этап закрыт 2026-11-30.** Итоги: журнал `posts/2026-11-30-stage-one.html`,
> анонс в канале, `docs/backlog.md` → раздел «Итог первого этапа».
> Единственный внешний долг — DNS `stratumuniverse.com` и `stratumworld.com` (запрос
> в поддержку Orangewebsite отправлен).

Документ для новой сессии агента. Здесь всё, что нужно, чтобы продолжить без чтения чата.

## Что построено

Сервер **stratum** (Hostkey, Германия): 6 vCPU / 12 ГБ / 160 ГБ, Ubuntu 26.04.
Доступ владельца: `ssh -p 2222 -i ~/.ssh/id_ed25519_hostkey_de agent@82.23.177.216` (только ключ).
Доступ агента (изнутри контейнера `dsh`): API Portainer (`/run/secrets/portainer-token`) +
`scripts/ct-exec.mjs` для разовых команд в контейнерах; SSH-ключ `ops/ssh/id_ed25519_stratum`
авторизован в `agent@stratum` с 2026-11-30 (вход и `sudo` проверены) — см. `docs/decisions/0002-agent-access.md`.

### Стеки (Portainer, `infra.offlinenet.io`)

| Стек | Что | Образ |
|---|---|---|
| infra | Portainer, NPM, autoheal | 2.45.4 / 2.17.1 |
| monitor | Uptime Kuma, Dozzle | 2.5.12 / v8.14.12 |
| code | VS Code Server | 4.146.0 |
| dsh | агент DSH (web) | stratum/dsh:0.2.2-rc.5-pwm |
| tgbridge | Telegram-мост | stratum/dsh:0.2.2-rc.5-pwm |
| beszel | хаб + агент мониторинга | 0.21.2 |
| portal | панель `core` | nginx:1.27-alpine |
| stub | заглушка доменов | nginx:1.27-alpine |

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
| `offlinenet.tech` | журнал (хостинг reg.ru) | Let's Encrypt |
| `stratum.is` | заглушка | Let's Encrypt (2027-02-27) |
| `stratumuniverse.com` | заглушка | ждёт DNS (смотрит на чужой IP) |
| `stratumworld.com` | заглушка | ждёт DNS (смотрит на чужой IP) |

## Агент

- DSH 0.2.2-rc.5, профиль web, mini app, Telegram-мост с темами.
- Модели: DeepSeek (API-ключ), Gemini 2.5 Flash/Pro.
- MCP: Яндекс 360 — Диск, Календарь, Почта, Телемост, Админ.
- Команды бота: status, health, backup, containers, mail, calendar, disk,
  meetings, sessions, new, file, stop, link, logs, deploy, help.
- Стеки: 10 (добавлены `search` — SearXNG, `stt` — локальный whisper).
- Бот: дуплекс с вебом, вопросы с кнопками, прогресс, 35 команд, роли, напоминания,
  голосовые с подтверждением распознавания, `/area` для областей. Мониторов Kuma — 13 (включая push-монитор «Бэкап restic»).
- Поиск: свой SearXNG (`searxng.offlinenet.io`, Access List) + MCP-инструмент `search`
  для агента; история запросов — `searxng.offlinenet.io/history`.
- Провайдеры моделей: DeepSeek, Gemini, OpenRouter.
- Мост: ответы по-русски (`personaSuffix` в профиле `headless`), тема переименовывается
  в название сессии, ответ обновляется по шагам, `/sessions` показывает названия.
- Код моста в репозитории: `projects/tgbridge/src/` (см. `projects/tgbridge/CONTEXT.md`),
  деплой — `scripts/deploy-tgbridge.sh`.
- Бот — тонкий клиент API процесса web (дуплекс с веб-интерфейсом): транспорт `api`,
  откат `BRIDGE_TRANSPORT=headless`. Отчёт за ночь — `docs/night-report-2026-11-30.md`.
- Логи сессий в API не отправляются (оба профиля).

## Мониторинг

- Kuma: 10 мониторов (включая `Stub stratum.is`), уведомления — Telegram (личка), тема «Алерты», email.
- «Certificate Expiry Notification = 21 день» включено у всех HTTP-мониторов (2026-11-30).
- Beszel: графики CPU/RAM/диска.
- `/health` в боте — метрики через ops-runner.

## Бэкапы

- restic локально `/opt/backups/restic` + WebDAV на Яндекс Диске (`stratum-restic`).
- Ежедневно 03:30, хранение 7/4/6.
- Что попадает: стеки, репозиторий, ops-runner, скрипты, юниты, rclone.
- Тест восстановления пройден дважды (tar и WebDAV): файлы читаются.

## Почта

- `stratum@stratum.is` — Яндекс 360, отправка через `smtp.yandex.ru:465` (пароль приложения).
- `alert@offlinenet.io` — reg.ru; Яндекс-сборщик забирает письма по IMAP
  (`imap.hosting.reg.ru:993`) и позволяет отправлять от этого адреса через
  SMTP `mail.hosting.reg.ru:587`.
- Все сайты шлют письма на `alert@offlinenet.io`; письма на несуществующие
  ящики пересылаются туда же.

## Публичное

- Журнал `offlinenet.tech`: статика, генератор `journal/build.py`, деплой `deploy.py`,
  анонсы в канал `publish.py`.
- Telegram-канал `@stratum_ai`, бот админ.
- GitHub `vdovets/Stratum` (deploy key на сервере).

## Документы

`inventory`, `runbook`, `access`, `security`, `architecture-map`, `telegram-bridge`,
`ops-runner`, `yandex360`, `agents-parity`, `offsite-backup`, `backup-checks`,
`session-archive`, `backlog`, `handover`.

## Что осталось

- DNS `stratumuniverse.com`, `stratumworld.com` → 82.23.177.216 (сейчас смотрят на чужие IP
  `143.198.68.197` и `82.221.136.26`), затем сертификаты — хосты и заглушка готовы.
  `stratum.is` уже переключён и работает по HTTPS.
- Ротировать API-токен Portainer: значение попало в лог сессии 2026-11-30 (владелец отложил).
- SPF `stratum.is` — убрать старый IP хостинга (косметика).
- BitLocker — по решению владельца, отложен.
- gate (Authelia) — единый вход вместо отдельных 2FA, по желанию.
- Крипто-проект: **пауза** (задача не сформулирована). План — `docs/crypto-collector.md`,
  каркас этапа 0 — ветка `feat/crypto-collector`, на сервере ничего не развёрнуто.
