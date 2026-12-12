# Токен Яндекс Диска для внешней копии бэкапа

Внешняя копия (`/usr/local/bin/stratum-offsite.py`) ходит в REST API Диска
с OAuth-токеном из `/root/yandex-token` (600). Токен протух или отозван — выгрузка
получает `HTTP 401: UNAUTHORIZED`, локальные снапшоты при этом идут
([backup-checks.md](../backup-checks.md), [host-review-2026-12-12.md](../host-review-2026-12-12.md)).

## Выдать новый токен (владелец, 5 минут)

1. Открыть консоль разработчика: <https://oauth.yandex.ru/client/new>.
2. Создать приложение (или открыть прежнее «для бэкапа»):
   - платформа — **Веб-сервисы**;
   - Redirect URI — `https://oauth.yandex.ru/verification_code`;
   - доступы — **Яндекс.Диск REST API**: `cloud_api:disk.write` и `cloud_api:disk.read`.
3. На странице приложения взять `client_id` и `client_secret`. Внизу — «Получить
   токен» (или `https://oauth.yandex.ru/authorize?response_type=code&client_id=<ID>`
   и обмен кода на токен запросом к `https://oauth.yandex.ru/token`).
4. Скопировать значение токена (строка вида `y0_…`).

## Положить токен (одна строка, без эха)

В терминале агента, не в чате:

```sh
bash scripts/ask-secret.sh yandex-disk --pattern '^y0_[A-Za-z0-9_-]{20,}$'
```

Скрипт читает значение без вывода на экран, проверяет форму и кладёт его
в `/tmp/dsh-secrets/yandex-disk` (600). Дальше агент:

1. проверяет токен запросом `GET https://cloud-api.yandex.net/v1/disk/`
   (200 и свободное место в ответе — токен живой);
2. ставит его на хост: `sudo install -m 600 /dev/stdin /root/yandex-token`;
3. удаляет локальную копию и проверяет первый реальный прогон
   `sudo systemctl start stratum-backup.service`, затем код и бит Kuma.

## Проверка после замены

```sh
sudo systemctl start stratum-backup.service; journalctl -u stratum-backup.service -n 20 --no-pager
```

Норма: в журнале нет `401`, служба завершилась с кодом 0, монитор Kuma
«Бэкап restic» позеленел. Тогда снять пометку «ВРЕМЕННО» в
[backup-checks.md](../backup-checks.md).

## Откат

Токен — единственный секрет, который тут меняется; прежний можно не хранить.
При ошибке вернуть старый файл из бэкапа профиля (`/root/.config/rclone`,
`/opt/stacks`) и запустить службу снова.
