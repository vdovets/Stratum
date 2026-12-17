---
topic: Долги памяти и пресетов — recall, FTS5, memory-local, allow пресетов
branch: fix/memory-debts-1217
worktree: .worktrees/memory-debts-1217
pr: —
status: active
date: 2026-12-17
guards: pending
приёмка: 0 вопросов — рутина по долгам темы (17.12)
долгов заведено: 0 / в очередь: 0
---
# Долги памяти и пресетов
## Цель и контракт
Цель: закрыть оставшиеся долги темы памяти/пресетов; готово — recall постоянный, обслуживание FTS5 в ночном регламенте, `memory-local` по стандарту, `tool-restrict` с явным allow, замеры и ledger закрыты.
## План
1. Префлайт: заявки пусты, догон #977 завершён соседом (memory-search 0, карта 310/310, memory-health 4 замера).
2. Код/доки: recall → `.cache/recall` + ночная пересборка; `memory.mjs --maintenance` в `refresh.sh`; `DETAIL.md`/`LICENSE`; `tool-restrict` allow-список (живой замер 17.12: `allow: []` дал 2 инструмента `edit`/`read` — исправлено на явный allow 16/19/19/28).
3. Проверки: тесты memory/recall/service/spiral-home/presets/memory-local, `portal-sync`, `entity-registry`, `inventory`, `links`, `pr-ready`; PR с автомержем.
4. После мержа: `dsh-profile-presets.mjs --apply` на хосте, рестарт DSH в тихое окно (guard fail-closed), живой замер пресетов + `memory_search`/`token-report`, выкладка портала 1.44.4 и журнал.
## Проверки
- `node --test scripts/memory.test.mjs scripts/recall.test.mjs infra/memory-search/service.test.mjs infra/spiral-home/test/*.test.mjs infra/dsh-memory-local/test/*.test.mjs` — см. вывод ниже.
- `presets.test.mjs`: явный allow = 16/19/19/28, `memory_search` в allow.
- `node scripts/preset-report.mjs --check` — цены сходятся.
## Дифф
`scripts/memory.mjs`, `scripts/memory.test.mjs`, `scripts/recall.mjs`, `infra/memory-search/refresh.sh`, `infra/memory-search/service.test.mjs`, `infra/spiral-home/memory.mjs`, `infra/spiral-home/test/memory.test.mjs`, `infra/spiral-home/presets/{minimum,admin,planner,developer}.patch.yml`, `infra/spiral-home/presets/tool-restrict/{index.js,README.md}`, `infra/spiral-home/presets/README.md`, `infra/spiral-home/test/presets.test.mjs`, `infra/dsh-memory-local/{DETAIL.md,LICENSE}`, `docs/{recall,memory-local,memory-quality,dsh-plugins}.md`, `docs/experiments/tool-presets.md`, `docs/portal/{memory,plugins}.md`, `docs/portal/build.py`, `docs/portal/CHANGELOG.md`, `docs/history/2026-12-17-memory-debts.md`, карточка; generated: `docs/portal/releases.json`, `docs/knowledge-map.md`, `docs/recon/inventory*.json`, `docs/sessions/active.md`.
## Публикация
нет
## Сомнения
Живой профиль: пресеты с `allow: []` уже загружены в DSH 17.12 10:25 UTC и дают 2 инструмента; исправленные патчи требуют применения и рестарта (guard отказывает, пока идут чужие сессии). Recall-выжимка на постоянном томе; старый `/tmp` файл не трогаем до проверки.
## Открыто
- После мержа: применить пресеты, рестарт DSH в тихое окно, живой замер 16/19/19/28 + `memory_search`, выложить портал 1.44.4; закрыть долги ledger (371, 418, 434, 435, 437, 444, DETAIL/LICENSE) по факту.
Простыми словами: доделал постоянную выжимку recall, ночное обслуживание FTS5, стандарт memory-local и починил пресеты (пустой allow скрывал их инструменты).
