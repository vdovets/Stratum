# tgbridge — Telegram-мост к агенту DSH

Один процесс-клиент к живому агенту: **тема в Telegram = сессия в вебе**. Сообщение из
темы уходит агенту, ответ виден в теме и в браузере; реплики из браузера зеркалятся
в тему. Бот не запускает свой агент на каждое сообщение — он клиент того же процесса,
что обслуживает `agents.offlinenet.io` (решение — [0003](../../docs/decisions/0003-bot-thin-client.md)).

## Состав

| Файл | Что делает |
|---|---|
| `bridge.js` | точка входа контейнера, только загрузка `src/main.js` |
| `src/main.js` | сборка: конфиг → фоновые циклы → поллер |
| `src/config.js` | env и secrets, лимиты, пути |
| `src/store.js` | состояние `/data/state.json` |
| `src/roles.js` | роли owner/viewer по Telegram id |
| `src/lib/telegram.js` | Bot API: отправка, разбивка, кнопки, файлы |
| `src/lib/text.js` | markdown → HTML, нарезка, текст события |
| `src/lib/areas.js` | рабочие области и имена тем |
| `src/lib/mirror.js` | защита от эха «веб → Telegram» |
| `src/lib/media.js` | фото в inbox, голос → текст (whisper) |
| `src/lib/flags.js` | флаги `/open` и `/rebind`: тире и неразрывный пробел, неизвестный флаг |
| `src/lib/http-json.js` | JSON-тело в приёмниках `:8098`: лимит и отказ |
| `src/dsh/api.js` | низкоуровневый клиент API dsh web |
| `src/dsh/client.js` | токен, cookie, адрес, готовый клиент |
| `src/dsh/transport-api.js` | ход через API (основной) |
| `src/dsh/transport-headless.js` | запасной ход отдельным процессом |
| `src/features/bindings.js` | модель привязок: статусы, одна primary-тема, миграция threads |
| `src/features/reconcile.js` | сверка bindings с session/list и архивом (старт, /open, 5 минут) |
| `src/features/sessions.js` | список сессий, архив, непривязанные, авто-темы |
| `src/features/watchers.js` | слушатели привязанных сессий: цели, backoff, догон, зеркало ответов из веба, строки плана/модели/цели |
| `src/features/plan.js` | план, модель и цель сессии: тексты `/plan` и авто-строки в тему |
| `src/features/plan-source.js` | снимок проекций для `/plan`: `session/projections`, иначе `session/list` |
| `src/features/notifications.js` | шина уведомлений А+Б: события журнала и `POST /notify` в тему с дедупом |
| `src/features/topic-notice.js` | строка в General о карточке, которая ждёт ответа в другой теме |
| `src/features/reminders.js` | напоминания |
| `src/features/ops.js` | сервер, логи, сертификаты, Portainer, бэкап |
| `src/features/approvals.js` | подтверждения в Telegram, тема «Алерты», HTTP-приёмник |
| `src/features/queue.js` | очередь бота и занятость тем: позиции, разбор, статус `/queue` |
| `src/features/metrics.js` | метрики: зеркало и задержка, реконнекты, stale, очередь, `/metrics` |
| `src/features/topics-index.js` | каталог тем `/topics`: разделы, области, поиск, страницы, ссылки t.me/c |
| `src/features/dashboard.js` | General-дашборд: текст, хеш, троттлинг 60 с, закрепление и пересоздание |
| `src/ui.js` | справка, меню, реестр команд (`BOT_COMMANDS`) |
| `src/commands.js` | обработчик слеш-команд |
| `src/tasks.js` | ход: занятость темы, прогресс, старт из очереди, `/stop`, финальный ответ |
| `src/handlers.js` | сообщения, кнопки, ответы на вопрос агента |
| `src/poll.js` | `getUpdates` и регистрация меню |

## Релиз и тег

Версия в `package.json` и тег `tgbridge-v<версия>` — одна пара (правило
`AGENTS.md` §«Теги релизов»). Тег ставит деплой после зелёного `/health`:
`node scripts/release-tag.mjs --project tgbridge --apply --push`. Без тега релиз
не считается выложенным; разрыв показывает `--check` (код 1), `preflight.sh`
и `check-branch.mjs`.

## Проверки

```bash
npm run check     # синтаксис + обязательные шапки файлов
npm test          # node:test, без сети и Telegram (81 тест: B1–B12, зеркало ответов, отчёт о бэкапах, очередь, метрики, дедуп, кнопки привязок, вложения)
npm run verify    # check + test
```

Пробный запуск без поллера (не трогает Telegram):

```bash
TELEGRAM_BOT_TOKEN=debug BRIDGE_NO_START=1 BRIDGE_STATE_FILE=/tmp/state.json node bridge.js
```

## Деплой

```bash
scripts/deploy-tgbridge.sh                 # проверка, smoke API, бэкап, подмена, рестарт, портал
scripts/deploy-tgbridge.sh --no-restart    # только файлы
scripts/deploy-tgbridge.sh --skip-smoke    # если API dsh недоступен осознанно
```

Скрипт кладёт `app.bak-<штамп>` рядом с `/opt/stacks/tgbridge/app` (хранятся 3 последних).
Откат:

```bash
sudo rm -rf /opt/stacks/tgbridge/app/src
sudo cp -a /opt/stacks/tgbridge/app.bak-<штамп>/src /opt/stacks/tgbridge/app/src
sudo cp /opt/stacks/tgbridge/app.bak-<штамп>/bridge.js /opt/stacks/tgbridge/app/bridge.js
# рестарт контейнера tgbridge в Portainer
```

## Правила

- **Шапка у каждого файла** (`@file`, `@role`, `@exports`, `@uses`, `@invariants`) —
  проверяется `npm run check` и показывается на портале.
- **Тесты без сети**: чистые функции в `test/`, состояние и Telegram не поднимаем.
- **Одна ветка — одно изменение поведения.** Разбиение файлов и новая логика — разными ветками.
- **Секреты** только в `/run/secrets*`; в код и в git они не попадают.
- **Деплой — после «да»** владельца в чате.
- `state.json` и `.env` не коммитятся.

## Документация

- [docs/telegram-bridge.md](../../docs/telegram-bridge.md) — как устроен и как менять.
- [docs/telegram-bridge-rebind.md](../../docs/telegram-bridge-rebind.md) — разбор ошибок синхронизации и модель привязок.
- [docs/MIRRORING.md](docs/MIRRORING.md) — что и когда зеркалится между вебом и темой.
- [docs/QUEUE.md](docs/QUEUE.md) — очередь и занятость: инварианты, `/queue`, `/stop`.
- [docs/METRICS.md](docs/METRICS.md) — метрики: что считается, `/metrics` и `/health`.
- [ROADMAP.md](ROADMAP.md) — этапы продукта и чек-лист этапа 2.
- [CONTRIBUTING.md](CONTRIBUTING.md) — ветки, PR, тесты, релизы.
- [CHANGELOG.md](CHANGELOG.md) — история версий.
- [START-HERE.md](START-HERE.md) — что открыть и сделать в новой сессии.
- [CONTEXT.md](CONTEXT.md) — состояние проекта и следующие шаги (вход для новой сессии).
- [docs/tgbridge-deploy-log.md](../../docs/tgbridge-deploy-log.md) — журнал деплоев, бэкапы и откат.
- [docs/decisions/0005](../../docs/decisions/0005-tgbridge-project.md) — почему проект живёт здесь.
- Страница кода на портале: `https://core.offlinenet.io/code.html` (генерируется из этого каталога).
