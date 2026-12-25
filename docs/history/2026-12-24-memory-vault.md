# Единая память: зеркало Obsidian-vault на сервере — запуск (2026-12-24)

## Что сделано

- На хосте stratum создан отдельный rclone-remote `yandex-memory`
  (WebDAV, `https://webdav.yandex.ru`, папка `Obsidian_memory`):
  конфиг `/root/.config/rclone/memory-vault.conf` (600). Пароль приложения
  WebDAV введён владельцем через `scripts/ask-secret.sh`, передан скрипту
  через stdin и записан только в rclone obscure-виде.
- Первый `--setup`: `--check` код 0, `setup-ok`, локально 7 файлов.
- Зеркало: `/srv/stratum/volume/var/memory-vault`
  (в контейнере `/workspace/var/memory-vault`), вне git-репозитория Stratum.
- Установлен таймер `memory-vault-sync.timer` (раз в 5 минут):
  active/enabled; первый `--sync` — `sync-ok`, `ExecMainStatus=0`.
- `AGENTS.md` в vault был .docx-архивом под именем .md; переведён в
  markdown, в `type (...)` добавлен `idea`, дополнен раздел шаблонов.
  Добавлены `templates/entity.md`, `concept.md`, `project.md`,
  `comparison.md`; всё отправлено в Яндекс.Диск через `--sync`.
- Бэкап установки: `inbox/backups/memory-vault-install/20261224T055358Z-oUc9iI`
  (старые файлы/absent.txt + rollback.sh).

## Где видно

- Состояние: `sudo bash /srv/stratum/volume/scripts/memory-vault-sync.sh --status`
- Таймер: `systemctl is-active memory-vault-sync.timer` = active;
  `systemctl is-enabled memory-vault-sync.timer` = enabled.
- Файлы: `/workspace/var/memory-vault/` (AGENTS.md, index.md, log.md,
  templates/, папки 00_inbox…).

## Как проверить и откатить

```sh
sudo bash /srv/stratum/volume/scripts/memory-vault-sync.sh --check
sudo bash /srv/stratum/volume/scripts/install-memory-vault-sync.sh --status
sudo bash /srv/stratum/volume/scripts/memory-vault-sync.sh --rollback \
  /srv/stratum/volume/inbox/backups/memory-vault/daily-YYYY-MM-DD.tar.gz
sudo bash /srv/stratum/volume/scripts/install-memory-vault-sync.sh --rollback \
  /srv/stratum/volume/inbox/backups/memory-vault-install/20261224T055358Z-oUc9iI
```

Примечание: временный `/tmp/dsh-secrets/yandex_webdav` в контейнере
остался — удалить вручную (в sandbox запрещено удаление вне рабочей папки).
