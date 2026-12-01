# Подтверждения DSH в Telegram

Обновлено: 2026-12-01
Статус: плагин установлен и активен — бандл `@stratum/approval-telegram` в
`profiles/web/package.json`, плагин `stratum-approval-telegram`. Проверен на живом
подтверждении 2026-11-30 (UTC).

## Зачем

Когда агент делает действие, требующее разрешения (например, запись вне рабочей
папки), DSH спрашивает человека. Раньше этот вопрос видел только веб-интерфейс —
с телефона ответить было нельзя. Теперь запрос приходит в тему Telegram с кнопками
«Разрешить / Отклонить», и ответить можно оттуда.

## Как устроено

```
DSH (событие approval/request)
   └─ плагин @stratum/approval-telegram  (host-плагин, слушатель waterfall)
        └─ POST http://tgbridge:8098/approval  {sessionId, toolName, reason}
             └─ бот: карточка в теме сессии + кнопки ap:allow / ap:deny
                  └─ ответ кнопки → {outcome: allowed-once | rejected | unavailable}
                       └─ плагин возвращает исход DSH → агент продолжает
```

Ключевые решения:

- плагин отвечает **первым** в цепочке ответчиков (waterfall), поэтому запрос не
  остаётся в вебе;
- слушатель зарегистрирован с `prepend: true`: плагин отвечает **первым**, поэтому
  запрос уходит в Telegram, а не в браузер. Если бот недоступен — плагин вызывает
  `next()` и решение принимает веб-интерфейс;
- если бот недоступен, ответ не получен или истекло время (15 минут) — плагин
  вызывает `next()`, и решение передаётся дальше, веб-интерфейсу. Подтверждение
  никогда не теряется;
- при недоступности всех ответчиков DSH закрывает запрос отказом (fail closed) —
  это его штатное поведение.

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
