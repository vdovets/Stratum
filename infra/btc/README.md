# Стек `btc`

BTC-дашборд на `https://btc.offlinenet.io`.

| Параметр | Значение |
|---|---|
| Portainer stack | `btc`, id 12, endpoint 3 |
| Образ | `stratum/btc-dashboard:0.2.1` (локальная сборка) |
| Контейнер | `btc-dashboard`, порт 8099 (не публикуется) |
| Данные | `/opt/stacks/btc/data` |
| NPM host | id 13, Access List `Stratum_admin` (id 1), certificate 13 |
| Kuma | монитор 15 `BTC dashboard`, ждёт 200/401, интервал 60 с |
| Сборка | `sudo docker build -t stratum/btc-dashboard:0.2.1 /srv/stratum/volume/projects/crypto/btc-dashboard` |

## Обновление

1. Собрать образ с новым тегом в `/srv/stratum/volume/projects/crypto/btc-dashboard`.
2. В Portainer → Stacks → `btc` → Update the stack (без Prune), либо API:
   `PUT /api/stacks/12?endpointId=3` с новым `StackFileContent`.
3. Проверить `https://btc.offlinenet.io/healthz` (ожидается 401 от Access List),
   Kuma-монитор и логи `btc-dashboard`.
4. Откат — предыдущий тег в compose и повторный Update.

## Почему bind-mount, а не named volume

`/opt/stacks` попадает в restic; данные дашборда должны бэкапиться вместе с остальными
стеками. Named volume лежал бы в `/var/lib/docker/volumes` и выпал бы из бэкапа.

## Ограничения

- Приложение не имеет своей аутентификации. Без NPM Access List не открывать.
- Секретов в стеке нет: только публичные API.
- LLM/Telegram-импорт включаются переменными окружения; по умолчанию выключены.
