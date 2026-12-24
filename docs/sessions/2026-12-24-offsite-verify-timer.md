---
topic: stratum-offsite.py --verify: квартальный таймер и установка скриптом
branch: fix/offsite-verify-timer-110
worktree: .worktrees/offsite-verify-timer-110
pr: #1275
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — юнит-сервис запускает stratum-offsite.py --verify, таймер квартальный (01,04,07,10-01 06:00 Europe/Moscow), установщик с бэкапом/откатом; тест 1/1
долгов заведено: 0 / в очереди: 74 (ledger, вне git)
---
# Квартальная проверка офсайта — 2026-12-24
## Цель и контракт
Долг 236: `stratum-offsite.py --verify` не в расписании, квартальный drill руками, напоминания нет. Контракт: `stratum-offsite-verify.service` вызывает `/usr/bin/python3 /usr/local/bin/stratum-offsite.py --verify`, таймер квартальный (1 января/апреля/июля/октября 06:00 МСК, `Europe/Moscow`, `Persistent=true`), установка и откат — скриптом с бэкапом; таймер не включается сам.
## План
- [x] `infra/backup/stratum-offsite-verify.service` и `.timer`.
- [x] `scripts/install-offsite-verify-timer.sh` (`--apply`, `--rollback <stamp>`, бэкап, daemon-reload).
- [x] `scripts/offsite-verify-timer.test.mjs` (1/1); `docs/backup-checks.md`; `docs/admin-scripts.md`.
- [ ] PR и проверки; установка на хост после мержа/«да»; долг 236 закрыть после установки.
Портал: меняются документы проверки бэкапов и таблица админ-скриптов; отдельная страница не нужна.
## Сделано
- У внешней проверки появилось расписание и безопасный установщик; прод не менялся.
## Сомнения
- Квартал выбран 1-го числа в 06:00 МСК; если владелец хочет другой день/время — поправить таймер.
## Проверки
- `node --test scripts/offsite-verify-timer.test.mjs` (1/1); `bash -n scripts/install-offsite-verify-timer.sh`.
## Публикация
7402f30a
## Дифф
infra/backup/stratum-offsite-verify.{service,timer}; scripts/install-offsite-verify-timer.sh; scripts/offsite-verify-timer.test.mjs; docs/backup-checks.md; docs/admin-scripts.md; карточка; закрытие карточки plane-report-sub (влита).
## Долги
- нет
проверено: 2026-12-24, тест 1/1 и bash -n; хост не тронут (установка после мержа)
Простыми словами: проверка внешней копии бэкапа на Диске была только ручной; добавил квартальный таймер (1 января/апреля/июля/октября в 06:00 МСК) и установщик с бэкапом и откатом; сам таймер после установки включается отдельной командой, на сервере пока ничего не менял.
Без ИИ: тест 1/1, bash -n, check-session-card, check-secrets, catalog — скриптами; ИИ — только код и тексты.
