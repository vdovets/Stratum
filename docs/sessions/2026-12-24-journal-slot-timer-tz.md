---
topic: journal-slot-check.timer: расписание 01:15/13:15 МСК (Europe/Moscow)
branch: fix/journal-slot-timer-tz-108
worktree: .worktrees/journal-slot-timer-tz-108
pr: #1273
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — OnCalendar таймера получил Europe/Moscow и совпадает с реестром (01:15/13:15 МСК); тест 1/1; установка на хост — после мержа/«да»
долгов заведено: 0 / в очереди: 79 (ledger, вне git)
---
# journal-slot-check.timer: часовой пояс — 2026-12-24
## Цель и контракт
Долг 581: `OnCalendar=*-*-* 01,13:15:00` в локальной TZ хоста (+01:00) = 03:15/15:15 МСК, а `docs/tasks/registry.json` обещает 01:15 и 13:15 МСК. Контракт: таймер явно в `Europe/Moscow` (`OnCalendar=*-*-* 01,13:15:00 Europe/Moscow`), тест сверяет с реестром; на хост ставится через `scripts/install-journal-slot-timer.sh --apply` (бэкап/откат) — отдельно, после мержа и «да».
## План
- [x] `infra/reglament/journal-slot-check.timer`: добавить `Europe/Moscow`.
- [x] Тест `scripts/journal-slot-timer-tz.test.mjs` (1/1).
- [x] `check-session-card`, `check-secrets`, `sessions-index`, `inventory`.
- [ ] PR и проверки; установку таймера на хост сделать после мержа; долг 581 закрыть после установки.
Портал: продуктовая страница не меняется; отдельная страница не нужна.
## Сделано
- Расписание таймера теперь явно московское и совпадает с обещанием реестра; без установки на хост прод не менялся.
## Сомнения
- Нужно ли владельцу именно 01:15/13:15 МСК (как в реестре) или 03:15/15:15 (как работало)? Исправил на реестр; если хотели иначе — поправить реестр и таймер вместе.
## Проверки
- `node --test scripts/journal-slot-timer-tz.test.mjs` (1/1); `grep OnCalendar infra/reglament/journal-slot-check.timer`.
## Публикация
0a1dba99
## Дифф
infra/reglament/journal-slot-check.timer; scripts/journal-slot-timer-tz.test.mjs; карточка; закрытие карточек session-card-plan и plane-alert-name (влиты ранее).
## Долги
- нет
проверено: 2026-12-24, тест 1/1; хост не тронут (установка после мержа)
Простыми словами: таймер сторожа журнала запускался по времени хоста (+1) в 03:15/15:15 МСК, а в реестре обещано 01:15/13:15 МСК; теперь в таймере явно указано московское время; чтобы это заработало на сервере, после мержа нужно переустановить таймер скриптом (с бэкапом и откатом).
Без ИИ: тест 1/1, grep, check-session-card, check-secrets — скриптами; ИИ — только код и тексты.
