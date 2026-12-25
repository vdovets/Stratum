---
topic: Stratum API v1 — срезы оставшихся плагинов
branch: feat/api-v1-manifests-133
worktree: .worktrees/api-v1-manifests-133
pr: —
status: в работе
state: active
last-touched: 2026-12-25
date: 2026-12-25
guards: pending
приёмка: 0 вопросов — контракт: 7 read-only срезов API v1 без изменения кода плагинов; live-рестарт только после «да»
долгов заведено: 1 / в очередь: 0
---
# Stratum API v1 — срезы оставшихся плагинов — 2026-12-25
## Цель и контракт
Добавить read-only API v1-срезы (manifest + openapi, `proxy:true`) семи плагинам с GET-маршрутами состояния, чтобы `/api/stratum/v1/plugins` и OpenAPI видели все готовые плагины.
Контракт: каталог — 14 плагинов, 22 пути OpenAPI, 12 proxy-манифестов; версии манифестов равны `package.json`; live-рестарт не делаем без «да».
## План
- [x] Добавить `api/{manifest,openapi}.json` семи плагинам.
- [x] Расширить контракт-тесты (манифесты и API v1), обновить docs.
- [x] Проверки: тесты, portal-sync, check-session-card, check-secrets, pr-ready.
Портал: `docs/portal/plugins.md` обновлён; выкладка страницы — после мержа/«да» — pending.
## Сделано
- `infra/{dsh-agent-diet,dsh-ai-proxy,dsh-no-ai-window,dsh-one-gate,dsh-spiral-guards,dsh-token-tweaks,dsh-vision-guard}/api/{manifest.json,openapi.json}` — read-only, `proxy:true`; `spiral-guards` — `GET /facts`, остальные — `GET /state`; версии из package.json.
- `scripts/api-manifest-versions.test.mjs` — ≥14 манифестов, уникальность имени, prefix, версии, маршруты в OpenAPI; `infra/spiral-home/test/api-v1.test.mjs` — новые пути и 12 proxy.
- `docs/portal/plugins.md`, `docs/dsh-plugins.md` — каталог 14/22/12 и статус «в PR, live не перезапускался».
## Проверки
- `node --test scripts/api-manifest-versions.test.mjs infra/spiral-home/test/api-v1.test.mjs` — 5/5.
- Дополнительные проверки — после правок (заполнить фактом).
## Сомнения
- Нужен рестарт DSH для регистрации новых proxy-маршрутов Spiral Home: без «да» live остаётся 7 плагинов / 15 путей; до рестарта `verify-stratum-live` увидит расхождение expected 22 / live 15.
## Публикация
нет
## Дифф
- 14 JSON-файлов `infra/*/api`; `scripts/api-manifest-versions.test.mjs`; `infra/spiral-home/test/api-v1.test.mjs`; `docs/portal/plugins.md`; `docs/dsh-plugins.md`; карточка + handoff.
## Долги
- перенесён: после мержа — выкладка/рестарт DSH и `verify-stratum-live` (нужно «да» владельца) — `docs/sessions/2026-12-25-api-v1-manifests.md`.
Простыми словами: все плагины со своим GET-состоянием теперь видны в едином API-каталоге; живой сервер подхватит их после разрешённого рестарта.
Без ИИ: манифесты, OpenAPI, тесты и проверки — скрипты/JSON; ИИ — только решение о составе и тексты.
