---
topic: Регламент: автоматические PR не падают на pre-commit/preflight из-за карточки
branch: fix/reglament-autopr-99
worktree: .worktrees/reglament-autopr-99
pr: #1264
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — авто-ветки journal-polygon/debt-sweep/portal-pulse/journal-slot-check создают валидную карточку и проходят preflight; тесты 24/24
долгов заведено: 0 / в очереди: 95 (ledger, вне git)
---
# Регламент: карточка для автоматических PR — 2026-12-24
## Цель и контракт
Долги 579/585/664/582: автокоммиты и PR регламента падают на pre-commit хуке (нужна карточка сессии) и preflight «Простыми словами». Контракт: автоматические ветки создают валидную карточку до коммита, не пополняют активные сессии; тесты проходят.
## План
- [x] `scripts/journal-slot-check.mjs`: slotCard с полным скелетом (`## План`, `Портал:`, `## Сделано`), `status: готово`, `state: archived`; ≤40 строк.
- [x] `scripts/journal-polygon-run.sh`, `scripts/debt-sweep.mjs`, `scripts/portal-pulse.mjs`: карточка создаётся до коммита и попадает в `git add`.
- [x] `scripts/analytics-refresh-run.sh`: карточка не активная (`status: готово`, `state: archived`).
- [x] Тесты 24/24 (`journal-slot-check`, `debt-sweep`, `portal-pulse`), `check-session-card` на сгенерированной карточке ок.
- [ ] PR и зелёные проверки; закрытие долгов 579/585/664/582 — после «да» владельца.
Портал: изменение скриптов регламента; portal-sync проверить.
## Сделано
- Автоматические ветки теперь проходят pre-commit хук (карточка с `branch:` и планом) и preflight (Простыми словами/Без ИИ); активные сессии не растут.
## Сомнения
- Долги 579/585/664/582 закрываю в ledger только после вашего «да» (договорённость).
- `docs/pulse-*` и `journal/*` ветки по-прежнему создают PR с авто-мержем; карточка не активная.
## Проверки
- `node --test scripts/journal-slot-check.test.mjs scripts/debt-sweep.test.mjs scripts/portal-pulse.test.mjs` (24/24); `node --check`; `check-session-card`; `check-secrets`; `portal-sync --check`.
## Публикация
317000c5
## Дифф
scripts/journal-slot-check.mjs; scripts/journal-polygon-run.sh; scripts/debt-sweep.mjs; scripts/portal-pulse.mjs; scripts/analytics-refresh-run.sh; карточка.
## Долги
- нет
проверено: 2026-12-24, тесты и проверки репозитория; прод не тронут
Простыми словами: автоматические ночные/дневные задачи падали, потому что их коммиты не проходили проверку «сначала карточка сессии»; теперь каждая такая ветка сама делает правильную карточку, и PR открываются.
Без ИИ: тесты, check-session-card, check-secrets, портал — скриптами; ИИ — только код и тексты.
