---
topic: session-folders 0.1.1 — срез Stratum API v1 (manifest + proxy state)
branch: feat/session-folders-api-85
worktree: .worktrees/session-folders-api-85
pr: #1253
status: выложено
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 3, навигатор 4, методист 2
приёмка: 0 вопросов — api/manifest.json+openapi.json добавляют session-folders 0.1.1 в /api/stratum/v1/plugins и proxy GET /state; версия плагина не меняется; live после мержа и рестарта
долгов заведено: 0 / в очереди: 1
---
# session-folders 0.1.1 — срез Stratum API v1 — 2026-12-24
## Цель и контракт
Контракт: `infra/dsh-session-folders/api/manifest.json` + `openapi.json` (read-only, `proxy:true`, `GET /state` → `/api/stratum-folders`); после мержа `/api/stratum/v1/plugins` показывает `session-folders:0.1.1`, прокси-маршрут регистрируется рестартом DSH.
## План
- [x] Добавить manifest/openapi для session-folders.
- [x] Обновить docs/portal/plugins.md и docs/dsh-plugins.md.
- [x] pr-ready/portal-sync/check-session-card.
- [x] Портал: docs/portal/plugins.md обновлён в PR.
## Сделано
- `infra/dsh-session-folders/api/manifest.json`: name session-folders, version 0.1.1, prefix `/api/stratum/v1/session-folders`, upstream `/api/stratum-folders`, readOnly/proxy, routes `GET /state`, openapi.json.
- `infra/dsh-session-folders/api/openapi.json`: один путь GET `/state`; плагин 0.1.1 без изменения кода и без нового install.
- Документация портала и dsh-plugins обновлена; live 24.12: рестарт `20261224-session-folders-api`, guard ok 10:11:35Z, verify ok 10:12:21Z (apiPlugins 7, apiPaths 15=15, apiProxies 5), `/api/stratum/v1/plugins` → `session-folders:0.1.1` и `dispatcher:0.2.5`, `GET /api/stratum/v1/session-folders/state` → 200 ok; долг закрыт.
## Сомнения
- Прокси-маршрут регистрируется только при старте spiral-home, поэтому после мержа нужен рестарт DSH с guard/verify.
## Проверки
- `node scripts/check-session-card.mjs`, `node scripts/pr-ready.mjs --scope=own`, `node scripts/portal-sync.mjs --check`, `node scripts/check-secrets.sh`; после рестарта — `node scripts/verify-stratum-live.mjs` и live-пробы `/api/stratum/v1/plugins`, `/api/stratum/v1/session-folders/state`.
## Публикация
1f83e448
## Дифф
infra/dsh-session-folders/api/{manifest.json,openapi.json}; docs/{portal/plugins.md,dsh-plugins.md,sessions/2026-12-24-session-folders-api.md}; docs/recon/inventory*; docs/sessions/active.md.
## Долги
- нет
приёмка: 0 вопросов, до кода
проверено: 2026-12-24, pr-ready и portal-sync (live — после мержа/рестарта)
Простыми словами: session-folders теперь виден в едином каталоге API v1 и его состояние можно читать через общий прокси.
