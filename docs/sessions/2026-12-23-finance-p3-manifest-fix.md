---
topic: Фикс версии manifest/openapi Spiral Home 0.21.0 для live verify
branch: docs/finance-p3-manifest-fix-72
worktree: .worktrees/finance-p3-manifest-fix-72
pr: #1236
status: handoff
state: waiting
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — manifest.json и openapi.json обновлены до 0.21.0; verify-stratum-live проходит проверку api v1 spiral-home plugin version; после мержа переустановка и рестарт
долгов заведено: 0 / в очереди: 0
---
# Фикс manifest/openapi 0.21.0 — 2026-12-23
## Цель и контракт
Устранить причину отказа live verify после установки Spiral Home 0.21.0: API v1-каталог читает `infra/spiral-home/api/manifest.json`, где осталась версия 0.20.0; синхронизировать с package.json.
## Сделано
- `api/manifest.json` и `api/openapi.json` → версия 0.21.0; остальной код/документация без изменений.
- Тесты API v1/Spiral Home и проверки — перед PR; live-переустановка и рестарт — после мержа (обёртка/guard), затем verify.
## Сомнения
Нет: расхождение версий подтвердилось строкой verify и grep; откат — обычный revert этого PR.
## Проверки
- `node --test infra/spiral-home/test/api-v1.test.mjs infra/spiral-home/test/state.test.mjs`; `pr-ready --scope=own`, `check-secrets.sh`, `links-check.mjs`, `inventory --check`, `sessions-index --check`, `check-session-card --all`.
## Публикация
нет
## Дифф
infra/spiral-home/api/{manifest.json,openapi.json}; docs/sessions/2026-12-23-finance-p3-manifest-fix.md.
## Долги
- нет
проверено: 2026-12-23, `node scripts/check-session-card.mjs --all`.
Простыми словами: версии в описании API отстали от новой версии плагина — исправляем, чтобы live-проверка прошла.
Без ИИ: сверка версий, тесты и проверки — скриптами; ИИ — правка двух строк и карточка.
