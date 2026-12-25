---
topic: Stratum API v1 — только живые плагины (9/17/7)
branch: fix/api-v1-live-only-134
worktree: .worktrees/api-v1-live-only-134
pr: #1305
status: в работе
state: active
last-touched: 2026-12-25
date: 2026-12-25
guards: логик 5, навигатор 6, методист 3
приёмка: 0 вопросов — контракт: в каталоге только активные live-плагины (9/17/7); 5 неактивных срезов сняты
долгов заведено: 2 / в очередь: 0
---
# Stratum API v1 — только живые плагины (9/17/7) — 2026-12-25
## Цель и контракт
Исправить live-каталог API v1 после рестарта: PR #1304 добавил 7 срезов, но 5 плагинов не активны в live-профиле и отдают 404.
Контракт: срезы 5 неактивных сняты; каталог — 9 плагинов, 17 путей, 7 proxy; тесты ровно 9; `verify-stratum-live` зелёный после мержа без рестарта.
## План
- [x] Разобрать verify 404: `agent-diet`, `ai-proxy`, `no-ai-window`, `one-gate`, `spiral-guards` не в live-профиле.
- [x] Снять их срезы, обновить тесты/доки на 9/17/7; оставить `token-tweaks`, `vision-guard`.
- [x] Проверки: тесты, portal-sync, inventory, card, secrets, pr-ready, CI.
Портал: `docs/portal/plugins.md` обновлён на 9/17/7; перевыкладка страницы — после мержа фикса.
## Сделано
- [PR #1304](https://github.com/vdovets/Stratum/pull/1304) (merge 17cdc130): 7 срезов, рестарт `20261225-api-v1-manifests-133` (20:20:52Z), `verify-stratum-live` упал на `agent-diet` 404 — 5 плагинов не активны в live (обёртки сняты 21.12; `ai-proxy` не установлен).
- Фикс: удалены `api/{manifest,openapi}.json` у `agent-diet`, `ai-proxy`, `no-ai-window`, `one-gate`, `spiral-guards`; оставлены `token-tweaks` и `vision-guard` (live `GET /state` 200).
- `scripts/api-manifest-versions.test.mjs` — ровно 9 манифестов; `infra/spiral-home/test/api-v1.test.mjs` — 9 плагинов / 17 путей / 7 proxy; `verify-stratum-live.mjs` — proxy-пути из `manifest.routes`.
- Docs: `docs/portal/plugins.md`, `docs/dsh-plugins.md`, `docs/history/2026-12-25-api-v1-manifests.md`.
## Проверки
- `node --test scripts/api-manifest-versions.test.mjs infra/spiral-home/test/api-v1.test.mjs scripts/verify-stratum-live.test.mjs` — 9/9; Spiral Home 132/132.
- `portal-sync --check`, `inventory --check`, `check-session-card --all`, `check-secrets`, `pr-ready --scope=own`, `code-review-loop --check`, `docs-structure`, `maps-sync`, `admin-scripts-catalog`, `links-check` — чисто.
## Сомнения
- Агрегатор читает все `infra/*/api/manifest.json` без учёта активных в профиле плагинов — причина инцидента; долг в ledger: фильтровать каталог по активным. После мержа фикса live-каталог 9/17/7 без рестарта, лишние 5 proxy-маршрутов в памяти до следующего рестарта отдают 404 и не анонсируются.
## Публикация
нет
## Дифф
- удалены 10 JSON-файлов `infra/*/api` (5 плагинов); тесты; docs; карточка; снимок инвентаря.
## Долги
- перенесён: verify после мержа и фильтрация агрегатора по активным — `docs/sessions/2026-12-25-api-v1-manifests.md`.
Простыми словами: в каталоге оставили только плагины, которые реально работают на сервере; убрали пять нерабочих срезов, и проверка теперь должна быть зелёной.
Без ИИ: срезы, тесты, счётчики 9/17/7 и verify — скриптами; ИИ — разбор причины и тексты.
