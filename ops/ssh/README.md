# ops/ssh — рабочая папка SSH

Здесь лежат `config` и `known_hosts` для серверов проекта.

**Приватные ключи сюда не кладём:** workspace синхронизируется через OneDrive.
Ключи — в `%USERPROFILE%\.ssh\` (вне OneDrive), `config` ссылается на них.

## Генерация ключа под конкретный сервер

```powershell
ssh-keygen -t ed25519 -a 100 -C "agent@<host>" -f "$env:USERPROFILE\.ssh\id_ed25519_<host>"
```

Публичную часть (`id_ed25519_<host>.pub`) можно передавать — она не секрет.
Её содержимое добавляется на сервере в `~/.ssh/authorized_keys` пользователя `agent`.

## Пример `ops/ssh/config`

```sshconfig
Host srv1
    HostName 203.0.113.10
    User agent
    IdentityFile ~/.ssh/id_ed25519_srv1
    IdentitiesOnly yes
    UserKnownHostsFile ~/Documents/deepseek-harness/default-workspace/ops/ssh/known_hosts
    StrictHostKeyChecking accept-new
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

`UserKnownHostsFile` указывает внутрь workspace, потому что запись в `~/.ssh` может быть
закрыта файловой песочницей агента.

## Проверка

```powershell
ssh -F ops/ssh/config srv1 "hostname; id; sudo -n true && echo sudo-ok"
```

`known_hosts` — обычный файл с отпечатками серверов, его можно держать в git.
