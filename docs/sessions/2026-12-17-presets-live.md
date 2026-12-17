---
topic: Пресеты после рестарта — tool_search, allow и live-замер
branch: fix/presets-live-1217
worktree: .worktrees/presets-live-1217
pr: —
status: active
date: 2026-12-17
guards: логик 6, навигатор 7, методист 4 — P1/P2 закрыты (не-Flash tool_search, hot-list, провайдер, optional tool_search, memory_search live, hot-reload, CI)
приёмка: 0 вопросов — продолжение после рестарта DSH (17.12)
долгов заведено: 0 / в очередь: 1 (P3 ledger:418)
---
# Пресеты после рестарта
## Цель и контракт
Цель: после рестарта DSH включить в allow пресетов мета-инструмент `tool_search`, убрать несуществующий `interrupt_agent` у «Разработчика», обновить `preset-report`/доки и подтвердить live-замер и `memory_search`.
## План
1. [x] Проверить рестарт DSH 20:55 UTC, применить патчи, получить живые сессии пресетов.
2. [x] Найдено: allow без `tool_search` режет deferred-tools; `interrupt_agent` не зарегистрирован (`interrupt: false`) → исключён; `preset-report` учитывает `interrupt` и проверяет `tool_search`.
3. [x] Live: Flash 10/2 942 (minimum/admin/planner), 12/4 316 (developer); `memory_search` через `tool_search` → `docs/offsite-backup.md`; `--probe` «сходится».
4. [ ] PR, выкладка портала 1.45.33, закрытие ledger 371/437/449.
5. [x] Итог сессии: ИИ/математика — ИИ только на решение; замеры, тесты, probe, apply — скриптами.
6. Портал: 1.45.33 (страницы памяти/плагинов), после мержа выложить и проверить тег.
## Проверки
- `node --test scripts/preset-report.test.mjs infra/spiral-home/test/presets.test.mjs infra/spiral-home/test/tool-restrict.test.mjs scripts/dsh-profile-presets.test.mjs` — 24/24.
- `node scripts/preset-report.mjs --check` — сходится (16/19/19/27 = 2 714/2 903/2 903/5 292); `--probe` — «сходится» (Flash 10/10/10/12, `tool_search` да, memory_search live проверен).
- Live `memory_search`: 21:01 UTC `tool_search` → `memory_search` → `docs/offsite-backup.md`.
## Дифф
`infra/spiral-home/presets/{minimum,admin,planner,developer}.patch.yml` (`tool_search`, `developer` без `interrupt_agent`), `infra/spiral-home/presets/catalog.json`, `scripts/preset-report.mjs` (`interrupt`, `judgeVisible`, `--probe` + memory_search live), `scripts/preset-report.test.mjs`, `infra/spiral-home/test/presets.test.mjs`, `infra/spiral-home/test/tool-restrict.test.mjs`, `.github/workflows/plugins-ci.yml`, `infra/spiral-home/presets/{README.md,tool-restrict/README.md}`, `docs/experiments/tool-presets.md`, `docs/portal/{plugins,memory}.md`, `docs/portal/build.py` (1.45.33), `docs/portal/CHANGELOG.md`, `docs/dsh-plugins.md`, `docs/history/2026-12-17-memory-debts.md`, карточка; generated: `releases.json`, `inventory*`, `knowledge-map.md`, `sessions/active.md`.
## Публикация
нет
## Сомнения
`tool_search` в allow требует глобального `@stratum/deferred-tools` в профиле; в этом профиле он установлен и проверен. У моделей не-Flash deferred не применяется; `read_image` в hot-list не входит и на Flash скрыт до `tool_search` (барьер vision отдельно не проверялся: state endpoint 404).
## Открыто
- После мержа выложить портал 1.45.33 и закрыть ledger 371/437/449; P3 ledger:418 остаётся.
Простыми словами: пресеты теперь сохраняют tool_search (иначе отложенные тулы недоступны) и не требуют несуществующего interrupt_agent; живой замер и memory_search прошли.
Без ИИ: apply, замеры, probe, тесты и сверки — скриптами; ИИ — только диагностика и правки.
