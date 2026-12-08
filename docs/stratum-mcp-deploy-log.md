# Журнал деплоя `stratum-mcp`

Одна запись на выкладку. Версии, факты, проверки, откат — как в
[tgbridge-deploy-log.md](tgbridge-deploy-log.md).

## 2026-12-07 — stratum-mcp 0.1.0 (первая выкладка)

- Источник: PR #130 (squash `e8a4861`), ветка `feat/stratum-mcp-7` влита в `main`.
- Стек: `stratum-mcp` (Portainer id 15, endpoint 3), образ `node:24-alpine`,
  исходники монтируются из `/srv/stratum/volume/infra/stratum-mcp` (он же
  `/workspace/infra/stratum-mcp`), данные — `/opt/stacks/stratum-mcp/data`,
  секреты — `/opt/stacks/stratum-mcp/secrets` (только `tokens.json`, 600).
- Модули: `btc@0.1.0` (env `MODULES=btc`); клиенты токенов: `dsh` (allow `*`),
  `perplexity` (`recent_signals,market_snapshot`). Плейнтекст — только
  `/opt/stacks/stratum-mcp/secrets/{dsh,perplexity}.token` (600, владелец), контейнеру
  не монтируется.
- NPM: proxy-host id 15 `mcp.offlinenet.io` → `http://stratum-mcp:8090` (без Access
  List — доступ закрыт Bearer-токеном), сертификат Let's Encrypt id 17, ssl forced,
  http2. Скрипты: `scripts/npm-host.cjs`, `scripts/npm-cert.mjs`.
- Проверки: `https://mcp.offlinenet.io/healthz` → `200
  {"ok":true,"service":"stratum-mcp","version":"0.1.0"}` без данных; `POST /mcp` без
  токена → `401`; с токеном `dsh` → `200`; аудит пишет отказы (`auth_missing`).
- Не сделано на этот момент: монитор Kuma, установка DSH-бандла (нужен рестарт DSH),
  коннектор Perplexity в UI владельца. Долги — `docs/backlog.md`.
### Дополнение 2026-12-07: бандл DSH и версия протокола

- Бандл `@stratum/dsh-stratum-mcp` 0.1.0 установлен через `plugin_manager`
  (`include:stratum-mcp`), токен — из credential-хранилища DSH (`STRATUM_MCP_TOKEN`),
  в конфиге только ссылка на credential.
- Первая активация упала: `Server's protocol version is not supported: 2026-07-28` —
  сервер диктовал версию вместо согласования. Исправлено в PR #153: сервер отвечает
  версией, предложенной клиентом (из известного набора); контейнер перезапущен,
  бандл переактивирован (`set_plugin include:stratum-mcp enabled false` → `true`).
- Проверено живыми вызовами: `mcp__stratum__market_snapshot` вернул цену, фандинг, OI
  и доминацию (`updated_at` свежий); `mcp__stratum__recent_signals` — пустой журнал
  (сигналов сейчас нет), ошибок нет.

Откат: Portainer → Stacks → `stratum-mcp` → Remove (без Prune); NPM → удалить
host 15 и сертификат 17; данные и аудит в `/opt/stacks/stratum-mcp/data` сохранить.

### Дополнение 2026-12-08: мост 0.2.0, таймер ротации, страница портала

Выложено по «да» владельца 2026-12-08 (после мержа PR #249–#252), тремя шагами.

1. **Портал 1.5.0** — `scripts/deploy-tgbridge.sh --portal-only`: 35 страниц, новая
   `/mcp.html` (`PR-35`); бэкап статики `html.bak-20261208-203855`; коммит в подвале
   `2b1f8a0`. Проверено: `/opt/stacks/portal/html/mcp.html` 13 436 байт, `v1.5.0`,
   `https://core.offlinenet.io/mcp.html` → `401` (Access List, страница на месте).
2. **Мост 0.2.0** — контейнер `stratum-mcp` перезапущен через Portainer API
   (`POST /containers/{id}/restart`), код монтируется из `/srv/stratum/volume`.
   Проверено: `GET /healthz` → `{"ok":true,"service":"stratum-mcp","version":"0.2.0"}`;
   Kuma монитор 21 — `UP`, ping 29 мс; живой вызов `market_snapshot` (`mcp__stratum__`)
   вернул данные, в аудите `20:39:19Z dsh market_snapshot ok`; протокол не сломался.
3. **Таймер ротации** — `scripts/install-stratum-token-rotation.sh --apply`:
   `stratum-token-rotation.timer` (`enabled`, `active`, NEXT 2026-12-09 04:21 CET),
   `secrets/rotation.json` создан (интервал 90 дней, даты = 2026-12-08), пробный
   `--dry-run` — «ротировать нечего». Первая плановая ротация — март 2027.

Откат: портал — `sudo cp -a /opt/stacks/portal/html.bak-20261208-203855/* /opt/stacks/portal/html/`;
мост — предыдущая версия кода в том же дереве (`git revert` merge-коммитов #249/#250
и перезапуск контейнера); таймер — `scripts/install-stratum-token-rotation.sh --remove`.

### Дополнение 2026-12-09: монитор ротации в Kuma, портал 1.5.1

Выложено по «да» владельца 2026-12-08 (сессия «Perplexity MCP 4 — хвосты моста»),
после мержа PR #267 (рендер портала), #268 (push-монитор ротации), #269 (правило
английских коммитов).

1. **Монитор «Ротация токенов stratum»** — Kuma id 22, type `push`, интервал
   93 600 с (26 ч), канал «Telegram · тема Алерты». Создан агентом через socket.io
   после 6-значного кода 2FA владельца (код не покидал файл `/tmp/dsh-secrets/kuma-totp`,
   удалён); push-URL положен в `/tmp/dsh-secrets/kuma-rotation-push` и ни разу не выведен.
2. **Секрет и скрипт на хосте** — `bash scripts/install-stratum-token-rotation.sh --apply`
   (из `main`): `/etc/stratum/kuma-rotation-push` (600 root:root) по stdin, локальный
   временный файл удалён; `/usr/local/sbin/stratum-token-rotation` обновлён (в нём
   `kuma_push`), `rotation.json` не тронут, таймер `enabled`, NEXT 2026-12-09 04:23 CET,
   `--dry-run` — «ротировать нечего».
3. **Проверка пинга** — ручной `status=up&msg=install-check` с хоста → HTTP 200
   (на вымышленный токен Kuma отвечает 404, то есть 200 — принятая отметка монитора 22).
   Первый пинг от самого таймера — ночной запуск 09.12.
4. **Портал 1.5.1** — `bash scripts/deploy-tgbridge.sh --portal-only`: 35 страниц,
   `v1.5.1`, коммит в подвале `c19c6f1`, бэкап статики `html.bak-20261208-212150`.
   Проверено в `/opt/stacks/portal/html`: `mcp.html` 13 622 байта, три таблицы с
   `<thead>/scope`, схема с `class="block lang-text"`; `sitemap.html` — `v1.5.1`,
   строка `/mcp.html` на месте; `documents.html`/`backlog.html`/`sessions.html` знают
   новый документ и записи сессии; `https://core.offlinenet.io/sitemap.html` → 401
   (Access List, страница на месте).

Откат: монитор — Kuma → Edit → Danger Zone → Delete (или Active: off); секрет —
`sudo rm -f /etc/stratum/kuma-rotation-push`; скрипт и таймер —
`scripts/install-stratum-token-rotation.sh --remove`; портал —
`sudo cp -a /opt/stacks/portal/html.bak-20261208-212150/* /opt/stacks/portal/html/`.

Повторные выкладки той же версии после записей: 2026-12-09 00:24 МСК (коммит `365a73d` —
установка монитора, портал 1.5.1, история) и 00:28 МСК (коммит `71ed07a` — запись об
уборке). Версия не менялась, страницы те же 35; эти два прогона добавили на портал
сами записи. Эта строка добавлена после последней выкладки — её покажет следующий
плановый сбор.

### Дополнение 2026-12-09: публикация монитора и портал 1.6.2

- **Монитор id 22 опубликован** на `status.offlinenet.io/status/stratum` (группа
  «Сервисы»): добавлен через socket API Kuma (`saveStatusPage`) после 6-значного
  кода 2FA владельца; файл кода удалён сразу после входа. Проверено:
  `/api/status-page/stratum` — 20 мониторов в группе, id 22 последний.
- **Портал 1.6.2** (`--portal-only`, коммит `ebceaf4`): семантика всех таблиц
  (`<thead>`+`scope="col"`, `scope="row"` у таблиц «ключ–значение»), склейка
  продолжения строки списка, тема сессий и первая строка документов без front matter.
  Счётчики — `node scripts/portal-table-stats.mjs`: 220 таблиц, 155 с шапкой,
  99 заголовков строк, 0 дефектов.
