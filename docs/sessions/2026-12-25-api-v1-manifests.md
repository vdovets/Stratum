---
topic: Stratum API v1 — срезы ещё семи плагинов с GET-состоянием
branch: feat/api-v1-manifests-133
worktree: .worktrees/api-v1-manifests-133
pr: #1304
status: в работе
state: active
last-touched: 2026-12-25
date: 2026-12-25
guards: логик 3, навигатор 4, методист 2
приёмка: 0 вопросов — контракт: 7 read-only срезов API v1 без изменения кода плагинов; live-рестарт только после «да»
долгов заведено: 1 / в очередь: 0
---
# Stratum API v1 — срезы ещё семи плагинов с GET-состоянием — 2026-12-25
## Цель и контракт
Добавить read-only API v1-срезы (manifest + openapi, `proxy:true`) семи плагинам с GET-маршрутами состояния, чтобы `/api/stratum/v1/plugins` и OpenAPI видели их вместе с прежними семью.
Контракт: каталог — 14 плагинов, 22 пути OpenAPI, 12 proxy-манифестов; версии манифестов равны `package.json`; live-рестарт не делаем без «да».
## План
- [x] Добавить `api/{manifest,openapi}.json` семи плагинам.
- [x] Расширить контракт-тесты (манифесты и API v1), обновить docs.
- [x] Проверки: тесты, portal-sync, check-session-card, check-secrets, pr-ready.
Портал: `docs/portal/plugins.md` обновлён; выкладка страницы — после мержа/«да».
## Сделано
- `infra/{dsh-agent-diet,dsh-ai-proxy,dsh-no-ai-window,dsh-one-gate,dsh-spiral-guards,dsh-token-tweaks,dsh-vision-guard}/api/{manifest.json,openapi.json}` — read-only, `proxy:true`; `spiral-guards` — `GET /facts`, остальные — `GET /state`; версии из package.json.
- `scripts/api-manifest-versions.test.mjs` — ровно 14 манифестов, уникальность имени/prefix, версии, маршруты в OpenAPI; `infra/spiral-home/test/api-v1.test.mjs` — новые пути, 22 пути OpenAPI и 12 proxy; `scripts/verify-stratum-live.mjs` — proxy-пути из `manifest.routes` (включая `GET /facts`), тест `proxyApiPaths`.
- `docs/portal/plugins.md`, `docs/dsh-plugins.md` — каталог 14/22/12 и статус «в PR, live не перезапускался»; ревью `code-review` (Standards+Spec): P1 по proxy-путям исправлен, ui-review не требуется (интерфейс не менялся).
## Проверки
- `node --test scripts/api-manifest-versions.test.mjs infra/spiral-home/test/api-v1.test.mjs` — 5/5.
- Тесты: 9/9 (`api-manifest-versions`, `api-v1`, `verify-stratum-live.test`); Spiral Home 132/132; семь затронутых плагинов 38/38; `check-secrets`, `knowledge-map --check`, `check-session-card --all`, `docs-structure`, `maps-sync`, `admin-scripts-catalog`, `portal-sync --check`, `inventory --check`, `pr-ready --scope=own` — чисто.
## Сомнения
- Нужен рестарт DSH для регистрации новых proxy-маршрутов Spiral Home: без «да» live остаётся 7 плагинов / 15 путей; до рестарта `verify-stratum-live` увидит расхождение expected 22 / live 15.
## Публикация
нет
## Дифф
- 14 JSON-файлов `infra/*/api`; `scripts/api-manifest-versions.test.mjs`; `infra/spiral-home/test/api-v1.test.mjs`; `scripts/verify-stratum-live.mjs` + `.test.mjs`; `docs/portal/plugins.md`; `docs/dsh-plugins.md`; `docs/recon/inventory*`; карточка + handoff.
## Долги
- перенесён: после мержа — выкладка/рестарт DSH и `verify-stratum-live` (нужно «да» владельца) — `docs/sessions/2026-12-25-api-v1-manifests.md`.
Простыми словами: ещё семь плагинов со своим GET-состоянием теперь видны в едином API-каталоге; живой сервер подхватит их после разрешённого рестарта.
Без ИИ: манифесты, OpenAPI, тесты и проверки — скрипты/JSON; ИИ — только решение о составе и тексты.
