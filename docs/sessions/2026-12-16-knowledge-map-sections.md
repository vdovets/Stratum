---
topic: Карта знаний — сверка разделов с документами и строка 0025
branch: fix/knowledge-map-sections-1
worktree: .worktrees/knowledge-map-sections-1
pr: #949
status: в работе
date: 2026-12-16
guards: логик 0, навигатор 4, методист 2
приёмка: 6 вопросов, написаны до первого коммита — inbox/acceptance/2026-12-16-knowledge-map-sections.md
долгов заведено: 1 / в очередь: 1
---
# Сессия 2026-12-16 — карта знаний: сверка разделов и строка 0025
## Цель и контракт
Цель: исправить строку 0025 в карте и сверку разделов в `knowledge-map --check`; закрыть S-2026-12-0113; при остатке долгов — промт. Контракт: правка knowledge-map + тест + карта; без плагинов/схем/порогов/Аватара/plan.json.
## План
1. Проверить карту, скрипт, тесты и заявки — done
2. Строка 0025 и устаревшие разделы карты обновлены — done
3. `checkMap` сверяет разделы с `##` документа, тест 9/9 — done
4. S-2026-12-0113, проверки, стражи, PR — done
5. Проверить долги: остался S-0114, промт подготовлен — done
6. Портал: продуктовых правок нет
## Сделано
- `scripts/knowledge-map.mjs` — `checkMap` сравнивает «Разделы» строки с `##` документа и пишет «устаревшие разделы»; `mergeRows`/`--write` теперь обновляют колонку «Разделы» у существующих строк (темы/ключевые слова не трогает); тест `scripts/knowledge-map.test.mjs` (9/9); docstring обновлён.
- `docs/knowledge-map.md` — колонка разделов обновлена из документов (темы/ключевые слова не тронуты), строка 0025 — «Решение (принято владельцем 2026-12-16)»; карта сходится.
- `docs/spiral/incidents/2026-12.jsonl` — S-2026-12-0113 → fixed (PR #949); S-2026-12-0114 → new (portal-sync не знает knowledge-map). `docs/program/plan.json` не менялся.
## Проверки
- `node --test scripts/knowledge-map.test.mjs` — 9/9; `knowledge-map --check` — сходится; `links-check`, `check-secrets`, `portal-sync`, `maps-sync`, `sessions-index`, `inventory`, `releases` — зелёные.
- `node scripts/beacons.mjs report` — «маячков нет» (0 строк).
## Открыто
- Остался S-2026-12-0114 (portal-sync и карта знаний); промт: inbox/2026-12-16-portal-sync-knowledge-map-handoff.md.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- На старте `docs/knowledge-map.md` был под заявкой d7d7, затем заявка сменилась и карта стала свободна; правку согласовали заметкой. `docs/sessions/`, `docs/recon/` остаются под заявкой d7d7; правили только строку 0025/колонку разделов механически.
- приёмка: 6 вопросов, файл вне git.
## Публикация
нет
## Дифф
- scripts/knowledge-map.mjs, scripts/knowledge-map.test.mjs, docs/knowledge-map.md, docs/spiral/incidents/2026-12.jsonl, docs/sessions/2026-12-16-knowledge-map-sections.md, docs/sessions/active.md, docs/recon/inventory.*.
Простыми словами: карта знаний снова совпадает с документами, строка 0025 исправлена, проверка теперь ловит устаревшие разделы.
