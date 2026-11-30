# Бэкапы: локально и на Яндекс Диск

## Схема (после 2026-11-30)

```
03:30 (systemd timer stratum-backup.timer)
   └─ /usr/local/bin/stratum-backup.sh
        1. restic → /opt/backups/restic          (локально, быстрое восстановление)
           restic forget --prune                 (7 дней / 4 недели / 6 месяцев)
        2. tar.gz локального репозитория → Яндекс Диск (REST API, 7 архивов)
           /usr/local/bin/stratum-offsite.py
        3. push-отметка в Uptime Kuma «Бэкап restic» (монитор id 14)
```

Если ночной прогон не случится, Kuma поднимет тревогу в Telegram — раньше сбой
можно было не заметить (так и вышло 2026-11-30: бэкап упал в 03:30, а узнали
только вечером при ручной проверке).

## Что попадает в бэкап

```
/opt/stacks            стеки и конфиги сервисов
/srv/stratum/volume    репозиторий проекта (docs, journal, ops)
/opt/ops-runner        скрипт и настройки ops-runner
/usr/local/bin         служебные скрипты
/etc/systemd/system    юниты и таймеры
/root/.config/rclone   настройка внешнего хранилища
```

Исключается: `/opt/stacks/stt/cache` (кеш модели whisper, ~460 МБ — скачивается
заново), `*.log`.

## Сбой 2026-11-30 и что поменяли

Ночной прогон упал на шаге выгрузки: WebDAV Яндекса отдавал `500` и `EOF` на
больших `PUT`, restic делал повторы 15 минут и завершился с ошибкой. Локальный
снимок при этом создался, то есть без внешней копии мы оставались сутки.

Что сделано:

| Было | Стало |
|---|---|
| второй restic-репозиторий поверх WebDAV | проверенный путь: `tar.gz` локального репозитория + REST API Диска |
| в бэкап попадал кеш модели whisper (464 МБ) | исключён |
| сбой бэкапа нигде не виден | push-монитор Kuma «Бэкап restic», алерты в Telegram |
| причина известна только из journalctl | этот документ + скрипт в репозитории `infra/backup/stratum-backup.sh` |

Старый WebDAV-репозиторий `rclone:yandex-disk:stratum-restic` оставлен как есть
(2 снимка), но в ежедневной схеме не используется.

## Проверка

```bash
# локальные снимки
sudo env RESTIC_PASSWORD_FILE=/root/.restic-pass \
  restic -r /opt/backups/restic snapshots --latest 3

# целостность
sudo env RESTIC_PASSWORD_FILE=/root/.restic-pass \
  restic -r /opt/backups/restic check

# архивы на Диске
sudo python3 /usr/local/bin/stratum-offsite.py   # печатает uploaded/removed
```

Восстановление из архива: скачать `restic-*.tar.gz` с Диска, распаковать,
`restic -r ./restic restore latest --target /path`.

## Снимки на Hostkey

Снимок гипервизора — это «фотография» всего сервера, включая загрузчик и систему.
Он не заменяет бэкап (данные в момент снимка могут быть несогласованы), но даёт
быстрый откат, если сервер не поднимается. Делается в панели Hostkey перед
крупными изменениями; хранится отдельно от наших файлов.
