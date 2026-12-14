---
topic: Память Spiral — модуль: P1
branch: feat/memory-p1-1
worktree: .worktrees/memory-p1-1
session: session-ad6636ab-7843-438a-aad7-67e1f186ef68
date: 2026-12-14
guards: pending
status: в работе
---
## Цель и контракт
Цель: память Spiral — модуль; P1 закрывает тихие поломки: правило в AGENTS, свежесть
при запросе, вес history/archive, сверка model/chunkChars + контракты Search/Embed/
IndexSnapshot/Provider. Не трогаем прод, индекс в git не идёт, DSH-плагин — позже.
## План
1) контракты + P1 — в работе; 2) PR/проверки — pending; 3) стражи/уборка — pending.
## Сделано
- `scripts/memory-search.mjs`: `--query` сканирует sha1 (предупреждение, код 4,
  `--allow-stale`, JSON `stale`); `readIndex`/`--check`/`--stats` называют причину
  несовместимости; per-file `model`/`chunkChars`; вес history/archive 0.95.
- `scripts/memory-quality.mjs` ходит с `--allow-stale`; 19 тестов memory-search (+6).
- `docs/memory-contracts.md` (контракт v1), AGENTS-правило, docs/portal/memory,
  docs/memory-search/quality, registry DC-109 + matrix, knowledge-map, backlog.
## Проверки
- `node --test scripts/memory-search.test.mjs scripts/memory-state.test.mjs` — 24/24.
- `links-check` — чисто; `knowledge-map --check` — 270/270; `recon-ids` — 2/2;
  `check-session-card --all` — чисто; `portal-sync --check` — без продуктовых правок.
## Открыто
- PR1, ревью и стражи; P2 (Kuma/Виток/покрытие/кэш чанка) и P3 — следующие PR.
- MCP-спайк DSH и выбор адаптера — после P1.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- 12 вопросов — шумная метрика; расширение набора 30–50 — отдельный PR (P3).
- приёмка: 5 вопросов, написаны до кода — `inbox/acceptance/2026-12-14-memory-module.md`;
  этот PR закрывает вопросы 1 и 4, вопросы 2/3/5 — следующие PR.
## Публикация
нет
## Дифф
- `AGENTS.md`, `scripts/memory-search*`, `scripts/memory-quality.mjs`, `docs/memory-*`,
  `docs/portal/memory.md`, `docs/recon/*`, `docs/knowledge-map.md`, `docs/backlog.md`.
Простыми словами: поиск памяти теперь честно предупреждает, если индекс устарел, и не смешивает старые векторы с новыми.
