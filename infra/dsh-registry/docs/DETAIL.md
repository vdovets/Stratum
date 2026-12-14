# Окно «Реестр» (`@stratum/registry`)

## Где это видно

| Что | Где смотреть |
|---|---|
| Кнопка «📋 Реестр» | шапка любой сессии в вебе и PWA (иконка рядом с «Теги») |
| Панель реестра | строки по папкам, счётчики, время снимка, ссылки в темы |
| Маршрут прокси | `GET /api/stratum-registry/state` — JSON снимка + `proxy.version` |
| Строка плагина | Plugins → `@stratum/registry`, состояние `active` |

## Как это работает

1. **Мост.** `projects/tgbridge` отдаёт `GET /registry.json` — тот же снимок
   `inbox/registry/registry.json`, что читает `/registry` в боте: строки, флаги,
   счётчики, время, признак `stale`. Нет снимка — 503 с причиной.
2. **Хост-половина.** `index.js` регистрирует точный маршрут
   `/api/stratum-registry/state` на `ctx.connection.fetch` и ходит к мосту
   `http://tgbridge:8098/registry.json`; токена нет, браузер к мосту не ходит.
3. **Клиент.** `client.js` добавляет ячейку в слот шапки (`id: stratum-registry`,
   `order: 40` — после тегов), рисует панель порталом, обновляет её раз в минуту.
4. **Только чтение.** Ни записи, ни хранения: закрыл панель — данных в странице нет.

## Установка и откат

- Установка: `plugin_manager install_bundle /workspace/infra/dsh-registry` →
  `application: applied`; профиль получает запись `@stratum/registry` →
  `link:/workspace/infra/dsh-registry`.
- Проверка: Plugins → состояние `active`; в шапке сессии появилась «📋 Реестр».
- Откат: снять пакет из профиля (`plugin_manager set_plugin ... enabled=false`)
  и перезагрузить страницу; данные и мост не трогаются — окно только читает.
