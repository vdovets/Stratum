---
topic: P3 — закрытие S-2026-12-0090 (гейт R-27) и S-2026-12-0091 (portal-sync шина событий)
branch: fix/p3-debts-process-67
worktree: .worktrees/p3-debts-process-67
pr: #1231
status: влито
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — S-2026-12-0090: гейт R-27 проверяет каждую видимую реплику-итог (код + тесты session-close/session-blocks-check 15/15), долг закрыт; S-2026-12-0091: в AREAS portal-sync добавлена «шина событий» → docs/portal/spiral.md, тест добавлен
долгов заведено: 0 / в очереди: 0
---
# P3 — закрытие S-2026-12-0090 и S-2026-12-0091 — 2026-12-23
## Цель и контракт
Закрыть два P3-долга плана: R-27 (проверка «Простыми словами/Без ИИ» в каждой видимой реплике-итоге) и слепую зону portal-sync на шине событий; код не расширять сверх нужного, соседний PR #811 не трогать.
## Сделано
- S-2026-12-0090 проверен как уже реализованный: `recall.mjs --blocks` считает `unchecked`, `session-close.mjs:checkBlocks` отказывает при пропуске в видимой реплике-итоге (PR #1067), шаг «Простыми словами» в `pr-ready`; тесты `session-close`/`session-blocks-check` 15/15; долг в плане и backlog закрыт.
- S-2026-12-0091: в `scripts/portal-sync.mjs` добавлена область «шина событий» (`scripts/lib/spiral-events.mjs`, `scripts/spiral-event.mjs`, тест) → страница `docs/portal/spiral.md`; тест `portal-sync` проверяет отказ без страницы и проход со страницей.
- Обновлены `docs/program/plan.json`, `docs/backlog.md`, карточка.
## Сомнения
S-0090 не требовал нового кода — гейт уже влит в PR #1067; закрываем долг по факту проверки, не выдаём метрику за новую. S-0091 закрывает только шину событий; страницы других областей не менялись.
## Проверки
- `node --test scripts/portal-sync.test.mjs scripts/session-blocks-check.test.mjs scripts/session-close.test.mjs` — 36/36; `node scripts/portal-sync.mjs --check --files scripts/spiral-event.mjs`; `pr-ready --scope=own`, `check-secrets.sh`, `links-check.mjs`, `check-session-card.mjs --all`, `change-record --check` — чисто.
## Публикация
44b3182c
## Дифф
scripts/{portal-sync.mjs,portal-sync.test.mjs}; docs/{program/plan.json,backlog.md,sessions/2026-12-23-p3-debts-process.md,sessions/active.md}.
## Долги
- нет
проверено: 2026-12-23, `node --test scripts/portal-sync.test.mjs scripts/session-blocks-check.test.mjs scripts/session-close.test.mjs`.
Простыми словами: закрыли два старых мелких долга процесса — проверка строк «Простыми словами/Без ИИ» уже работала, её подтвердили тестами; шина событий теперь не может изменить код без обновления страницы «Спираль».
Без ИИ: тесты, проверки и правка AREAS — скриптами; ИИ — только проверка и документация.
