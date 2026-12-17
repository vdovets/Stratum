---
topic: Долги памяти и пресетов — recall, FTS5, memory-local, allow пресетов
branch: fix/memory-debts-1217
worktree: .worktrees/memory-debts-1217
pr: —
status: active
date: 2026-12-17
guards: Логик 5 / Навигатор 8 / Методист 6 — P1 закрыты (1.44.7, tool-restrict agent-scope, счётчики)
приёмка: 0 вопросов — рутина по долгам темы (17.12)
долгов заведено: 2 (ledger:371/437 остаются до apply+рестарта)
---
# Долги памяти и пресетов
## Цель и контракт
Цель: закрыть долги темы памяти/пресетов; готово — recall постоянный, обслуживание FTS5 в ночном регламенте, `memory-local` по стандарту, `tool-restrict` исправлен, замеры и ledger закрыты.
## План
1. [x] Префлайт и догон #977: memory-search 0 расхождений, карта 310/310, memory-health 4 замера; ledger:444 закрыт.
2. [x] Код/доки: recall → `.cache/recall` + ночная пересборка; `--maintenance` в `refresh.sh`; `DETAIL.md`/`LICENSE`; `tool-restrict` слушает `agent/created` и ставит явный allow в `agent.ctx` (16/19/19/28).
3. [ ] Проверки/PR: тесты 66/66, снимки, ревью, PR с автомержем (в процессе).
4. [ ] После мержа: `dsh-profile-presets --apply` на хосте, рестарт DSH в тихое окно (guard fail-closed), `preset-report --probe` → 16/19/19/28, выкладка портала 1.44.7.
5. [x] Итог сессии: ИИ/математика — ИИ только на решение/формулировки; расчёты, сборки, тесты, сверки и замеры — скриптами (`node --test` 66/66, `preset-report --probe`).
6. Портал: `memory.md`, `plugins.md`, версия 1.44.7, `CHANGELOG`, `releases.json`; после мержа выложить и проверить тег `portal-v1.44.7`.
## Сделано
- 17.12: recall постоянный (сборка 29 118 017 байт, 600), `--maintenance` (integrity/optimize/vacuum; на копии индекса ok), nightly `refresh.sh` с `TMPDIR=/tmp`; `DETAIL.md`/`LICENSE`; диагностический замер пресетов (2 инструмента edit/read) и исправление restrict в agent-scope; обновлены доки/реестр/история.
## Проверки
- `node --test scripts/memory.test.mjs scripts/recall.test.mjs infra/memory-search/service.test.mjs infra/spiral-home/test/*.test.mjs infra/dsh-memory-local/test/*.test.mjs` → **66/66** (memory 12, recall 7, service 2, spiral-home 39, memory-local 6).
- `preset-report --check` цены сходятся; `preset-report --probe` до рестарта показывает расхождение 2/16, 2/19, 2/19, 2/28 (ожидаемо).
- `portal-sync --check`, `entity-registry-check`, `inventory --check`, `links-check`, `maps-sync --check`, `pr-ready` — зелёные после пересборки снимков.
## Дифф
`scripts/{memory,recall}{,.test}.mjs`, `scripts/preset-report.mjs`, `infra/memory-search/{refresh.sh,service.test.mjs}`, `infra/spiral-home/{memory.mjs,README.md,presets/*,test/*}`, `infra/dsh-memory-local/{DETAIL.md,LICENSE}`, `docs/{recall,memory-local,memory-quality,dsh-plugins,agents-details}.md`, `docs/experiments/tool-presets.md`, `docs/portal/{memory,plugins}.md`, `docs/portal/build.py` (1.44.7), `docs/portal/CHANGELOG.md`, `docs/recon/{registry,matrix}.md`, `docs/history/2026-12-17-memory-debts.md`, карточка; generated: `releases.json`, `knowledge-map.md`, `inventory*`, `sessions/active.md`.
## Публикация
нет
## Сомнения
Живой профиль: пресеты с `allow: []` уже загружены в DSH 17.12 10:25 UTC и дают 2 инструмента; исправленные патчи требуют применения и рестарта (guard отказывает, пока идут чужие сессии). Recall-выжимка на постоянном томе; старый `/tmp` файл не трогаем до проверки.
## Открыто
- После мержа: применить пресеты, рестарт DSH в тихое окно, `preset-report --probe` → 16/19/19/28 и `memory_search`, выложить портал 1.44.7; закрыть ledger:371, 434, 435, 437, P3 DETAIL/LICENSE по факту.
Простыми словами: доделал постоянную выжимку recall, ночное обслуживание FTS5, стандарт memory-local и починил пресеты (теперь ограничение инструментов вешается на сессию, а не на пресет).
Без ИИ: всё сделано скриптами/тестами (`node --test`, `preset-report --probe`, `portal-sync`, git/PR-скрипты); ИИ — только выбор исправления и формулировки.
