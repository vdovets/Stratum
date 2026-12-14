# Бэкапы: локально и на Яндекс Диск

## Схема (после 2026-11-30)

```
03:30 (systemd timer stratum-backup.timer)
   └─ /usr/local/bin/stratum-backup.sh
        1. restic → /opt/backups/restic          (локально, быстрое восстановление)
           restic forget --prune                 (7 дней / 4 недели / 6 месяцев)
        2. tar.gz локального репозитория → Яндекс Диск, частями по 250 МБ
           /usr/local/bin/stratum-offsite.py     (части + манифест, 7 комплектов)
        3. push-отметка в Uptime Kuma «Бэкап restic» (монитор id 14)

каждый час (systemd timer backup-freshness.timer)
   └─ /usr/local/bin/backup-freshness.sh
        max(все снимки restic) старше 36 ч → push down в Kuma «Свежесть бэкапа»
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
заново), `/opt/stacks/counter/data/geoip*.csv` и `geoip-city.csv.bin` (850 МБ
скачиваемого GeoIP: 2026-12-03 они раздули архив до 320 МБ и ночная выгрузка
перестала укладываться в таймаут), `*.log`.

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
| причина видна только из journalctl | причина в `/var/lib/stratum/backup-last-error` и в сообщении Kuma, полный лог — `/var/log/stratum-backup.log` (14.12) |

Старый WebDAV-репозиторий `rclone:yandex-disk:stratum-restic` оставлен как есть
(2 снимка), но в ежедневной схеме не используется.

## Сбой 08–12.12: мёртвый токен и архив на 1,1 ГБ

С 08.12 выгрузка падала с `HTTP 401` три раза за ночь: токен Диска
`/root/yandex-token` отозвали. Локальный restic при этом работал — сутки шли без
внешней копии, а Kuma «Бэкап restic» горела красным.

Пока токен чинился, выросла вторая причина: репозиторий дошёл до 1,1 ГБ, а схема
клала весь `tar.gz` в `/tmp` и в один `PUT`. Большой PUT на Диск рвётся по
таймауту и не говорит «дошло или нет». Поэтому 13.12 выгрузка переписана:

| Было | Стало |
|---|---|
| один файл `restic-….tar.gz` (до 1,1 ГБ) | части по 250 МБ `….tar.gz.part-000…` |
| «успех» = PUT не упал | каждая часть: размер и sha256; последним — манифест комплекта |
| ротация считала файлы | ротация считает комплекты (части + манифест) |
| архив в `/tmp` (tmpfs 4 ГБ) | `/var/tmp/offsite-build` на диске |

Ключевая мысль: **манифест — это отметка «комплект целый»**. Пока его нет,
части неудавшейся выгрузки удаляются, и следующий прогон не оставляет мусора.

## Где искать причину сбоя (2026-12-14)

До 14.12 скрипт писал только в journal, а журнал root-юнита агенту недоступен,
в Kuma уходило голое `backup-failed` — причину падений 08–12.12 искали в памяти
сессий и документе. Теперь `stratum-backup.sh` сам ведёт лог и состояние:

- `/var/log/stratum-backup.log` — весь вывод прогона (родительский процесс
  перезапускает себя под `tee`, код возврата передаётся через файл состояния);
- `/var/lib/stratum/backup-last-rc` — код возврата последнего прогона;
- `/var/lib/stratum/backup-last-error` — последняя строка лога при сбое
  (при успехе удаляется), она же уходит в Kuma «Бэкап restic» как
  `backup-failed · <строка>`.

Один раз после мержа скрипт нужно переустановить на хосте (`check-installed.sh`
напомнит дрейфом); таймер перезапускать не нужно — `ExecStart` тот же.
## Ротация архивов (после 2026-12-02)

Скрипт выгрузки живёт в репозитории: `infra/backup/stratum-offsite.py`.
На сервере — `/usr/local/bin/stratum-offsite.py` (установлен из репозитория):

```bash
sudo install -o root -g root -m 755 infra/backup/stratum-offsite.py /usr/local/bin/stratum-offsite.py
```

Правила ротации (комплектами, с 2026-12-13):

- один комплект = `restic-ГГГГММДД-ЧЧММ.tar.gz.part-NNN` + `….manifest.json`;
- хранится 7 комплектов; старый комплект удаляется целиком — части вместе с манифестом;
- старые однофайловые `restic-….tar.gz` считаются комплектами из одного файла и уходят
  первыми как самые старые;
- манифест пишется последним: пока его нет, комплект не целый, а части неудавшейся
  выгрузки удаляются в `except`;
- каталоги `/stratum-backups/keys`, `chat`, `archive` и любые чужие файлы не удаляются никогда;
- локальные архив и части живут в `/var/tmp/offsite-build` и удаляются в `finally`:
  репозиторий вырос до 1,1 ГБ и в `/tmp` (tmpfs 4 ГБ) ему тесно.
- перед снимком `stratum-backup.sh` сливает WAL счётчика в основную базу.

Место на Диске (замер 2026-12-13): занято **3,56 ГБ из 112,7 ГБ**, свободно 109,2 ГБ;
7 комплектов по ~1,1 ГБ — это ~7,7 ГБ. Скрипт сам проверяет место: `check_space()`
до выгрузки отказывает, если свободно меньше архива + 100 МБ, а `--list` и итог
прогона печатают «занято X из Y, свободно Z» (4 теста).

Причина правила: 2026-12-02 ротация считала все элементы подряд и удалила каталог
`keys` с recovery-архивом. Восстановили из корзины Яндекса, скрипт переписали,
регрессию закрыли тестом `infra/backup/test_offsite.py`:

```bash
python3 infra/backup/test_offsite.py     # 23 проверки: части, манифест, ротация, место
python3 infra/backup/test_freshness.py   # 10 проверок: max(), порог 36 ч, push
```

Откат: `/root/stratum-offsite.py.bak-20261202` — прежняя версия.

## Проверка установленного и квартальный `--verify`

Установленные в `/usr/local/bin` скрипты — копии, и они умеют отставать: 13.12
ночной прогон шёл старым `stratum-offsite.py` без `check_space()`, потому что
репозиторий обновили, а хост — нет. Ошибка молчит: бэкап «работает», просто
другой версией.

- `infra/backup/check-installed.sh` — сверяет `cmp` три пары
  (`stratum-offsite.py`, `backup-freshness.sh`, `stratum-backup.sh`) с репозиторием
  и смотрит возраст отметки `/var/lib/stratum/offsite-verify-at` (пишет сам
  `--verify`, лимит 120 дней).
- Таймер `backup-drift.timer` — ежедневно 05:20 CET (06:20 МСК); установка
  `sudo bash /srv/stratum/volume/scripts/install-backup-drift.sh --apply`.
- Монитор Kuma **«Скрипты бэкапа» (id 30)** — push раз в сутки:
  `up installed-ok · verify-Nd` или `down drift` / `down verify-due-…`.
  URL — `/etc/stratum/kuma-backup-scripts.push` (600).

Push ночного бэкапа теперь говорит, какой комплект уехал: `stratum-backup.sh`
читает `/var/lib/stratum/offsite-last` (его пишет `stratum-offsite.py` после
манифеста) и шлёт `backup-ok · restic-YYYYMMDD-HHMM · NNNN MB`.

## Проверка

```bash
# локальные снимки
sudo env RESTIC_PASSWORD_FILE=/root/.restic-pass \
  restic -r /opt/backups/restic snapshots --latest 3

# целостность
sudo env RESTIC_PASSWORD_FILE=/root/.restic-pass \
  restic -r /opt/backups/restic check

# комплекты на Диске: имена, размеры, манифест
sudo python3 /usr/local/bin/stratum-offsite.py --list

# проверка последнего комплекта: скачать части, сверить sha256, открыть tar,
# выборочно распаковать config/keys/snapshots/index и посчитать снимки
sudo python3 /usr/local/bin/stratum-offsite.py --verify

# что Kuma сейчас видит о свежести
sudo systemctl start backup-freshness.service
sudo journalctl -u backup-freshness -n 3 --no-pager
```

Восстановление из архива: скачать `restic-*.tar.gz` с Диска, распаковать,
`restic -r ./restic restore latest --target /path`.

**Важно про SQLite (Counter).** База счётчика живёт в режиме WAL: свежие данные
лежат в `counter.db-wal`, а сам `counter.db` может быть почти пустым. Проверено
2026-12-03: восстановление только `counter.db` даёт пустую базу без таблиц.
Поэтому:

- восстанавливать надо **весь каталог** `/opt/stacks/counter/data` (или хотя бы
  `counter.db` + `counter.db-wal`), а не один файл;
- перед бэкапом `stratum-backup.sh` делает `PRAGMA wal_checkpoint(TRUNCATE)`,
  чтобы основная база была самодостаточной;
- проверка после восстановления: `PRAGMA integrity_check`, число `visitors` и
  `visits`, диапазон дат.

Drill 2026-12-03: архив `restic-20261202-2156.tar.gz` (167 МБ) скачан, `restic check`
— 8 снимков, ошибок нет; восстановлен каталог counter: integrity ok, 4 посетителя,
25 визитов, 3 страны.

Drill 2026-12-13 (новая схема): комплект `restic-20261212-2304` — 5 частей, 1131 МБ.
`stratum-offsite.py --verify` скачал части, sha256 каждой и всего архива сошлись,
tar.gz открылся, выборочно распакованы config/keys/snapshots/index, `restic` увидел
**13 снимков**. Полное восстановление данных — по квартальному drill.

Факт последней успешной выгрузки виден в двух местах: push-монитор Kuma
«Бэкап restic» (id 14) и снимок статуса журнала (`journal/kuma.py` →
«внешняя копия» в технических данных на `offlinenet.tech`).

## Свежесть бэкапа в Kuma

Монитор «Бэкап restic» отвечает на вопрос «ночной прогон прошёл?», а «Свежесть
бэкапа» — на другой: «последний снимок вообще свежий?». Если stratum-backup упал
до push, первый монитор молчит, а второй загорается, когда снимку больше 36 часов.

- Скрипт: `infra/backup/backup-freshness.sh` → `/usr/local/bin/backup-freshness.sh`.
- Юнит и таймер: `backup-freshness.service` (oneshot), `backup-freshness.timer`
  (каждый час, через 10 минут после загрузки).
- Время снимка — `max()` по всем снимкам restic, а не первый элемент списка.
- Push-URL монитора — `/root/.kuma-freshness-push` (600), в git не попадает.
- Установка (идемпотентна): `sudo bash scripts/install-backup-freshness.sh` — ставит скрипт
  и юнит, но **не перезаписывает и не включает таймер**: на новом хосте после неё
  `sudo systemctl enable --now backup-freshness.timer`.
- Проверка: `sudo systemctl start backup-freshness.service` →
  `up: последний снимок N ч назад (лимит 36 ч)`; в Kuma «Свежесть бэкапа» — зелёный.
- Тест: `python3 infra/backup/test_freshness.py` — 10 проверок, без сети
  (фальшивые restic и curl подставляются через `RESTIC_BIN`/`CURL_BIN`).
- Интервал монитора «Бэкап restic» — 108000 с (30 ч), а не 86400: пуш приходит
  раз в сутки, при ровно суточном окне Kuma успевала объявить down до следующего,
  а длинный прогон с повторами съедал бы запас. `edit 14 --interval 108000` —
  см. [kuma-monitor.md](kuma-monitor.md).
- Resend у «Бэкап restic» включён: `node scripts/kuma-monitor.mjs edit 14 --resend 1`
  (код 2FA — через `scripts/ask-secret.sh`, не в чат). Без Resend уведомление
  о падении приходит один раз и теряется.

## Снимки на Hostkey

Снимок гипервизора — это «фотография» всего сервера, включая загрузчик и систему.
Он не заменяет бэкап (данные в момент снимка могут быть несогласованы), но даёт
быстрый откат, если сервер не поднимается. Делается в панели Hostkey перед
крупными изменениями; хранится отдельно от наших файлов.

## Правила (железные)

1. Восстанавливаем **каталог**, а не файл: `counter.db` + wal — это одно целое.
2. Перед снимком — `PRAGMA wal_checkpoint(TRUNCATE)` (в скрипте с 2026-12-03).
3. Ротация трогает только наши комплекты (`restic-…tar.gz`, `…part-NNN`, `…manifest.json`); каталоги (`keys`, `chat`, `archive`) — никогда.
4. После каждой правки скриптов — `python3 infra/backup/test_offsite.py` и `python3 infra/backup/test_freshness.py`.
5. Раз в квартал — drill: `stratum-offsite.py --verify`, восстановить counter.db, сверить числа.
6. Любой сбой выгрузки — push в Kuma на любом исходе; молчащий монитор хуже красного.
7. У монитора «Бэкап restic» включён Resend: если он лежит дольше одного интервала,
   уведомление повторяется, а не приходит один раз.
