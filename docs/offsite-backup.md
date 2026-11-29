# Бэкапы: локально и на Яндекс Диск

## Схема

```
03:30 (systemd timer)
   └─ stratum-backup.sh
        1. restic → /opt/backups/restic          (локально, быстрое восстановление)
           restic forget --prune                 (7 дней / 4 недели / 6 месяцев)
        2. restic → rclone:yandex-disk:stratum-restic  (Яндекс Диск через WebDAV)
           restic forget --prune                 (та же политика)
```

Оба репозитория — обычные restic, снапшоты инкрементальные. Внешний доступен
по WebDAV с паролем приложения (`docs/access.md`), rclone настроен в
`/root/.config/rclone/rclone.conf`.

## Что попадает в бэкап

```
/opt/stacks            стеки и конфиги сервисов
/srv/stratum/volume    репозиторий проекта (docs, journal, ops)
/opt/ops-runner        скрипт и настройки ops-runner
/usr/local/bin         служебные скрипты
/etc/systemd/system    юниты и таймеры
/root/.config/rclone   настройка внешнего хранилища
```

## Файлы

| Что | Где |
|---|---|
| скрипт | `/usr/local/bin/stratum-backup.sh` |
| пароль restic | `/root/.restic-pass` (600) |
| локальное хранилище | `/opt/backups/restic` |
| внешнее | `yandex-disk:stratum-restic` (Диск, папка `stratum-restic`) |
| таймер | `stratum-backup.timer`, ежедневно 03:30 |

Старый вариант `stratum-offsite.py` (tar.gz через REST API) оставлен как резервный:
он не требует rclone. В расписании больше не используется.

## Восстановление

Локально:

```sh
export RESTIC_PASSWORD_FILE=/root/.restic-pass
export RESTIC_REPOSITORY=/opt/backups/restic
restic snapshots
restic restore latest --target /tmp/restore
```

Снаружи (если сервер потерян):

```sh
export RCLONE_CONFIG=/root/.config/rclone/rclone.conf   # или настроить заново
export RESTIC_PASSWORD_FILE=/root/.restic-pass
export RESTIC_REPOSITORY=rclone:yandex-disk:stratum-restic
restic snapshots
restic restore latest --target /tmp/restore
```

Пароль restic обязателен: без него архивы бесполезны. Хранить отдельно от сервера.

## Журнал проверок

| Дата | Что | Результат |
|---|---|---|
| 2026-11-29 | Восстановление из tar-архива с Диска в `/tmp` | ✅ 141 файл, все стеки, `kuma.db` читается |
| 2026-11-29 | Перевод на WebDAV-репозиторий | ✅ снапшот 57 МБ, на Диске 2.4 МБ |
