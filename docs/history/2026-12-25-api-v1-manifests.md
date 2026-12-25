# Stratum API v1 — срезы плагинов и исправление live-каталога (25.12.2026)

## Что
- [PR #1304](https://github.com/vdovets/Stratum/pull/1304) (merge `17cdc130`): read-only API v1-срезы (`api/manifest.json` + `api/openapi.json`, `proxy:true`) — каталог 14 плагинов, 22 пути OpenAPI, 12 proxy-манифестов; `verify-stratum-live.mjs` берёт proxy-пути из `manifest.routes` (тест `proxyApiPaths`).
- Портал 1.48.3 выложен с `--allow-same-version` на `17cdc130`; internal-проверка страниц — 200.
- Рестарт DSH: `20261225-api-v1-manifests-133` (guard ok 20:20:36Z, StartedAt 20:20:52Z), каталог поднялся до 14/22/12.
- Инцидент: `verify-stratum-live` упал на `agent-diet` 404 — 5 из 7 плагинов (`agent-diet`, `ai-proxy`, `no-ai-window`, `one-gate`, `spiral-guards`) не активны в live-профиле (обёртки сняты 21.12, их функции — в Spiral UI; `ai-proxy` не установлен), их upstream-маршруты в live отсутствуют.
- Фикс ([PR #1305](https://github.com/vdovets/Stratum/pull/1305), ветка `fix/api-v1-live-only-134`): срезы этих 5 плагинов сняты; остались `token-tweaks` и `vision-guard` — их live `GET /state` отвечает 200. После мержа каталог — 9 плагинов, 17 путей OpenAPI, 7 proxy-манифестов; контракт-тест требует ровно 9 манифестов.

## Где видно и как проверить
- После мержа фикса: `GET /api/stratum/v1/plugins` → `count: 9` (`dispatcher`, `genui-session`, `registry`, `session-folders`, `session-handoff`, `spiral-home`, `tags`, `token-tweaks`, `vision-guard`); `GET /api/stratum/v1/openapi.json` → 17 путей.
- После мержа: `node scripts/verify-stratum-live.mjs` → `verify ok` (`apiPlugins 9, apiPaths 17=expectedPaths 17, apiProxies 7`); на момент записи не проверялось — ждёт мержа.
- `node --test scripts/api-manifest-versions.test.mjs infra/spiral-home/test/api-v1.test.mjs scripts/verify-stratum-live.test.mjs` → 9/9; `node --test infra/spiral-home/test/*.test.mjs` → 132/132.

## Откат
- Вернуть срезы 5 плагинов из `17cdc130` (`git revert` фикса) — тогда `verify-stratum-live` снова упадёт на их 404; полный откат к 7 плагинам — revert `17cdc130` и рестарт DSH с guard.
- Код плагинов не менялся; профиль DSH не переустанавливался.

Простыми словами: каталог единого API будет показывать только те плагины, которые реально запущены на сервере; лишние пять срезов убрали, проверка должна стать зелёной после мержа.
Без ИИ: срезы, тесты, verify и счётчики — скриптами; ИИ — разбор причины 404 и тексты.
