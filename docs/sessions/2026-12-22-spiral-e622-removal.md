---
topic: Spiral UI E6.22: хук красного окна в spiral-home, снятие 4 обёрток из live-профиля
branch: docs/e622-live-record-21
worktree: .worktrees/e622-live-record
pr: #1145
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.22 закрыт: live 0.10.3, обёрток 0/0/0
долгов заведено: 1 / в очередь: 0
---
# Spiral UI E6.22 — 2026-12-21
## Цель и контракт
Перенести авто-хук красного окна из @stratum/no-ai-window в spiral-home (дедуп) и снять 4 обёртки из live-профиля скриптом с бэкапом/проверкой/откатом; после «да» выложить 0.10.3 и перезапустить DSH.
## План (статусы)
1. Хук в spiral-home — сделано: `noai.mjs`, `agent/pre-step` с `source.kind: 'no-ai-window'`, дедуп, галка `stepNoAiSummary`, `var/no-ai/last.json`; 0.10.3, 90/90 тестов.
2. Скрипт удаления — сделан: `scripts/dsh-remove-spiral-wrappers.mjs` (бэкап, `dsh plugin remove`, чистка bundles, dump-config, авто-откат); тест 2/2.
3. Live — сделано 21.12: PR https://github.com/vdovets/Stratum/pull/1145 (squash 9e3e27b3); бэкап Spiral `.cache/backups/20261221-spiral-home-0103/spiral-home`; `--apply 20261221-e622-wrappers` rc=0, бэкап бэкап профиля (см. docs/history/2026-12-21-spiral-e622-noai-hook.md); `--status` deps=0 bundles=0 links=0.
4. Рестарт — сделан: `dsh-spiral-restart.sh --version 0.10.3 --stamp 20261221-spiral-home-0103` → статус `{"ok":true,"version":"0.10.3","pub":"401","ts":"2026-12-21T15:02:14Z"}`; verify ok (rules 30, skills 14, tasks 35, wrappers 0).
5. Живая проверка — API `/state` version 0.10.3, `/noai/state` window есть, `/dispatcher` stale false alerts []; красное окно пришло один раз (дедуп spiral-home), `var/no-ai/last.json` сохранил request/window.
6. Следующий шаг — E6.13 шаг 2 per-session GenUI (план обновлён: current E6.13, next E6.14).
7. Итог сессии: ИИ/математика — перенос хука + дедуп, скрипт с бэкапом/откатом; без ИИ тесты/выкладка/проверки.
8. Портал: docs/portal/plugins.md обновлён на 0.10.3 live; portal-sync --check.
## Проверки
`verify-spiral-0103.mjs` ok; `node --test infra/spiral-home/test/*.test.mjs` 90/90; `scripts/dsh-remove-spiral-wrappers.test.mjs` 2/2; `plugin-versions --check` ок; `check-session-card`, `sessions-index`, `inventory`, `portal-sync`, `counters-guard` — зелёные; точка сборки: инвентарь и индекс пересобраны.
## Сомнения
Исходники четырёх обёрток и дубль ядра `dsh-no-ai-window/core.mjs` остаются в `infra/` до обкатки 0.10.3 (P3 в бэклоге); живой дедуп подтверждён одним сообщением; откат — обёртки `--rollback 20261221-e622-wrappers` + рестарт, Spiral UI — бэкап + рестарт.
## Публикация
9e3e27b3
## Дифф
`infra/spiral-home/{index.js,checks.mjs,noai.mjs,CHANGELOG.md,package.json,test/*}`, `scripts/dsh-remove-spiral-wrappers.{mjs,test.mjs}`, docs/history/2026-12-21-spiral-e622-noai-hook.md, docs/portal/plugins.md, docs/dsh-plugins.md, docs/program/plan.json, docs/admin-scripts.md.
## Долги
- решён: хвост E6.22 — PR https://github.com/vdovets/Stratum/pull/1145 (merge 9e3e27b3), 0.10.3 в live, обёртки 0/0/0; проверено 2026-12-21 (docs/history/2026-12-21-spiral-e622-noai-hook.md).
- решён: удаление обёрток из live-профиля — `--apply 20261221-e622-wrappers`, бэкап профиля (см. docs/history/2026-12-21-spiral-e622-noai-hook.md); проверено 2026-12-21.
Простыми словами: E6.22 закрыт — Spiral UI 0.10.3 работает в live, четыре старые обёртки сняты с бэкапами, красное окно приходит из нового хука один раз.
Без ИИ: тесты, выкладка, снятие обёрток, рестарт, verify, API-проверки, инвентарь и портал — скриптами; ИИ — только перенос логики и тексты.
