---
topic: Stratum API v1 — только живые плагины (9/17/7)
branch: docs/api-v1-close-134
branches: [feat/api-v1-manifests-133, fix/api-v1-live-only-134]
worktree: .worktrees/api-v1-close-134
pr: #1305
status: выложено
state: archived
last-touched: 2026-12-25
date: 2026-12-25
guards: логик 5, навигатор 6, методист 3
приёмка: 0 вопросов — контракт: в каталоге только активные live-плагины (9/17/7); 5 неактивных срезов сняты
долгов заведено: 2 / в очередь: 0
---
# Stratum API v1 — только живые плагины (9/17/7) — 2026-12-25
## Цель и контракт
Исправить live-каталог API v1 после рестарта: PR #1304 добавил 7 срезов, но 5 плагинов не активны в live-профиле и отдают 404.
Контракт: каталог — 9 плагинов, 17 путей, 7 proxy; 5 неактивных срезов сняты; `verify-stratum-live` зелёный; выполнено.
## План
- [x] Разобрать verify 404: `agent-diet`, `ai-proxy`, `no-ai-window`, `one-gate`, `spiral-guards` не в live-профиле.
- [x] Снять их срезы, обновить тесты/доки на 9/17/7; оставить `token-tweaks`, `vision-guard`.
- [x] Проверки: тесты, portal-sync, inventory, card, secrets, pr-ready, CI.
Портал: `docs/portal/plugins.md` обновлён на 9/17/7; страница перевыложена 25.12 (1.48.3, 2909b785).
## Сделано
- [PR #1304](https://github.com/vdovets/Stratum/pull/1304) (merge 17cdc130): 7 срезов, рестарт `20261225-api-v1-manifests-133` (20:20:52Z), `verify-stratum-live` упал на `agent-diet` 404 — 5 плагинов не активны в live.
- Фикс [PR #1305](https://github.com/vdovets/Stratum/pull/1305) (merge 2909b785): срезы 5 неактивных сняты; остались `token-tweaks` и `vision-guard`; `verify-stratum-live` → `verify ok` (`apiPlugins 9, apiPaths 17=expectedPaths 17, apiProxies 7`), портал 1.48.3 перевыложен, plugins.html содержит «9 плагинов».
- `scripts/api-manifest-versions.test.mjs` — ровно 9 манифестов; `infra/spiral-home/test/api-v1.test.mjs` — 9 плагинов / 17 путей / 7 proxy; `verify-stratum-live.mjs` — proxy-пути из `manifest.routes`.
## Проверки
- `node --test scripts/api-manifest-versions.test.mjs infra/spiral-home/test/api-v1.test.mjs scripts/verify-stratum-live.test.mjs` — 9/9; Spiral Home 132/132; CI 10/10; `portal-sync`, `inventory --check`, `check-session-card --all`, `check-secrets`, `pr-ready`, `code-review-loop`, `docs-structure`, `maps-sync`, `admin-scripts-catalog`, `links-check` — чисто; живая проба: `/api/stratum/v1/plugins` 9, `/openapi.json` 17, `token-tweaks/state` и `vision-guard/state` 200.
## Сомнения
- Агрегатор читает все `infra/*/api/manifest.json` без учёта активных в профиле плагинов — причина инцидента; долг в ledger: фильтровать каталог по активным. Лишние 5 proxy-маршрутов в памяти до следующего рестарта отдают 404 и не анонсируются.
## Публикация
2909b785
## Дифф
- удалены 10 JSON-файлов `infra/*/api`; тесты; docs; карточка; снимок инвентаря.
## Долги
- решён: verify после мержа и портал — `docs/history/2026-12-25-api-v1-manifests.md`.
- перенесён: фильтрация агрегатора по активным — `docs/sessions/2026-12-25-api-v1-manifests.md`.
Простыми словами: каталог единого API показывает только плагины, реально запущенные на сервере; пять лишних срезов убрали, живая проверка зелёная.
Без ИИ: срезы, тесты, verify, портал и счётчики — скриптами; ИИ — разбор причины 404 и тексты.
