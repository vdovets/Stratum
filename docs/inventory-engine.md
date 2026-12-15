# Движок инвентаризации

Как устроена механика под страницей «Инвентаризация». Правила и уровни —
`docs/inventory-system.md`.

## Файлы

| Что | Где |
|---|---|
| движок сканирования и снимок | `scripts/inventory.mjs` → `docs/recon/inventory.json`, `docs/recon/inventory-report.md` |
| тесты движка | `scripts/inventory.test.mjs` |
| гейт реестра сущностей | `scripts/entity-registry-check.mjs` (+ тест), CI job `plugins` |
| HTTP моста | `projects/tgbridge/src/features/inventory-api.js` (маршруты `/inventory/*`) |
| прокси портала | `infra/portal/nginx.conf` (`/inventory/state`, `/inventory/run`, `/inventory/schedule`) |
| страница механики | `docs/portal/inventory_page.py` → `inventory.html` |
| страница движка | `docs/portal/inventory_page.py` → `inventory-engine.html` |

## Что делает `scripts/inventory.mjs`

1. Обходит репозиторий (без `.git`, `.worktrees`, `node_modules`, `.cache`,
   `var`, `secrets`, `ops/ssh`, сгенерированного `html` и самих файлов снимка).
2. Каждому файлу даёт: путь, тип (код/тесты/документы/конфиги/оболочка/ассеты/
   данные/прочее), размер и sha256.
3. Считает L0: всего файлов/байт, по типам, число модулей, страниц, сущностей
   реестра и сводный хеш проекта (sha256 от отсортированных пар «путь:хеш»).
4. Находит `infra/*/package.json`, берёт реальные имя/версию/описание из
   `package.json`, ищет соответствующую `PL-` строку в `docs/recon/registry.md`
   и считает число файлов, байт и сводный хеш модуля. `PL-` строки без
   `package.json` тоже попадают в снимок (`source: registry`, версия из реестра,
   файлов 0, хеш пустой) — так видны все плагины, а не только каталоги с кодом.
5. Пишет снимок и отчёт; `--check` пересчитывает и сравнивает с сохранённым
   снимком (ошибка — если файл/модуль/хеш разошёлся), `--json` печатает сводку.

Команды:

```sh
node scripts/inventory.mjs --write   # обновить снимок и отчёт
node scripts/inventory.mjs --check   # сверить снимок с фактом (код 1 при расхождении)
node scripts/inventory.mjs --json    # сводка в stdout
```

Снимок и отчёт — производные файлы: в PR они обновляются движком, а не руками.
Проверка входит в CI job `plugins` (`--test scripts/inventory.test.mjs`,
`--check`), поэтому «забыли поставить на инвентаризацию» = красный PR.

## Кнопка и регламент

- **`GET /inventory/state`** — только чтение: дата последней инвентаризации,
  настройка регламента (`enabled`, `intervalMinutes`), следующий запуск,
  сводка и модули из снимка. Если снимка нет — честно `ok: true, snapshot: false, summary: null`.
- **`POST /inventory/run`** — запускает `scripts/inventory.mjs --write` в
  `/workspace`, затем отправляет отчёт в Telegram и на почту, обновляет дату.
  Частота — не чаще одного раза в 5 минут; параллельный запуск не дублируется.
- **`POST /inventory/schedule`** — сохраняет `{enabled, intervalMinutes}` в
  `/data/inventory/state.json` (вне git). Фоновый таймер моста раз в минуту
  проверяет, пора ли запускать регламент, и вызывает тот же `run`.

Запись идёт только через nginx портала с того же origin; порт моста `:8098`
наружу не опубликован. POST требует заголовок `x-stratum-inventory: 1` и
проверяет `Origin` (портал/локальный тест), чтобы случайная страница не
дёрнула действие. Токенов и SMTP-паролей в браузере нет.

## Отчёт в Telegram и почту

- Telegram — тот же бот/темы, что у кросс-теста (`docs/recon/notify.json`:
  тема «Кросс-тест отчёт»); письмо — SMTP Яндекс 360 из
  `/run/secrets/yandex-smtp` (как `scripts/recon-mail.mjs`); в compose моста
  секрет смонтирован запасным путём `/run/secrets-deepseek/yandex-smtp`
  (основной путь поддерживается, если смонтирован; на текущем хосте каталог
  секретов dsh уже смонтирован в `/run/secrets-deepseek`).
- Telegram-токен: `/run/secrets/tgbridge.env` в DSH или `/run/secrets/bridge.env`
  в мосте; понимаются оба имени `BOT_TOKEN` и `TELEGRAM_BOT_TOKEN`.
- Скрипты `scripts/recon-tg.mjs` и `scripts/recon-mail.mjs` принимают
  `--report <путь>`; движок передаёт им `docs/recon/inventory-report.md`.
- Если Telegram или почта недоступны, запуск всё равно фиксирует снимок и
  возвращает честный статус каналов (`telegram: ok/failed`, `mail: ok/failed`);
  страница показывает, что именно не ушло, и не пишет «готово» полностью.

## Безопасность и границы

- Движок читает только файлы репозитория и фиксированные пути; параметр
  запроса не задаёт путь к скрипту.
- Мост запускает только `/workspace/scripts/inventory.mjs --write` и
  `/workspace/scripts/recon-{tg,mail}.mjs`; никаких команд из тела запроса.
- Живой профиль, прод и выкладка — отдельное «да» владельца; установка таймера
  и nginx-маршрутов в прод — шаг деплоя, а не автоматический.
- Откат: убрать маршруты `/inventory/*` из nginx и вызов `startScheduler` в
  мосте; страницы остаются статическими и читаются без бэкенда.

## Честно

- L2 (публичные функции/actions с локальными ключами и хешами) — следующий
  слой; сейчас фиксируются L0–L1.
- Почтовый канал требует секрет `yandex-smtp` у моста: основной путь
  `/run/secrets/yandex-smtp`, запасной `/run/secrets-deepseek/yandex-smtp`
  (в compose моста есть запасной путь; на хосте работает существующий mount dsh).
  Без секрета письмо не уйдёт, это будет видно в статусе, а не скрыто.
- `inventory.mjs --check` ловит расхождение снимка; он не заменяет собой
  ревьюера и не доказывает качество кода.
