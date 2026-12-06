# `@stratum/push` — уведомления агента на телефон

Плагин DSH, который присылает системные push-уведомления на телефон, когда агенту
нужен человек: ход закончился (или упал), пришёл вопрос подтверждения, агент
спрашивает, фоновое задание завершилось. Без Telegram — поэтому работает и при
блокировке мессенджера.

## Что делает

| Что | Где видно |
|---|---|
| Service worker по `/sw.js` (точный маршрут плагина) | `curl -sI https://agents.offlinenet.io/sw.js` → `200 text/javascript` |
| Экран «Уведомления» в настройках: включить, проверить, отключить | Настройки → Уведомления |
| Подписка устройства и её отзыв | тот же экран; состояние — `curl -H 'x-stratum-push: …' /push/status` |
| Отправка через Web Push (RFC 8291/8292, без сторонних пакетов) | уведомление на телефоне; счётчики в `/push/status` |
| Тишина, когда человек и так смотрит (вкладка видима и в фокусе) | heartbeat `/push/hello` раз в 30 с |
| Отзыв мёртвых подписок | `404`/`410` от push-сервиса или 3 отказа подряд удаляют запись |

**Чего не делает:** не отвечает за человека. Плагин слушает `approval/request` и
`user-questions/request` только для того, чтобы сообщить: решение остаётся
за интерфейсом (`next()` уходит дальше как обычно).

## Установка

```sh
# штатный установщик DSH, из профиля web
plugin_manager install_bundle /workspace/infra/dsh-push
```

После установки в профиле появляется строка `include:stratum-push`. VAPID-пара
создаётся при первом запуске и живёт в credential-хранилище DSH как запись
`stratum-push/vapid` — в git и в чат она не попадает.

Проверка без телефона:

```sh
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://agents.offlinenet.io/sw.js
curl -s https://agents.offlinenet.io/push/vapid          # {"key":"…"} — публичный ключ
curl -s https://agents.offlinenet.io/push/status          # 403 без токена: так и надо
curl -s https://agents.offlinenet.io/ | grep -c 'name="stratum-push"'   # 401 без cookie
```

Проверка на iPhone — `docs/pwa-ios.md`, раздел «push».

## Настройки

Строка `stratum-push` в профиле принимает:

| Поле | По умолчанию | Смысл |
|---|---|---|
| `events.turnEnd` | `true` | конец хода (completed / error / max-tokens) |
| `events.approval` | `true` | вопрос подтверждения |
| `events.question` | `true` | вопрос агента (`ask_user_question`) |
| `events.jobSettled` | `true` | конец фонового задания, которого никто не ждал |
| `events.toolError` | `false` | ошибки отдельных инструментов (шумно) |
| `throttleMs` | `20000` | одно уведомление на сессию за окно |
| `quietMs` | `60000` | сколько «тихо», пока вкладка видима |
| `ttlSeconds` | `3600` | сколько push-сервис хранит недоставленное |
| `vapidSubject` | `mailto:stratum@stratum.is` | контакт в VAPID-claims (требование RFC 8292) |

## Откат

```sh
plugin_manager remove_bundle @stratum/push
```

Экран и уведомления исчезнут; подписки останутся в credential-хранилище, но
отправлять их больше некому. Service worker в браузере можно снять в Safari:
Настройки → Дополнения → Service Workers (или удалить иконку с домашнего экрана).

## Тесты

```sh
cd infra/dsh-push && npm test
```

32 проверки: вектор RFC 8291 Appendix A (тело шифруется байт в байт), VAPID-подпись,
отправка и разбор `201`/`404`/`410`/сетевого сбоя, токен в index.html, `403` без
токена, подписка и отказ мусору, статус, тестовое уведомление, тишина при видимой
вкладке, «стоп» и субагент не будят телефон, подтверждение возвращает решение
интерфейса.

Подробности решений — [docs/DETAIL.md](docs/DETAIL.md).
