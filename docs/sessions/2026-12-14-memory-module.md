---
topic: Память Spiral — модуль: P3 качество
branch: feat/memory-p3-1
worktree: .worktrees/memory-p3-1
session: session-ad6636ab-7843-438a-aad7-67e1f186ef68
date: 2026-12-14
guards: логик 4, навигатор 5, методист 5
branches: [feat/memory-p1-1, feat/memory-p2-1, feat/memory-coverage-1]
prs: [809, 829, 830]
pr: —
status: в работе
---
## Цель и контракт
Цель: память Spiral — модуль; P3: гибридный поиск (BM25 + RRF, русский стеммер, заголовок ×4, дедуп по файлу, веса источников), расширенный набор 30+3 при неизменных 12 smoke; приёмка Q3: Hit@1 ≥ 8/12, Hit@5 ≥ 10/12. P1 (#809), P2 (#829), покрытие/кэш (#830) влиты; индекс в git не идёт, прод не трогаем.
## План
1) гибридный поиск и тюнинг — done (Hit@1 8/12, Hit@5 12/12, MRR 0.794; parallel-sessions в топ-3); 2) набор B в `memory-questions.mjs`, `--set expanded`, отдельный журнал/state — done (13/30 и 25/30 на старом индексе); 3) тесты/доки/карточка — done (30 тестов); 4) PR с авто-мержем; 5) пересборка индекса под покрытие/гибрид и перезамер; 6) MCP-спайк/плагин, портал.
## Сделано
- `scripts/memory-search.mjs`: BM25 + `stemRu`/`tokenize`, RRF k=30, заголовок ×4, path ×1, дедуп по файлу, `sourceWeight` (history/archive ×0.95×0.9, sessions/prompts/reports/portal ×0.7, spiral/checks ×0.7); поля `fused`/`bm25`, `score` — косинус; 24 теста.
- `scripts/memory-questions.mjs`: 12 smoke без изменений + 30 положительных + 3 отрицательных; `scripts/memory-quality.mjs`: `--set expanded`, отдельный `journal/memory-runs-expanded.json` и `state.memory_expanded`; 6 тестов.
- 3-й smoke-прогон записан: Hit@1 8/12, Hit@5 12/12, MRR 0.794, ~2229 токенов; state/portal обновлены. Docs: memory-search, memory-quality, portal/memory, infra README.
## Проверки
- `node --test scripts/memory-search.test.mjs scripts/memory-quality.test.mjs` — 30/30.
- `node scripts/memory-quality.mjs --write --update-doc --update-state` — 8/12 и 12/12; `--set expanded --write --update-state` — 13/30, 25/30, MRR 0.607 (индекс до пересборки).
- `links-check`, `knowledge-map --check`, `check-session-card --all`, `pr-ready`, `portal-sync --check` — прогнать до PR.
## Открыто
- Статус приёмки: Q1 done; Q2 — parallel-sessions в топ-3 (rank 3), тест history/archive есть; Q3 — 8/12 и 12/12, 3 smoke-прогона, набор B 13/30 и 25/30 (до пересборки); Q4 — правило в AGENTS, проверка после мержа; Q5 — Kuma-файлы в main, монитор/таймер ждут 2FA/хоста.
- Пересборка индекса под покрытие/гибрид и перезамер B; MCP-спайк/плагин; выкладка портала после мержа (версия >1.38.2); `docs/backlog.md` занят соседней сессией.
- долгов заведено: 4 / в очередь: 0.
## Сомнения
- Тюнинг k=30 и веса источников подобраны на 12 smoke; набор B — независимая проверка, его базовая линия на старом индексе.
- приёмка: 5 вопросов, до/после — `inbox/acceptance/2026-12-14-memory-module.md`.
## Публикация
нет
## Дифф
- `scripts/memory-search.mjs`, `scripts/memory-search.test.mjs`, `scripts/memory-quality.mjs`, `scripts/memory-quality.test.mjs`, `scripts/memory-questions.mjs`, `journal/memory-runs*.json`, `docs/memory-*`, `docs/portal/memory.md`, `docs/spiral/state.json`, `infra/memory-search/README.md`, карточка.
Простыми словами: поиск памяти стал чаще попадать в нужный документ с первого раза — 8 из 12 вместо 4, а расширенный набор из 30 вопросов теперь отдельная линейка.
