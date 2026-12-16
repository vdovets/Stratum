---
topic: лёгкая локальная память — каталог FTS5/BM25
branch: feat/memory-lexical-1216
worktree: .worktrees/memory-lexical-1216
pr: —
status: в работе
date: 2026-12-16
guards: pending
приёмка: 0 вопросов — рутина по handoff 16.12 (решение 2: «да»)
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-16 — лёгкая локальная память (FTS5/BM25)
## Цель и контракт
Цель: `scripts/memory.mjs` — каталог по docs + карточкам + inbox + recall без сервиса/Ollama/сети,
индекс вне git (600), секреты маскируются, сборка инкрементальная. Контракт: `--json` по
Search (`outcome/snapshot/fragments`), приёмка 8 вопросов 12.12 ≥6/8 в топ-3.
## План
1. `scripts/memory.mjs`, замер 8 вопросов, тесты — done
2. `docs/memory-local.md`, карта знаний, шаг CI — done
3. Плагин DSH и инструмент поиска (решения 2–3 handoff) — отдельный PR, в работе
4. Портал: `docs/portal/memory.md` — в работе (занят соседней сессией)
## Сделано
- `scripts/memory.mjs`: FTS5 (`unicode61 remove_diacritics 2`), RU/EN основы, веса источников, карта знаний как «второй голос», инкремент по sha1, recall 400 символов без служебного, маскирование секретов; текст фрагмента — из источника.
- `scripts/memory.test.mjs` — 10 тестов; `docs/memory-local.md`; шаг в `plugins-ci.yml`.
- Замер: 8 вопросов 6/8 в топ-3; индекс 24,1 МБ на /workspace (853 файла, 14 695 фрагментов), сборка 11,3 с / инкремент 0,7 с / запрос 0,1 с.
## Проверки
- `node --test scripts/memory.test.mjs` — 10/10; `--accept` — 6/8 (exit 0); `node:sqlite` + FTS5 в Node 22 — по исходникам v22.x.
## Открыто
- Плагин `@stratum/memory-local` (инструмент `memory_search`), пресеты и портал — следующим PR; `docs/portal/memory.md` занят соседней сессией `session-d7d7a719…`.
## Сомнения
- Индекс 24 МБ вместо оценки «~10 МБ» (корпус вырос: docs+inbox 12,5 МБ, recall 26 МБ); 6/8 — на границе порога, рост docs может вытеснить ожидаемый документ.
## Публикация
нет
## Дифф
- `scripts/memory.mjs`, `scripts/memory.test.mjs`, `docs/memory-local.md`, `docs/knowledge-map.md`, `.github/workflows/plugins-ci.yml`, карточка.
Простыми словами: один локальный запрос ранжирует документы и историю без модели; приёмка 6 из 8, тесты 10/10.
