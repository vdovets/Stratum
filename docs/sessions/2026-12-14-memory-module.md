---
topic: Память Spiral — модуль: покрытие и кэш
branch: feat/memory-coverage-1
worktree: .worktrees/memory-coverage-1
session: session-ad6636ab-7843-438a-aad7-67e1f186ef68
date: 2026-12-14
guards: логик 4, навигатор 5, методист 5
branches: [feat/memory-p1-1, feat/memory-p2-1]
prs: [809, 829]
pr: —
status: в работе
---
## Цель и контракт
Цель: память Spiral — модуль; P2.3 покрытие (`AGENTS.md`, `infra/**/*.md`, `projects/*/docs/**/*.md`), P2.4 кэш на уровне чанка (правка абзаца не пересчитывает весь файл). P1 (#809) и P2 (#829) влиты; прод/индекс в git не трогаем.
## План
1) `collectFiles` + кэш чанка по `h = sha1(text)` — done; 2) тесты покрытия и кэша — done (21 тест); 3) доки/карточка/проверки — в работе; 4) PR с авто-мержем; 5) разовый `--build` после мержа; 6) P3 качество.
## Сделано
- `scripts/memory-search.mjs`: `collectFiles` берёт `docs` + `AGENTS.md` + `infra` (md) + `projects/<проект>/docs`; дедуп; `buildIndexLocked` кэширует векторы чанков по `h` (старый индекс без `h` пересчитывает хэш из текста), счётчики `embedded`/`reusedChunks`; `--build` печатает «переиспользовано N фрагментов».
- `scripts/memory-search.test.mjs`: +2 теста (21): состав покрытия и «правка одного абзаца» (в эмбеддер уходит 1 новый фрагмент, второй вектор сохранён); `collectFiles` экспортирован.
- `docs/memory-search.md`, `docs/memory-quality.md`, `docs/portal/memory.md`, `infra/memory-search/README.md`, карточка.
## Проверки
- `node --test scripts/memory-search.test.mjs` — 21/21.
- `links-check`, `knowledge-map --check`, `check-session-card --all`, `pr-ready`, `portal-sync --check` — прогнать до PR.
- После мержа: `--build` с новым покрытием (инкрементально) и `memory-quality --write --update-doc --update-state`.
## Открыто
- Статус приёмки: Q1 done; Q2 частично (топ-3 — P3); Q3 2 прогона есть, Hit@1 4/12 → P3; Q4 правило в AGENTS, проверка после мержа; Q5 файлы Kuma готовы, монитор/таймер ждут 2FA/хоста.
- P3: гибрид BM25+RRF, набор 30+3, Hit@1 ≥ 8/12; P2.3/P2.4 — этот PR; MCP-спайк; выкладка портала после мержа.
- `docs/backlog.md` занят соседней сессией.
- долгов заведено: 4 / в очередь: 0.
## Сомнения
- Расширение покрытия меняет корпус — прогоны до/после сравнивать с оговоркой; 12 вопросов остаются smoke.
- приёмка: 5 вопросов, до/после — `inbox/acceptance/2026-12-14-memory-module.md`.
## Публикация
нет
## Дифф
- `scripts/memory-search.mjs`, `scripts/memory-search.test.mjs`, `docs/memory-search.md`, `docs/memory-quality.md`, `docs/portal/memory.md`, `infra/memory-search/README.md`, карточка.
Простыми словами: поиск видит больше нужных документов, а правка одного места не заставляет заново считать всю память.
