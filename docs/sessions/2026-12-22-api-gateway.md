---
topic: Единый API Stratum: шлюз, OpenAPI, плагины (предложение T3)
branch: docs/api-gateway-close
worktree: .worktrees/api-gateway-close
pr: #1188
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — ADR-lite T3 с фактами, источниками, вторым мнением, рисками/откатом/ценой; ждёт решения владельца
долгов заведено: 0 / в очереди: 0
---
# Единый API Stratum — 2026-12-22
## Цель и контракт
Ответить на вопрос владельца: нужен ли единый API на весь проект (шлюз, куда добавляются плагины и разработки) и как это принято; зафиксировать вывод в ADR-lite без изменения архитектуры до решения владельца.
## Сделано
- Инвентаризация: 22 плагина `infra/dsh-*`, у многих уже есть маршруты `/api/stratum-*`; единого `/api/v1`/OpenAPI-контракта/шлюза нет.
- T3-заключение: [ADR-lite](../decisions/2026-12-22-sdelat-edinyy-api-na-ves-proekt-stratum-shlyuz-v.md) — «принять с условиями»: оставить маршруты плагинов, добавить тонкий слой контракта и регистрации (OpenAPI-срезы, манифест плагина, общий вход/authN/authZ хоста); отдельный gateway-процесс — позже.
- Второе мнение Perplexity (`inbox/second-opinion-2026-12-22-api-gateway.md`, `verified:false`) подтвердило гибрид; источники: OpenAPI 3.1.2, Kong versioning, FARP.
- Запись в ledger; портал не меняется (продуктовых правок нет).
## Проверки
- `node scripts/idea-gate.mjs --check-file docs/decisions/2026-12-22-sdelat-edinyy-api-na-ves-proekt-stratum-shlyuz-v.md` — ok; маршруты/число плагинов — grep-скриптом; рестарт не требуется.
## Сомнения
Решение ждёт ответа владельца (статус ADR `deferred`); отдельный gateway-процесс не предлагается сейчас; изменения только в docs/ledger.
## Публикация
2faf2cbf
## Дифф
docs/decisions/2026-12-22-sdelat-edinyy-api-na-ves-proekt-stratum-shlyuz-v.md; docs/sessions/2026-12-22-api-gateway.md; docs/knowledge-map.md; docs/program/plan.json; inbox/duty/ledger.md.
## Долги
- нет; проверено: агент 2026-12-22, idea-gate --check-file ok; ADR — предложение, не изменение архитектуры.
Простыми словами: единый API делать стоит, но не как новый монолит: у плагинов остаются свои маршруты, а сверху появляется общий контракт и вход; окончательное «да» — за владельцем.
Без ИИ: инвентаризация маршрутов/плагинов и валидация ADR — скриптами; ИИ — формулировка рекомендации и второе мнение Perplexity.
