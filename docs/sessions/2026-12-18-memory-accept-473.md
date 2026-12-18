---
topic: Долг 473 — машинная приёмка лёгкой памяти и проверка force
branch: fix/memory-accept-gate-1218
branches: [feat/memory-p3-1218]
worktree: .worktrees/memory-accept-gate-1218
pr: 1060
status: ждёт ревью
date: 2026-12-18
session: session-e505176b-7b9b-4647-be74-193bd2676a9c
guards: логик 5, навигатор 7, методист 4
приёмка: 8 вопросов 12.12, до 6/8, после 8/8 — scripts/memory.mjs ACCEPTANCE + docs/memory-local.md § Приёмка
долгов заведено: 1 / в очередь: 0
---
# Сессия 2026-12-18 — долг 473
## Цель и контракт
Цель: закрыть долг 473 — машинный шаг `memory.mjs --accept` для правок карты/локальной памяти и проверка `knowledge-map --write --force` на общем стоп-листе. Контракт: гейт блокирует при <6/8, тесты зелёные; PR #1047 уже влит (`261cb724`).
## План
1. PR #1047, приёмка 8/8 и гейт «Простыми словами» — done
2. Машинный шаг `memory-accept-check.mjs` + `pr-ready` + тесты — done
3. Force-проверка: 5/8 — гейт ловит, не проходит — done
4. Доки/реестр/карточка/история; PR с авто-мержем — в работе
5. Итог сессии: ИИ/математика — в работе
6. Портал: страница памяти в origin/main, live-выкладка после PR — в работе
## Сделано
- `scripts/memory-accept-check.mjs` + тест: изолированный временный индекс, `--files`, порог 6/8; шаг `pr-ready` с фильтром по карте/памяти/генератору карты.
- `docs/memory-local.md`: гейт и честный замер force (6/8 без recall, 5/8 с recall); история и CI: тест гейта; EN-05 в recon.
- `docs/scripts/registry.json`, `docs/recon/inventory*`, `docs/sessions/active.md` пересобраны; старый PR #1047 — влит `261cb724`, его карточка закрыта.
## Проверки
- `node --test scripts/memory-accept-check.test.mjs scripts/pr-ready.test.mjs` — 8/8; четыре набора — 22/22.
- `memory.mjs --accept` на свежем индексе — 8/8; `--write --force` — 6/8 без recall, 5/8 с recall.
- `scripts-catalog --check`, `check-docs-structure`, `links-check`, `check-secrets` — см. финальный прогон.
## Открыто
- PR/ревью/авто-мерж — в работе; долг 473 закрывается этим PR, новый P3 — генератор force-карты (ledger).
## Дифф
`scripts/memory-accept-check.mjs`, тест, `scripts/pr-ready.mjs`, тест, `docs/memory-local.md`, `docs/history/2026-12-18-memory-p3.md`, `docs/scripts/registry.json`, workflow, `docs/recon/inventory*`, `docs/sessions/active.md`, карточки.
## Сомнения
- `knowledge-map --write --force` без recall даёт 6/8 (проходит порог), с recall — 5/8; гейт ловит только recall-вариант; генератор — P3.
## Публикация
нет
Простыми словами: долг 473 закрывается машинным шагом приёмки; force-пересборка карты даёт 6/8 без recall и 5/8 с ним, поэтому генератор заведён отдельным P3.
