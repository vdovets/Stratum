---
topic: portal-sync знает карту знаний (S-2026-12-0114)
branch: fix/portal-sync-knowledge-map-1
worktree: .worktrees/portal-sync-knowledge-map-1
pr: "#953 — влит 0dfa858"
status: влито
date: 2026-12-16
guards: логик 5, навигатор 0, методист 3
приёмка: 6 вопросов, написаны до первого коммита — inbox/acceptance/2026-12-16-portal-sync-knowledge-map.md
долгов заведено: 2 / в очередь: 2
---
# Сессия 2026-12-16 — portal-sync знает карту знаний
## Цель и контракт
Цель: закрыть P3 S-2026-12-0114 — `portal-sync` знает карту знаний и её скрипт. Контракт: минимальная правка `portal-sync.mjs` + тест; без плагинов/схем/порогов/Аватара; чужие заявки без заметки не трогать.
## План
1. Preflight и чтение источников — done
2. Область «карта знаний» в `AREAS` — done
3. Тест покрытия и проверки — done
4. S-0114 → fixed, стражи, PR #953 — done
5. Портал: продуктовых правок нет — done
## Сделано
- `scripts/portal-sync.mjs` — область «карта знаний»: paths `docs/knowledge-map.md`, `scripts/knowledge-map.mjs`; pages `docs/knowledge-map.md` (knowledge.html собирается из карты, своего md у страницы нет), minLines 0 (карта — сама страница: удаление строки не ложно-красное), подсказка без `--write`.
- `scripts/portal-sync.test.mjs` — тест: скрипт без карты — отказ; карта одна — ок; вместе — ок; удаление строки — ок (20/20).
- `inbox/acceptance/2026-12-16-portal-sync-knowledge-map.md` — 6 вопросов до первого коммита; заметка d7d7 (docs/sessions/) отправлена.
- Preflight: main d322ee11, дерево чисто, карта 303/303; решение — ветка `fix/portal-sync-knowledge-map-1` в `.worktrees/portal-sync-knowledge-map-1`.
- Находки стражей: S-2026-12-0115 (process P3 — «Простыми словами» не в каждой реплике) и S-2026-12-0116 (tooling P3 — нет теста покрытия источников страниц портала); замечания Логика исправлены.
## Проверки
- `node --test scripts/portal-sync.test.mjs` — 20/20; `--check --files scripts/knowledge-map.mjs` — exit 1 (ожидаемо); `--files docs/knowledge-map.md` — ок; `portal-sync --check` — ок.
- `knowledge-map --check` — 303/303; `links-check` — чисто; `check-secrets` — чисто.
- `pr-ready` — чист после `sessions-index`; `code-review` (Standards 3 P3, Spec 2 P3 — в ledger/S-0116); `code-review-loop --check` — чисто; зависимые тесты — 15/15.
## Открыто
- PR #953 ждёт проверок и мержа (сервер не трогаем).
## Сомнения
- Нет.
## Дифф
- `scripts/portal-sync.mjs`, `scripts/portal-sync.test.mjs`, `docs/spiral/incidents/2026-12.jsonl`, `docs/sessions/2026-12-16-portal-sync-knowledge-map.md`, `docs/sessions/active.md`, `docs/recon/inventory.json`, `docs/recon/inventory-report.md`, `docs/portal/releases.json` (снимки для CI).
## Публикация
нет
Простыми словами: portal-sync теперь знает карту знаний и требует обновить её при правке скрипта карты.
