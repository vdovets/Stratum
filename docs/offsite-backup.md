# Внешние бэкапы (Яндекс Диск)

## Зачем

Локальный бэкап на том же сервере не спасает от потери машины. Копия на Диске —
первый уровень офсайта. Позже добавим второе хранилище (S3 или другой аккаунт).

## Как устроено

```
03:30 (systemd timer)
   └─ stratum-backup.sh
        ├─ restic backup /opt/stacks       → /opt/backups/restic
        ├─ restic forget --prune           → хранить 7/4/6
        └─ stratum-offsite.py              → tar.gz → Яндекс Диск /stratum-backups
```

Почему tar, а не restic напрямую: rclone-бэкенд Яндекса требует refresh-токен,
а у нас обычный OAuth. Прямой REST API проще и не тянет лишних зависимостей.

## Файлы

| Что | Где |
|---|---|
| скрипт бэкапа | `/usr/local/bin/stratum-backup.sh` |
| выгрузка | `/usr/local/bin/stratum-offsite.py` |
| токен Диска | `/root/yandex-token` (600) |
| пароль restic | `/root/.restic-pass` (600) |
| локальный репозиторий | `/opt/backups/restic` |
| на Диске | `disk:/stratum-backups/`, хранится 7 последних архивов |

## Восстановление

1. Скачать архив с Диска (вручную или через API).
2. Распаковать: `tar -xzf restic-YYYYMMDD-HHMM.tar.gz -C /tmp/restore`.
3. Подставить репозиторий и пароль:

```sh
export RESTIC_PASSWORD_FILE=/root/.restic-pass
export RESTIC_REPOSITORY=/tmp/restore/restic
restic snapshots
restic restore latest --target /tmp/out
```

4. Проверить содержимое и скопировать нужное на место.

## Проверка

```sh
systemctl start stratum-backup.service
systemctl show stratum-backup.service -p ExecMainStatus   # ждём 0
journalctl -u stratum-backup.service -n 30 --no-pager
```

## Журнал проверок

| Дата | Что делали | Результат |
|---|---|---|
| 2026-11-29 | Скачали последний архив с Диска, распаковали, подняли restic, развернули в `/tmp` | ✅ 141 файл, все стеки на месте, `kuma.db` читается |

Проверка не затрагивает живую систему: восстановление идёт в отдельный каталог.

## Ограничения

- Архив содержит весь restic-репозиторий; при росте данных станет больше.
- Токен Яндекса долгоживущий, но не вечный: при истечении выгрузка упадёт с 401 —
  проверяй `/backup` в боте, там видно состояние.
- Пароль restic обязателен для восстановления: без него архивы бесполезны.
