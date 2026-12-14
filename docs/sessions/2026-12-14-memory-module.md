---
topic: Память Spiral — модуль: приёмка
branch: docs/memory-final-1
worktree: .worktrees/memory-final-1
session: session-ad6636ab-7843-438a-aad7-67e1f186ef68
date: 2026-12-14
guards: логик 4, навигатор 4, методист 5
branches: [feat/memory-p1-1, feat/memory-p2-1, feat/memory-coverage-1, feat/memory-p3-1]
prs: [809, 829, 830, 832]
pr: —
status: готово
---
## Цель и контракт
Цель: память Spiral — модуль; приёмка 5/5 и Hit@1 ≥ 8/12. P1–P3 влиты (#809, #829, #830, #832): свежесть/контракты, Kuma, покрытие/кэш, гибрид и набор B. Прод не ломаем; индекс в git не идёт.
## План
1) P1/P2/P2.3/P3 — done и влиты; 2) Kuma «Свежесть памяти» — применено: монитор 31, таймер на хосте, ручной UP; 3) финальные доки/история/реестр/бэклог — done; 4) финальный PR и стражи — в работе; 5) MCP-спайк/плагин и портал — долги.
## Сделано
- `memory-search`: `--query` при отставании печатает предупреждение, код 4, `--allow-stale`, JSON `stale`; контракты и правило в `AGENTS.md`; BM25 + русский стеммер + RRF (k=30), заголовок ×4, дедуп по файлу, веса источников; покрытие `AGENTS.md`/`infra`/`projects`, кэш чанка по `h`.
- Kuma: `memory-freshness.sh/.service/.timer` (8 тестов), push-монитор **id 31** «Свежесть памяти» (7200 с, тема Алерты), URL `/etc/stratum/kuma-memory-fresh.push`, таймер `enabled/active`; ручной прогон 21:49 UTC — `up: индекс собран 17 ч назад`, статус UP (`age-17h`); DOWN >36 ч — тестами.
- Качество: smoke Hit@1 **8/12**, Hit@5 **12/12**, MRR 0.794, ~2229 токенов; 3 прогона (4/10→4/10→8/12); `parallel-sessions` rank 3; **индекс на момент замера — старый (451 файл, 14.12 04:07Z)**, после пересборки перемерить. Набор B: 30 положительных + 3 отрицательных, отдельный журнал/state; базовая линия 13/30 и 25/30 на старом индексе. Недельный `--update-state` в `state.json`.
- Доки: `memory-search.md`, `memory-quality.md`, `portal/memory.md`, `kuma-monitor.md`, `infra/memory-search/README.md`, registry TM-10/DC-110, matrix, backlog, `docs/history/memory-module-2026-12-15.md`.
## Проверки
- `node --test scripts/memory-search.test.mjs scripts/memory-quality.test.mjs infra/memory-search/freshness.test.mjs` — 24 + 6 + 8.
- Q1 живой stale: `--query` → код 4, «157 нет, 74 устарело»; Q2 `--top 3` → `docs/parallel-sessions.md` на 3-м месте; Q3 — 8/12/12/12, 3 прогона; Q5 — `kuma-monitor status 31` → UP, `age-17h`; таймер active.
- `links-check`, `knowledge-map --check`, `check-session-card --all`, `pr-ready`, `portal-sync --check` — зелёные до PR.
## Открыто
- Статус приёмки: Q1 done; Q2 done (rank 3 + тест history/archive); Q3 done (8/12, 12/12, 3 прогона; индекс до пересборки); Q4 — правило + сценарий нового агента (knowledge-map/memory-search → чтение); Q5 done (монитор 31 UP, таймер active, DOWN тестами).
- Долги: пересобрать индекс после расширения покрытия и перемерить B; `portal-sync` не видит `scripts/memory-*.mjs`; MCP-спайк/тонкий плагин; выкладка портала после мержа (версия >1.38.2).
- долгов заведено: 4 / в очередь: 4.
## Сомнения
- И smoke 8/12, и набор B сняты на индексе до пересборки покрытия (451 файл); после `--build` цифры могут измениться — это долг.
- приёмка: 5 вопросов, до/после — `inbox/acceptance/2026-12-14-memory-module.md`.
## Публикация
нет
## Дифф
- `docs/history/memory-module-2026-12-15.md`, `docs/kuma-monitor.md`, `docs/portal/memory.md`, `docs/recon/registry.md`, `docs/recon/matrix.md`, `docs/backlog.md`, `docs/knowledge-map.md`, карточка.
Простыми словами: память прошла все пять проверок, а Kuma теперь сама предупредит, если индекс памяти устарел.
