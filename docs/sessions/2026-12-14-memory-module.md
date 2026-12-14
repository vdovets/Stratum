---
topic: Память Spiral — модуль: P1
branch: feat/memory-p1-1
worktree: .worktrees/memory-p1-1
session: session-ad6636ab-7843-438a-aad7-67e1f186ef68
date: 2026-12-14
guards: логик 4, навигатор 5, методист 5
prs: [809]
pr: "#809 — открыт"
status: ждёт ревью
---
## Цель и контракт
Цель: память Spiral — модуль; P1 закрывает тихие поломки: правило в AGENTS, свежесть при запросе, вес history/archive, сверка model/chunkChars + контракты Search/Embed/IndexSnapshot/Provider. Не трогаем прод, индекс в git не идёт, DSH-плагин — позже.
## План
1) контракты + P1 — done; 2) портал: memory обновлена, portal-sync зелёный — done; 3) ревью/стражи/PR — в работе; выкладка портала — после «да»; 4) уборка — pending.
## Сделано
- `scripts/memory-search.mjs`: `--query` сканирует sha1 (предупреждение, код 4, `--allow-stale`, JSON `stale`); `readIndex`/`--check`/`--stats` называют причину несовместимости; per-file `model`/`chunkChars`; вес history/archive 0.95.
- `scripts/memory-quality.mjs` ходит с `--allow-stale`; 19 тестов memory-search (+6); `docs/memory-contracts.md` (контракт v1), AGENTS-правило, docs/memory-search/quality, docs/portal/memory, registry DC-109 + matrix, knowledge-map, backlog, карточка.
## Проверки
- `node --test scripts/memory-search.test.mjs scripts/memory-state.test.mjs` — 24/24.
- `--query` на текущем отставшем индексе — предупреждение, код 4; `--json` `stale` (67 нет / 70 устарело на момент прогона); `--allow-stale` — код 0.
- `links-check` — чисто; `knowledge-map --check` — 270/270; `recon-ids` — 2/2; `check-session-card --all` — чисто; `portal-sync --check` — без продуктовых правок.
## Открыто
- Статус приёмки: Q1 — done; Q2 — частично (вес history/archive + тест; топ-3 — P3); Q3 — не начато (новая база/расширенный набор); Q4 — правило в AGENTS есть, проверка новой сессии — после мержа; Q5 — Kuma «Свежесть памяти» в PR3.
- P2 (Kuma/Виток/покрытие/кэш чанка) и P3 — следующие PR; MCP-спайк — после P1; выкладка memory.html — после мержа, бампа версии и «да»; docs/backlog.md и docs/sessions/ пересекаются с соседней заявкой («маячки: CLI и portal-sync»), правки small-диффом.
- долгов заведено: 4 / в очередь: 0 (docs/backlog.md, P2/P3 памяти).
## Сомнения
- 12 вопросов — шумная метрика; расширение набора 30–50 — отдельный PR (P3).
- приёмка: 5 вопросов, до/после — `inbox/acceptance/2026-12-14-memory-module.md`.
## Публикация
da5c6e8
## Дифф
- `AGENTS.md`, `scripts/memory-search*`, `scripts/memory-quality.mjs`, `docs/memory-*`, `docs/portal/memory.md`, `docs/recon/*`, `docs/knowledge-map.md`, `docs/backlog.md`.
Простыми словами: поиск памяти теперь честно предупреждает, если индекс устарел, и не смешивает старые векторы с новыми.
