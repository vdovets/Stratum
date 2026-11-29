# ops/ssh — рабочая папка SSH

Здесь лежат `config`, `known_hosts` и приватные ключи агента. Каталог смонтирован
в контейнер `dsh` как часть `/workspace` (на хосте — `/srv/stratum/volume`).

**Ключи в git не попадают:** `.gitignore` исключает `ops/ssh/id_*` и `ops/ssh/known_hosts*`.
Публичные части (`*.pub`) коммитить можно — это не секрет.

## Ключи

| Файл | Кто | Статус |
|---|---|---|
| `id_ed25519_hostkey_de` | владелец (ноутбук) | вне репозитория |
| `id_ed25519_stratum` | агент в контейнере `dsh` | создан 2026-11-30, ждёт добавления в `authorized_keys` |

## Генерация ключа под конкретный сервер

```sh
ssh-keygen -t ed25519 -a 100 -C "agent@<host>" -f ops/ssh/id_ed25519_<host>
```

Публичную часть добавляем на сервере:

```sh
echo "$(cat ops/ssh/id_ed25519_<host>.pub)" >> /home/agent/.ssh/authorized_keys
```

## Подключение агента

```sh
ssh -p 2222 -i ops/ssh/id_ed25519_stratum \
    -o UserKnownHostsFile=ops/ssh/known_hosts \
    agent@82.23.177.216 'hostname; id'
```

`known_hosts` заполняется через `ssh-keyscan -p 2222 -t ed25519 82.23.177.216`.
Отзыв доступа — удалить строку ключа из `authorized_keys` пользователя `agent`.

Пока ключ не авторизован, агент работает через API Portainer —
см. [docs/decisions/0002-agent-access.md](../../docs/decisions/0002-agent-access.md).
