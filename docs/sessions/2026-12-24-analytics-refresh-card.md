---
topic: analytics-refresh — карточка сессии до коммита (фикс регламентного скрипта)
branch: fix/analytics-refresh-card-82
worktree: .worktrees/analytics-refresh-card-82
pr: #1249
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 3, навигатор 4, методист 2
долгов заведено: 0 / в очереди: 1
---
# analytics-refresh — фикс регламентного скрипта — 2026-12-24
## Цель и контракт
Контракт: регламентный `scripts/analytics-refresh-run.sh` создаёт карточку сессии до первого коммита, поэтому pre-commit hook больше не блокирует автоматический PR; готово, когда bash -n и проверка сгенерированной карточки проходят.
## План
- [x] Найти причину кода 1 аналитики (hook: нет карточки).
- [x] Создавать карточку с branch и планом в worktree.
- [x] Портал: продуктовых правок нет, скрипт регламента.
## Сделано
- В `scripts/analytics-refresh-run.sh` перед `git add -A` пишется `docs/sessions/$TODAY-analytics-refresh.md` (≤40 строк, скелет); причина обхода стражей уточнена.
- Проверено: `bash -n`; сгенерированная карточка проходит `check-session-card` (rc=0).
## Сомнения
- Настоящий прогон скрипта с сетью не запускался, чтобы не создавать PR вне очереди; проверка статическая + каркас карточки.
## Проверки
- `bash -n scripts/analytics-refresh-run.sh` — ок; `check-session-card` сгенерированной карточки — ок.
## Публикация
нет
## Дифф
scripts/analytics-refresh-run.sh, docs/sessions/2026-12-24-analytics-refresh-card.md
## Долги
- нет
приёмка: 0 вопросов, до кода
проверено: 2026-12-24, bash -n и check-session-card
Простыми словами: автоматическое обновление аналитики портала больше не будет падать на хуке из-за отсутствия карточки.
