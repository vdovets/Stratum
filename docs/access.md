# Доступы и где лежат секреты

Значения **не хранятся в репозитории**. Здесь только карта: что нужно и где взять.

## Сервер

| Что | Где |
|---|---|
| SSH | ключ `id_ed25519_hostkey_de` (у владельца, вне OneDrive) |
| root | только ключ, пароль отключён |
| Консоль | панель Hostkey (VNC), пароль root в письме провайдера |

## Сервисы

| Сервис | Учётка | Где пароль |
|---|---|---|
| Portainer (`infra.offlinenet.io`) | `Stratum_admin` | менеджер паролей владельца |
| NPM (`nginx.offlinenet.io`) | `Stratum_admin` | менеджер паролей |
| Kuma (`status.offlinenet.io`) | `Stratum_admin` | менеджер паролей |
| Dozzle (`core.offlinenet.io`) | Access List в NPM | менеджер паролей |
| code-server (`code.offlinenet.io`) | пароль в `/opt/stacks/code/.env` | файл на сервере |
| DSH (`agents.offlinenet.io`) | токен в ссылке запуска | лог контейнера `dsh` |

## Ключи API

| Ключ | Назначение | Где |
|---|---|---|
| DeepSeek `stratum-server` | агент на сервере | `/opt/stacks/dsh/home/.credentials.yaml` |
| Portainer API token | управление стеками | менеджер паролей; для агента — `/run/secrets/portainer-token` |
| Kuma API | мониторы | менеджер паролей |
| Telegram `@stratumagent_bot` | бот агента | BotFather, у владельца |
| restic | расшифровка бэкапов | `/root/.restic-pass` на сервере |

## Каталог секретов для агента

Хост: `/opt/stacks/dsh/secrets/` → контейнер: `/run/secrets/` (только чтение).
Файлы создаёт владелец, агент читает по необходимости:

```
/run/secrets/portainer-token
/run/secrets/kuma-credentials
/run/secrets/restic-password
```

В репозиторий этот каталог не попадает никогда.
