---
topic: Spiral UI E6.22 хвост: хук красного окна в spiral-home + скрипт снятия обёрток
branch: feat/spiral-e622-tail
worktree: .worktrees/spiral-e622-tail
pr: #1145
status: в работе
state: active
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — хвост E6.22: хук + скрипт удаления обёрток, live после «да»
долгов заведено: 1 / в очередь: 0
---
# Spiral UI E6.22 хвост — 2026-12-21
## Цель и контракт
Перенести авто-хук красного окна из @stratum/no-ai-window в spiral-home (дедуп при обоих хуках) и подготовить снятие 4 обёрток из live-профиля скриптом с бэкапом/проверкой/откатом; live-профиль не трогать до отдельного «да».
## План (статусы)
1. Хук в spiral-home — сделано: `noai.mjs` (копия ядра), `agent/pre-step` с `source.kind: 'no-ai-window'`, дедуп, галка `stepNoAiSummary`, `var/no-ai/last.json`; 0.10.3.
2. Скрипт удаления — сделано: `scripts/dsh-remove-spiral-wrappers.mjs` (`--status`/`--plan`/`--apply`/`--rollback`), бэкап package.json/pnpm-lock/симлинков, чистка deps+bundles, проверка dump-config, авто-откат; тест 2/2.
3. Live-профиль — не тронут: `--status` deps=4, bundles=4, links=4; `--apply` после «да» владельца; выкладка 0.10.3 и рестарт — после «да».
4. Справка/выкладка — docs/history/2026-12-21-spiral-e622-noai-hook.md, docs/dsh-plugins.md, docs/admin-scripts.md, plan.json обновлены.
5. Следующий шаг — E6.13 шаг 2 per-session GenUI после E6.22.
6. Итог сессии: ИИ/математика — 90 тестов spiral-home, 2 теста скрипта, дедуп/состояние; без ИИ.
7. Портал: docs/portal/plugins.md обновить после live-выкладки; portal-sync --check.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` — 90/90; `node --test scripts/dsh-remove-spiral-wrappers.test.mjs` — 2/2; `node --test infra/dsh-no-ai-window/test/*.test.mjs` — 6/6; `infra/dsh-one-gate`+`agent-diet` — 7/7; `plugin-versions --check`; точка сборки: инвентаризация (`inventory --write` → `--check`), sessions-index, scripts-catalog, admin-scripts-catalog — перед PR.
## Сомнения
Временное сосуществование хуков до рестарта: дедуп по `source.kind` держит одну вставку; `pnpm remove` в live-профиле не проверен до «да» (авто-откат при сбое); 0.10.3 live только после выкладки и рестарта.
## Публикация
нет
## Дифф
`infra/spiral-home/{index.js,checks.mjs,noai.mjs,CHANGELOG.md,package.json,test/*}`, `scripts/dsh-remove-spiral-wrappers.{mjs,test.mjs}`, docs.
## Долги
- решён: хвост E6.22 — код хука и скрипт удаления готовы в PR; проверено 2026-12-21; live после «да» (docs/history/2026-12-21-spiral-e622-noai-hook.md).
- перенесён: удаление обёрток из live-профиля — после «да» владельца, `scripts/dsh-remove-spiral-wrappers.mjs --apply <stamp>`; см. docs/sessions/2026-12-22-spiral-e622-removal.md.
Простыми словами: красное окно теперь умеет жить в Spiral UI само, а для снятия четырёх старых обёрток готов скрипт с бэкапом и откатом; live-профиль не тронут — ждём «да».
Без ИИ: тесты, скрипт удаления, сверка профиля, документация и инвентарь — скриптами; ИИ — только перенос логики и тексты.
