# Восстановление: сервер умер

> Пошагово, с командами. Сверено 2026-12-03; восстановление `counter.db` проверено
> на практике, остальное — по `runbook.md` и `backup-checks.md`.

## 0. Понять масштаб

| Что видно | Что это | Куда |
|---|---|---|
| Kuma красный, SSH не отвечает | сервер или сеть | Hostkey, консоль |
| Kuma красный, SSH отвечает | стек или NPM | Portainer, Dozzle |
| Часть доменов жива, часть нет | NPM или сертификат | NPM, `docs/dns-map.md` |

Три команды для начала:

```sh
ssh -p 2222 agent@82.23.177.216 'uptime; df -h /; docker ps --format "{{.Names}} {{.Status}}"'
curl -sI https://core.offlinenet.io | head -1
```

## 1. Сервер жив, стек лежит

```sh
# Portainer → Stacks → нужный стек → Start (кнопкой, не в консоли)
# Логи — logs.offlinenet.io (Dozzle), контейнер по имени
docker restart <контейнер>        # только если Portainer недоступен
```

Если контейнер падает циклически — смотреть логи, не перезапускать вслепую.

## 2. Сервер жив, ОС или диск сломаны

1. Hostkey → **Snapshots** → последний снапшот → **Restore**.
2. Дождаться загрузки, проверить SSH и `docker ps`.
3. Проверить, что данные на месте: `/opt/stacks/btc/pgdata`, `/opt/stacks/counter/data`.
4. Если снапшот старее суток — догнать данные из restic (шаг 4).

Снапшот Hostkey — единственное, что возвращает сервер целиком. Без него — шаг 3.

## 3. Сервера нет: новый VPS с нуля

1. Hostkey → новый VPS, Ubuntu 26.04, тот же IP не гарантирован.
2. Пользователь `agent`, SSH-ключ `id_ed25519_stratum`, порт 2222.
3. Docker + `proxy_net`, `live-restore`.
4. Скопировать репозиторий: `git clone git@github.com:vdovets/Stratum.git`.
5. Секреты — из менеджера паролей и с Диска (`stratum-backups/keys/`, 7z).
6. Стеки — Portainer: `docs/inventory.md` даёт состав, `infra/*/docker-compose.yml` —
   конфигурацию. Порядок: `infra` (NPM) → `portal` → `monitor` → остальные.
7. Данные — шаг 4.

## 4. Данные: restic

Локальный репозиторий `/opt/backups/restic`, пароль `/root/.restic-pass`.

```sh
sudo env RESTIC_REPOSITORY=/opt/backups/restic RESTIC_PASSWORD_FILE=/root/.restic-pass \
  restic snapshots --last 3

# восстановить всё в тестовый каталог, потом копировать нужное
sudo env RESTIC_REPOSITORY=/opt/backups/restic RESTIC_PASSWORD_FILE=/root/.restic-pass \
  restic restore latest --target /tmp/restore

# один файл
sudo env RESTIC_REPOSITORY=/opt/backups/restic RESTIC_PASSWORD_FILE=/root/.restic-pass \
  restic dump latest /opt/stacks/counter/data/counter.db > /tmp/counter.db
```

Если локального репозитория нет (новый сервер):

1. Яндекс Диск → `disk:/stratum-backups/` → последний `restic-*.tar.gz`.
2. Распаковать, затем:
   `restic -r ./restic restore latest --target /tmp/restore` (пароль тот же).
3. Скопировать `/tmp/restore/opt/stacks/...` на место, выставить владельца.

## 5. Данные: BTC и счётчик

| Что | Откуда | Как |
|---|---|---|
| BTC-база | `/opt/stacks/btc/backup/*.dump` (7 последних) | `pg_restore -d btc <файл>` в контейнере `btc-db` |
| `counter.db` | restic | `restic dump latest ... > counter.db`, затем рестарт `counter` |

BTC-дампы лежат только на сервере: при потере диска — только restic (он включает
`/opt/stacks`, если так задано в `stratum-backup.service`; проверить перед учениями).

## 6. Бот и агент

```sh
git clone git@github.com:vdovets/Stratum.git && cd Stratum
scripts/deploy-tgbridge.sh          # код бота + рестарт
scripts/deploy-tgbridge.sh --portal-only   # только портал
```

Нужны: ключ `ops/ssh/id_ed25519_stratum`, токен Portainer в `/run/secrets`,
секреты стека `tgbridge` (`bridge.env`). Без них бот поднимется, но не ответит.

## 7. DNS и сертификаты

- A-записи `*.offlinenet.io` → `82.23.177.216` (reg.ru). Если IP новый — править
  в reg.ru, а для `stratum.*` — в icedns (панель Orangewebsite до DNS не доходит).
- Сертификаты NPM выпустит заново, когда DNS указывает на сервер; Force SSL включить.
- Полная карта — `docs/dns-map.md`.

## 8. Проверка после подъёма

```sh
curl -sI https://core.offlinenet.io | head -1        # 401 = живой, Access List
curl -s  https://counter.offlinenet.io/health         # публичный
docker ps --format '{{.Names}}' | wc -l              # ожидаемо ~20 контейнеров
```

Глазами: Kuma зелёный, на портале открываются BTC и Counter, бот отвечает на `/status`,
`/bindings` показывает темы.

## Сколько это занимает

| Сценарий | Время |
|---|---|
| рестарт стека | 5 минут |
| снапшот Hostkey | 30–60 минут |
| новый VPS + стеки + restic | 3–6 часов |
| новый VPS без снапшота и без restic | не восстановить: данных нет |
