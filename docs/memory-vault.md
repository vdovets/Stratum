# Единая память: зеркало личного Obsidian-vault на сервере

Дата: 2026-12-24. Статус: **работает** — rclone настроен, зеркало синхронизировано, таймер active/enabled. История выкладки — [2026-12-24-memory-vault.md](history/2026-12-24-memory-vault.md).

## Что это

Личное хранилище Obsidian владельца лежит на Яндекс.Диске в папке `Obsidian_memory`,
синхронизируется с iPhone через плагин Remotely Save (WebDAV). Для агентов на сервере
держится **локальное зеркало** этой папки:

- `/srv/stratum/volume/var/memory-vault` (в контейнере — `/workspace/var/memory-vault`);
- путь в `var/` — вне git-репозитория Stratum; личная память не смешивается с его CI;
- конфиг rclone: `/root/.config/rclone/memory-vault.conf` (600, только root);
- состояние и лог rclone: `/srv/stratum/volume/var/memory-vault-sync/`;
- бэкапы зеркала: `/srv/stratum/volume/inbox/backups/memory-vault/`.

## Как идёт синхронизация

1. Телефон (Obsidian + Remotely Save) ⇄ Яндекс.Диск (WebDAV), только пока Obsidian открыт.
2. Сервер: `rclone copy --update` remote→local и local→remote по таймеру
   `memory-vault-sync.timer` (каждые 5 минут; [юнит](../infra/memory-vault/memory-vault-sync.timer)).
3. Удаления **не переносятся**; при расхождении побеждает более новый файл.
   Правило «один писатель на файл»: телефон пишет в `00_inbox/`, агенты — в
   `01_sources/`, `02_wiki/`, `index.md`, `log.md`.
4. Исключения зеркала: `.obsidian/`, `.trash/`, скрытые (`.`) и `_`-файлы — их
   Remotely Save по умолчанию тоже не синхронизирует; так пароли плагина
   (`data.json`) в облако и на сервер не попадают.

## Подключение (одна тайна, одна строка)

Пароль приложения WebDAV вводится в терминале контейнера без эха:

```sh
cd /workspace && bash scripts/ask-secret.sh yandex_webdav
```

Секрет ложится в `/tmp/dsh-secrets/yandex_webdav` (600). Дальше — на хосте (через ssh
с ключом `ops/ssh/id_ed25519_stratum`, порт 2222), пароль передаётся скрипту через stdin
и печатается только в `rclone obscure`-виде:

```sh
ssh -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo -n bash /srv/stratum/volume/scripts/memory-vault-sync.sh --setup --login <Яндекс-почта>' \
  < /tmp/dsh-secrets/yandex_webdav
```

После успеха удалить временный файл секрета. Затем — установка таймера:

```sh
```sh
# с хоста stratum (из /srv/stratum/volume)
cd /srv/stratum/volume && sudo -n bash scripts/install-memory-vault-sync.sh --apply
# или из контейнера
ssh -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'cd /srv/stratum/volume && sudo -n bash scripts/install-memory-vault-sync.sh --apply'
```
## Проверка

```sh
# на хосте
sudo /srv/stratum/volume/scripts/memory-vault-sync.sh --check
sudo /srv/stratum/volume/scripts/memory-vault-sync.sh --status
sudo /srv/stratum/volume/scripts/install-memory-vault-sync.sh --status
```

Критерий: `--check` код 0 («доступ к yandex-memory:Obsidian_memory есть»);
в `/workspace/var/memory-vault` виден `AGENTS.md` и файлы vault; новая заметка с
телефона появляется в зеркале после синка; `systemctl is-active memory-vault-sync.timer`
= active. Каждый `--sync` раз в сутки кладёт `daily-YYYY-MM-DD.tar.gz` в бэкапы
(хранятся 14 дней).

## Откат

```sh
# зеркало из архивного tar.gz (перед заменой снимается before-rollback-*)
sudo /srv/stratum/volume/scripts/memory-vault-sync.sh --rollback \
  /srv/stratum/volume/inbox/backups/memory-vault/daily-YYYY-MM-DD.tar.gz
# снять таймер и вернуть прежние файлы установки
sudo /srv/stratum/volume/scripts/install-memory-vault-sync.sh --rollback \
  /srv/stratum/volume/inbox/backups/memory-vault-install/<штамп>-XXXXXX
```

## Ограничения и риски

- Remotely Save на iOS синхронизируется только при открытом Obsidian; фонового синка нет.
- Два одновременных писателя в один файл дадут расхождение по mtime — проигравший
  вариант не переносится; поэтому дисциплина папок и «один писатель» обязательна.
- WebDAV-пароль приложения даёт доступ только к Диску, но не к почте Яндекса;
  rclone-конфиг с obscured-паролем равен паролю по стойкости — файл 600 и только root.
- Яндекс.Диск WebDAV периодически отдаёт 500/EOF (см. [backup-checks.md](backup-checks.md));
  при сбое синк просто повторится по таймеру, удаления не применяются.
