# `@stratum/approval-telegram` — подтверждения DSH в Telegram

Ответчик на событие `approval/request`: человек видит карточку «Разрешить / Отклонить»,
ответ возвращается в DSH. Маршрут — **сначала веб, бот запасной канал**: пока открыта
вкладка браузера, карточка появляется там сразу, а в бота вопрос уходит только если
веб-ответчика нет.

## Установка

```sh
plugin_manager install_bundle /workspace/infra/approvals-plugin
```

Строка профиля — `approval-telegram` с `endpoint` и `waitMs` (см. `cordis.patch.yml`).

## Настройки

| Поле | По умолчанию | Смысл |
|---|---|---|
| `endpoint` | `http://tgbridge:8098/approval` | куда слать вопрос |
| `waitMs` | `900000` | сколько ждать ответа бота |
| `tracePath` | `/tmp/approval-plugin.log` | журнал маршрута |

## Проверка и тесты

```sh
cd infra/approvals-plugin && npm test     # 3 теста маршрута
tail -5 /tmp/approval-plugin.log          # ушёл ли вопрос в бота и чем кончился
```

## Откат

```sh
plugin_manager remove_bundle @stratum/approval-telegram
```

Подтверждения останутся только в вебе; профиль перезагрузить.

## Документация

- Схема маршрута, журнал и живая проверка — [docs/DETAIL.md](docs/DETAIL.md)
- История версий — [CHANGELOG.md](CHANGELOG.md)
- Решение и контекст — `docs/control-and-safety.md`
