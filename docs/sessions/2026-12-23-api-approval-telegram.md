---
topic: API v1 approval — Telegram-уведомление и решение (Spiral Home 0.19.0)
branch: feat/api-approval-telegram-58
worktree: .worktrees/api-approval-telegram-58
pr: #1222
status: выложено
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — approval/request отправляет pending в tgbridge /approval без блокировки 201; ответ allowed-once/rejected применяется к api-approvals.json (decidedBy owner-telegram); unavailable/ошибка/таймаут оставляют pending; CLI-решение приоритетно; тесты api-approval 6/6, Spiral Home 121/121
долгов заведено: 0 / в очереди: 0
---
# API v1 approval: Telegram-уведомление — 2026-12-23
## Цель и контракт
Закрыть остаток долга: pending approval из HTTP API v1 можно решить не только CLI, но и кнопками в Telegram через существующий мост `/approval`; API сам себя одобрить не может, недоступность канала — fail-closed (pending остаётся, запись не идёт).
## Сделано
- `infra/spiral-home/api-approval-notify.mjs`: `telegramApprovalPayload` (toolName `api-v1-approval`, reason `API v1 запись: <action> — <reason>`), `resolveTelegramApproval` (POST в `http://tgbridge:8098/approval` или `STRATUM_APPROVAL_URL`, таймаут 15 мин, outcome allowed-once → allow, rejected → reject через `decideApproval` с `by:'owner-telegram'`, недоступность/таймаут/ошибка → `{ok:false}` без изменения store), `notifyTelegramApproval` (fire-and-forget).
- `api-approval.mjs`: `decideApproval` принимает `by` (по умолчанию `owner-cli`), пишет `decidedBy`.
- `api-write.mjs`: `approvalHandlers({root, proposeRoute, notifyApproval})` вызывает `notifyApproval` после создания pending, не блокируя ответ 201; ошибка уведомления глотается (fail-soft для ответа, fail-closed для записи).
- `index.js`: в `approvalHandlers` передаётся `notifyTelegramApproval`.
- Версия Spiral Home 0.19.0 (`package.json`, `api/manifest.json`, `api/openapi.json`, `index.js`, `CHANGELOG.md`).
- Тесты: `api-approval.test.mjs` +2 — allow/reject применяются, unavailable/HTTP-ошибка оставляют pending, поздний Telegram-ответ не перебивает решение CLI; `notifyApproval` вызывается и не блокирует 201; api-approval 6/6, Spiral Home 121/121.
- Доки: `docs/portal/plugins.md`, `docs/program/plan.json`, `docs/approvals.md`, карточка.
## Сомнения
Уведомление идёт в тему «Алерты» (у HTTP-запроса нет привязки к сессии), не в тему беседы; токен `x-approval-token` не передаётся (мост сейчас не требует его для плагина; при включённом токене уведомление получит 403 и останется CLI). Карточка Telegram не знает id approval в тексте, привязка — по pending-запросу; два одновременных запроса дадут две карточки.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 121/121; `node --test scripts/verify-stratum-live.test.mjs` — 3/3; `node --check` новых/изменённых модулей; `node scripts/pr-ready.mjs --scope=own`, `check-secrets.sh` — чисто.
## Публикация
19f26a17
## Дифф
infra/spiral-home/{api-approval-notify.mjs,api-approval.mjs,api-write.mjs,index.js,package.json,api/manifest.json,api/openapi.json,CHANGELOG.md,test/api-approval.test.mjs,test/finance.test.mjs,test/memory.test.mjs,test/noai.test.mjs,test/state.test.mjs}; docs/{portal/plugins.md,program/plan.json,approvals.md,sessions/2026-12-23-api-approval-telegram.md}.
## Долги
- DSH-карточка approval в вебе для HTTP-записи — перенесён (docs/sessions/2026-12-22-api-v1-write.md).
Простыми словами: запрос на запись через API v1 теперь приходит владельцу кнопками в Telegram, а без ответа ничего не разрешается — остаётся ждать решения CLI.
Без ИИ: код, тесты, проверки — скриптами; ИИ — только документация.
