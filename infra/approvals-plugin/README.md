# `@stratum/approval-telegram` — подтверждения DSH в Telegram

Ответчик на событие `approval/request`: карточка «Разрешить / Отклонить» появляется
**и в браузере, и в теме Telegram сразу**, отвечает тот, кто ответил первым, второй
канал гаснет. Раньше маршрут был «веб первый, бот запасной» — при открытой вкладке
в теме было тихо; этот режим остался выключателем `mode: web-first`.

## Установка

```sh
plugin_manager install_bundle /workspace/infra/approvals-plugin
```

Строка профиля — `approval-telegram` с `endpoint`, `waitMs` и `mode` (см. `cordis.patch.yml`).

## Настройки

| Поле | По умолчанию | Смысл |
|---|---|---|
| `endpoint` | `http://tgbridge:8098/approval` | куда слать вопрос |
| `waitMs` | `900000` | сколько ждать ответа до fail-closed |
| `mode` | `race` | `race` — оба канала одновременно; `web-first` — веб первый |
| `tracePath` | `/tmp/approval-plugin.log` | журнал маршрута |

## Проверка и тесты

```sh
cd infra/approvals-plugin && npm test     # 8 тестов: гонка и web-first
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
