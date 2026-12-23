# Подтверждения DSH в Telegram

Обновлено: 2026-12-07
Статус: плагин установлен (0.2.0); версия 0.3.0 с гонкой «веб или Telegram» — в коде,
ждёт установки. Проверен на живом подтверждении 2026-11-30 (UTC).

## Зачем

Когда агент делает действие, требующее разрешения (например, запись вне рабочей
папки), DSH спрашивает человека. Раньше этот вопрос видел только веб-интерфейс —
с телефона ответить было нельзя. Теперь запрос приходит в тему Telegram с кнопками
«Разрешить / Отклонить», и ответить можно оттуда.

## Как устроено

```
DSH (событие approval/request)
   └─ плагин @stratum/approval-telegram (prepend: стоит первым)
        ├─ next() → карточка в браузере (PWA/веб) сразу
        └─ POST http://tgbridge:8098/approval  {sessionId, toolName, reason, race:true}
             └─ бот: карточка в теме + кнопки ap:allow / ap:deny
                  └─ ответ кнопки → {outcome: allowed-once | rejected}
                       └─ исход в DSH; карточка веба закрывается
```

Ключевые решения (0.3.0, 2026-12-07):

- **гонка, а не «веб первый»**: карточка появляется в браузере **и** в теме одновременно;
  отвечает тот, кто ответил первым, второй канал гаснет (`⚠️ Решение принято в вебе`);
- слушатель регистрируется с `prepend: true` — веб получает карточку сразу, без задержки;
  ответ Telegram возвращается штатным исходом `approval/request`;
- `unavailable` из веба — это «ответчика нет», а не отказ: тогда решает Telegram;
- если ни один канал не ответил за `waitMs` (15 минут) — исход `unavailable`,
  DSH закрывает запрос (fail closed), в теме — «Время вышло»;
- прежний режим `web-first` (веб первый, бот — запасной) остался выключателем
  `mode: web-first` в строке профиля.

Настройки строки профиля (`cordis.patch.yml`):

| Поле | По умолчанию | Смысл |
|---|---|---|
| `endpoint` | `http://tgbridge:8098/approval` | приёмник в мосте |
| `waitMs` | `900000` | сколько ждём ответа до fail-closed |
| `mode` | `race` | `race` — гонка; `web-first` — прежний маршрут |
| `tracePath` | `/tmp/approval-plugin.log` | журнал маршрута |

## Файлы

| Что | Где |
|---|---|
| Плагин | `infra/approvals-plugin/` (пакет `@stratum/approval-telegram`) |
| Установлен | профиль `web`, `node_modules/@stratum/approval-telegram` (символьная ссылка на репозиторий) |
| Приёмник в боте | `tgbridge:8098/approval`, обработчик `askApprovalViaTelegram` |
| Документ | этот файл |

## Установка и включение

```bash
# в контейнере dsh: pnpm появляется через corepack (в образе его нет)
corepack enable pnpm
```

затем — установка бандла из репозитория:

```
plugin_manager install_bundle /workspace/infra/approvals-plugin
```

Активация происходит через HMR, перезапуск не нужен. Проверка:

```bash
# в интерфейсе плагинов или через список: должен быть активен
# include:approval-telegram, fiberPhase: active
```

Важно: `pnpm` в контейнере живёт до перезапуска. Если контейнер пересоздали,
команду `corepack enable pnpm` нужно повторить перед следующей установкой
пакетов. Сам плагин уже стоит в профиле и после перезапуска поднимается сам.

## Проверено 2026-11-30 (UTC)

Живой прогон — запись файла вне рабочей папки (`/root/…`) и команды `bash`:

```
2026-11-30T22:31:00Z плагин: request write session=session-a15065cf…
2026-11-30T22:31:04Z бот:    approval-request → approval-outcome allowed-once
2026-11-30T23:03:59Z плагин: request bash session=session-77a6db1c…
2026-11-30T23:04:12Z плагин: request bash session=session-77a6db1c…
2026-11-30T23:04:18Z плагин: request bash session=session-77a6db1c…
2026-11-30T23:04:19Z бот:    все три — allowed-once
```

Карточка с кнопками пришла в тему, нажатие «Разрешить» вернуло `allowed-once`,
файл создан, ход агента продолжился. Где смотреть:

- плагин: `/tmp/approval-plugin.log` в контейнере `dsh`;
- бот: строки `approval-request` / `approval-outcome` в логах `tgbridge`.

## Проверка руками

1. Попросите агента сделать действие, требующее разрешения (например, записать
   файл вне `/workspace`).
2. В теме появится карточка «🔐 Агент просит разрешение» с кнопками.
3. Нажмите «Разрешить» — агент продолжит; нажмите «Отклонить» — получит отказ.
4. Если не нажимать 15 минут, бот сообщит «Время вышло» и решение уйдёт в веб.

## Проверка приёмника без DSH

```bash
docker exec dsh curl -s -X POST -H 'content-type: application/json' \
  -d '{"sessionId":"probe","toolName":"probe"}' http://tgbridge:8098/approval
# → {"outcome":"unavailable"} — бот жив и отвечает; неизвестная сессия = unavailable
```

## Отключение

```
plugin_manager set_plugin include:approval-telegram enabled=false
```

или убрать бандл `@stratum/approval-telegram` из `profiles/web/package.json`
(patch.yml плагина лежит в `infra/approvals-plugin/cordis.patch.yml`, а не в профиле).

## История: почему раньше была «5 минут тишины»

До 0.3.0 плагин отвечал в одиночку: сначала ждал веб (обрыв HTTP-клиента undici через
300 с), потом ждал бота. Из-за этого карточка в браузере появлялась только через
~5 минут, а в редакции 0.2.0 («веб первый») при открытой вкладке бот молчал вовсе.
В 0.3.0 оба канала одновременны (`Promise.race`): паузы нет, тишины нет.

Журнал старого маршрута: `/tmp/approval-plugin.log`, строки `request …` →
`settled by web` / `settled by tg` / `failed`.

## Тесты

```sh
node --test infra/approvals-plugin/test/*.test.mjs   # 8 тестов: гонка и web-first
node --test projects/tgbridge/test/approvals.test.js # 4: карточка в теме, закрытие соединения
```

Первая версия теста закрепляла старое поведение («сначала веб, бот — запасной»);
в 0.3.0 те же три сценария остались под `mode: web-first`, а по умолчанию проверяется
гонка: Telegram первый / веб первый / мост без темы / вкладки нет / prepend.


## API v1 approval через веб-карточку DSH (23.12.2026, Spiral Home 0.20.0, live, verify ok ts 06:28:47Z)
- В «Обзоре» Spiral UI карточка «Подтверждения API v1» (`data-spiral-approvals`) показывает pending-запросы из снимка `/state` (action, reason, срок, статус); reason хранится только для владельца, v1 `approval/list` по-прежнему без reason/note.
- Кнопки «Разрешить/Отклонить» шлют `POST /api/stratum-spiral-home/approvals/decide` `{id, decision}`; обработчик `by: owner-web` пишет тот же one-shot `api-approvals.json` (allow → allowed-once, reject → rejected; ошибки 400/404/409/500); истёкшие запросы показаны без кнопок.
- Один store с CLI и Telegram: кто ответил первым, тот меняет статус, остальные получают not-pending; запись по-прежнему расходует approval до вызова.

## API v1 approval через Telegram (23.12.2026, Spiral Home 0.19.0, live, verify ok ts 06:07:57Z)
- `POST /api/stratum/v1/spiral-home/approval/request` создаёт pending и в фоне отправляет запрос в `http://tgbridge:8098/approval` (`toolName: api-v1-approval`, причина с action); карточка «Разрешить/Отклонить» приходит в тему «Алерты».
- Ответ `allowed-once`/`rejected` применяется к `api-approvals.json` (`decidedBy: owner-telegram`); `unavailable`/ошибка/таймаут оставляют pending; CLI `api-approval.mjs --allow|--reject` остаётся доступным и приоритетным.
- Веб-карточка DSH для HTTP-записи реализована в Spiral Home 0.20.0 (live, verify ok ts 06:28:47Z; см. ниже).
