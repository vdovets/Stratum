# ops/ssh — рабочая папка SSH

Здесь лежат `config`, `known_hosts` и приватные ключи агента. Каталог смонтирован
в контейнер `dsh` как часть `/workspace` (на хосте — `/srv/stratum/volume`).

**Ключи в git не попадают:** `.gitignore` исключает `ops/ssh/id_*` и `ops/ssh/known_hosts*`.
Публичные части (`*.pub`) коммитить можно — это не секрет.

## Ключи

| Файл | Кто | Статус |
|---|---|---|
| `id_ed25519_hostkey_de` | владелец (ноутбук) | вне репозитория |
| `id_ed25519_stratum` | агент в контейнере `dsh` | создан и авторизован 2026-11-30, проверено |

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

## GitHub (deploy key агента)

Для push в `github.com:vdovets/Stratum` создан отдельный ключ
`id_ed25519_github` (приватная часть в git не попадает). Публичная часть:

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJNp2JBipvic/C/p99RuurFtXtqN/J/p0464E4IuFIrS stratum-agent@github
```

Владелец добавляет её в GitHub → Settings → Deploy keys → Add deploy key,
**с правом записи** (Allow write access). После этого push:

```sh
GIT_SSH_COMMAND='ssh -i ops/ssh/id_ed25519_github \
  -o UserKnownHostsFile=ops/ssh/known_hosts.github' \
  git push -u origin feat/<ветка>
```

`known_hosts.github` заполняется `ssh-keyscan -t ed25519 github.com`.
Отзыв — удалить deploy key в GitHub; ключ после этого бесполезен.
