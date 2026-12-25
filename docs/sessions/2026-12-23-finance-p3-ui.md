---
topic: P3 finance — честный «—», кнопка снимка, параллельные балансы
branch: fix/finance-p3-ui-71
worktree: .worktrees/finance-p3-ui-71
pr: #1235
status: выложено
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — Spiral Home 0.21.0: непрайсованный класс «—» вместо 0%; кнопка «Пересобрать снимок» (POST finance/refresh, атомарная запись snapshot.json); балансы DeepSeek/OpenRouter параллельно; topups читают сессии один раз; тесты 140/140; live-выкладка после мержа
долгов заведено: 0 / в очереди: 0
---
# P3 finance — доведение UI и тестов — 2026-12-23
## Цель и контракт
Закрыть `finance-p3` из плана: непрайсованный класс, кнопка пересборки снимка, тесты byClass/stale/retry, параллельные балансы, одно чтение topups.
## Сделано
- `infra/spiral-home/client.js`: `financeClassShare` → null для `costUsd == null`, кольца/таблица показывают «—»; кнопка «Пересобрать снимок» (`data-spiral-finance-refresh`), `refreshFinance` → POST `/finance/refresh`, затем reload; подсказка устаревания ведёт к кнопке.
- `infra/spiral-home/index.js`: `writeFinanceSnapshot` (tmp+rename, сброс `financeCache`), маршрут `POST /api/stratum-spiral-home/finance/refresh`; балансы DeepSeek/OpenRouter через `Promise.all` с сохранением порядка ошибок; VERSION 0.21.0.
- `infra/spiral-finance/core.mjs`: `readSessionsRanges` — один проход чтения/распаковки файлов при topups, period+all-time.
- Тесты: `infra/spiral-home/test/*` + `infra/spiral-finance/test/finance.test.mjs` — 140/140; `CHANGELOG/README/package`; `docs/finance-plugin.md`, `docs/portal/plugins.md`.
## Сомнения
Кнопка пишет в `var/finance/snapshot.json` — это явное действие владельца, не автоматический фон; маршрут доступен только через DSH-сессию/авторизацию веба, как остальные POST. Live-выкладка и `finance-p3: done` — после мержа и проверки, чтобы не заявлять раньше.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs infra/spiral-finance/test/*.test.mjs` — 140/140; `pr-ready --scope=own`, `check-secrets.sh`, `links-check.mjs`, `inventory --check`, `change-record --check`, `sessions-index --check`, `check-session-card --all`.
## Публикация
ad7fdc0b
## Дифф
infra/{spiral-home/{client.js,index.js,package.json,CHANGELOG.md,README.md,test/*},spiral-finance/{core.mjs,test/finance.test.mjs}}; docs/{finance-plugin.md,portal/plugins.md,sessions/2026-12-23-finance-p3-ui.md}.
## Долги
- нет
проверено: 2026-12-23, `node --test infra/spiral-home/test/*.test.mjs infra/spiral-finance/test/*.test.mjs` (140/140).
Простыми словами: финансы больше не врут про 0% для неизвестной цены, снимок пересобирается кнопкой, балансы грузятся одновременно, а при пополнениях сессии читаются один раз — тесты зелёные; дальше live-выкладка.
Без ИИ: тесты, сборка данных и проверки — скриптами; ИИ — только правки кода и текста.
